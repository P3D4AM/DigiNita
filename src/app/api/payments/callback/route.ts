import { NextRequest, NextResponse } from "next/server";
import { processPaymentCallback } from "@/lib/payments/callback";
import { verifySimCallbackSignature } from "@/lib/payments/simulate";
import { getPaymentGateway } from "@/lib/payments";
import type { GatewayCallbackPayload } from "@/lib/payments/types";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   POST /api/payments/callback?gateway=<id> — Callback درگاه (Phase 3.3/3.4)

   بانک/ PSP پس از پرداخت مشتری این endpoint را صدا می‌زند.

   حالت simulated (سندباکس): payload نرمال + امضای HMAC-SHA256
     { gateway, authority, result, reference, cardPan, ts, signature }
   امضا از JWT_SECRET مشتق می‌شود — قابل جعل نیست.

   حالت real: پارامترهای واقعی هر بانک نرمال‌سازی می‌شوند و
   «راستی‌آزمایی» از طریق فراخوانی verifyPayment بانک انجام
   می‌شود (هرگز به ادعای Callback اعتماد نمی‌شود):
     - صادرات:  { Token, State, RRN, MaskedCardNumber }
     - ملت:     { RefId, ResCode, saleOrderId, saleReferenceId }
     - آقای پرداخت: { track_id, trans_id, status, code }

   پردازش Idempotent است: callback تکراری → «قبلاً پردازش شده».
   ================================================================ */

/** نرمال‌سازی پارامترهای هر بانک به payload واحد */
function normalizeGatewayPayload(
  gatewayId: string,
  body: Record<string, any>
): GatewayCallbackPayload | null {
  switch (gatewayId) {
    case "saderat": {
      const token = body.Token || body.token || body.authority;
      if (!token) return null;
      const state = String(body.State || body.state || "").toUpperCase();
      return {
        gateway: "saderat",
        authority: String(token),
        result: state === "OK" ? "success" : state === "NOK" ? "failed" : body.result === "success" ? "success" : "failed",
        reference: body.RRN || body.rrn || body.reference || null,
        cardPan: body.MaskedCardNumber || body.cardPan || null,
        message: body.Message || undefined,
      };
    }
    case "mellat": {
      const refId = body.RefId || body.refId || body.authority;
      if (!refId) return null;
      const resCode = String(body.ResCode ?? body.resCode ?? body.result ?? "");
      const saleOrderId = Number(body.saleOrderId ?? body.SaleOrderId ?? NaN);
      return {
        gateway: "mellat",
        authority: String(refId),
        result: resCode === "0" || resCode === "success" ? "success" : resCode === "canceled" ? "canceled" : "failed",
        reference: body.saleReferenceId || body.SaleReferenceId || body.reference || null,
        cardPan: body.CardPan || body.cardPan || null,
        message: body.message || undefined,
        gatewayOrderId: Number.isInteger(saleOrderId) && saleOrderId > 0 ? saleOrderId : null,
      };
    }
    case "aqaypardakht": {
      const trackId = body.track_id || body.trackId || body.authority;
      if (!trackId) return null;
      const status = String(body.status ?? body.code ?? body.result ?? "");
      return {
        gateway: "aqaypardakht",
        authority: String(trackId),
        result: status === "1" || status === "100" || status === "success" ? "success" : status === "canceled" ? "canceled" : "failed",
        reference: body.trans_id || body.transId || body.reference || null,
        cardPan: body.card_pan || body.cardPan || null,
        message: body.message || undefined,
      };
    }
    default:
      // payload نرمال مستقیم (تست داخلی/بانک شبیه‌سازی)
      if (body?.authority && body?.result) {
        const amt = Number(body.amount);
        return {
          gateway: String(body.gateway || gatewayId),
          authority: String(body.authority),
          result: body.result,
          reference: body.reference ?? null,
          cardPan: body.cardPan ?? null,
          message: body.message,
          amount: Number.isFinite(amt) && amt > 0 ? Math.round(amt) : null,
        };
      }
      return null;
  }
}

export const POST = withApi("/api/payments/callback", async (req: NextRequest) => {
  try {
    const gatewayId = req.nextUrl.searchParams.get("gateway") || "";
    let body: Record<string, any> = {};
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      body = await req.json().catch(() => ({}));
    } else {
      // بانک‌های واقعی معمولاً form-urlencoded می‌فرستند
      const form = await req.formData().catch(() => null);
      if (form) {
        for (const [k, v] of form.entries()) body[k] = v;
      } else {
        body = await req.json().catch(() => ({}));
      }
    }

    const gw = await getPaymentGateway(gatewayId || body.gateway);
    if (!gw) {
      return NextResponse.json({ ok: false, code: "GATEWAY_UNKNOWN", message: "درگاه پرداخت ناشناخته است" }, { status: 400 });
    }

    const payload = normalizeGatewayPayload(gw.id, body);
    if (!payload) {
      return NextResponse.json({ ok: false, code: "BAD_CALLBACK", message: "پارامترهای Callback نامعتبر است" }, { status: 400 });
    }

    /* Phase 8.5 — استخراج مبلغ اعلامی برای «همه» درگاه‌ها (نه فقط payload نرمال):
       اگر بانک/فرم amount فرستاده باشد، در تطبیق مبلغ داخل processPaymentCallback
       استفاده می‌شود ( defenses در برابر amount mismatch). */
    {
      const amt = Number(body.amount ?? body.Amount ?? body.amount_toman);
      if (Number.isFinite(amt) && amt > 0) payload.amount = Math.round(amt);
    }

    /* حالت simulated → امضای HMAC الزامی (جلوگیری از جعل Callback) */
    if (gw.mode === "simulated") {
      const amt = Number(body.amount);
      const sigCheck = verifySimCallbackSignature(
        {
          gateway: payload.gateway,
          authority: payload.authority,
          result: payload.result,
          reference: payload.reference ?? null,
          cardPan: payload.cardPan ?? null,
          amount: Number.isFinite(amt) && amt > 0 ? Math.round(amt) : null,
          ts: Number(body.ts) || 0,
        },
        String(body.signature || "")
      );
      if (!sigCheck.ok) {
        return NextResponse.json(
          { ok: false, code: sigCheck.reason || "SIGNATURE_INVALID", message: "امضای Callback نامعتبر است" },
          { status: 401 }
        );
      }
    }
    /* حالت real → امنیت از مسیر verifyPayment بانک تأمین می‌شود
       (داخل processPaymentCallback صدا زده می‌شود). */

    const outcome = await processPaymentCallback(payload);

    // پاسخ به بانک — 200 در هر دو حالت موفق/دوباره (idempotent)
    return NextResponse.json(
      {
        ok: outcome.ok,
        duplicate: outcome.duplicate,
        code: outcome.code,
        message: outcome.message,
        paymentId: outcome.paymentId,
        orderId: outcome.orderId ?? null,
      },
      { status: 200 }
    );
  } catch (e) {
    logRouteError("/api/payments/callback", e);
    return NextResponse.json({ ok: false, message: "خطای پردازش Callback" }, { status: 500 });
  }
});
