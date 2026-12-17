/* ================================================================
   درگاه بانک ملت (به‌پرداخت / BehPardakht) — implementation واقعی

   حالت real (با MELLAT_TERMINAL_ID/USERNAME/PASSWORD):
     createPayment → bpPayRequest (SOAP) → "ResCode,RefId"
                  → redirectUrl = startpay.mellat.ir/{RefId}
     verifyPayment → bpVerifyRequest (SOAP) → ResCode=0
     refundPayment → bpReversalRequest (SOAP)

   ================================================================
   منطق واحد شناسه‌ها (Phase 2.2 مالی — مستندسازی الزامی):

    bpPayRequest.orderId      = Payment.gatewayOrderId  (عدد یکتا، Int)
    bpVerifyRequest.orderId   = همان gatewayOrderId
    bpVerifyRequest.saleOrderId    = همان gatewayOrderId
    bpVerifyRequest.saleReferenceId = Payment.reference  (SaleReferenceId بانک از Callback)
    bpReversalRequest.orderId = همان gatewayOrderId
    bpReversalRequest.saleOrderId = همان gatewayOrderId
    bpReversalRequest.saleReferenceId = Payment.reference

     ⚠️ Payment.reference در Callback ملت از پارامتر saleReferenceId
        فرم بانک پر می‌شود (route callback → normalizeGatewayPayload).
        «هیچ‌جا» RefId (authority) جای SaleReferenceId نمی‌نشیند —
        این دو شناسه متفاوت‌اند و جایگزینی‌شان Verify/Reversal را
        با خطای بانک (شناسه نامعتبر) شکست می‌دهد.

     ⚠️ bpPayRequest به‌عنوان orderId یک «عدد» (long) می‌خواهد؛
        Payment.id (cuid رشته‌ای) قابل ارسال نیست. به همین دلیل
        ستون عددی یکتای Payment.gatewayOrderId وجود دارد که در
        ساخت نشست (orders/route.ts و payments/route.ts) صادر می‌شود.

     ⚠️ bpReversalRequest مبلغ نمی‌گیرد — کل تراکنش را Reversal
        می‌کند؛ بنابراین «بازپرداخت جزئی» از مسیر ملت پشتیبانی
        نمی‌شود و صریح رد می‌شود (در refunds.ts هم همین قید اعمال
        می‌شود) تا مبلغ بانک با دفتر فروشگاه هم‌نام بماند.

   حالت simulated: هسته مشترک بانک شبیه‌سازی‌شده.
   ================================================================ */

import type {
  CreatePaymentInput,
  PaymentRequestResult,
  PaymentVerification,
  PaymentGateway,
  RefundInput,
  RefundResult,
  GatewayCredentials,
} from "../types";
import {
  simulatedCreatePayment,
  simulatedVerify,
  simulatedRefund,
  fetchWithTimeout,
} from "../simulate";

const BPM_WS_URL = "https://bpm.shaparak.ir/pgwchannel/services/pgw";
const BPM_STARTPAY = "https://bpm.shaparak.ir/pgwchannel/startpay.mellat.ir";

/** ساخت بدنه SOAP به‌پرداخت ملت */
function soapEnvelope(operation: string, params: Record<string, string | number>): string {
  const inner = Object.entries(params)
    .map(([k, v]) => `<web:${k}>${v}</web:${k}>`)
    .join("");
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:web="http://interfaces.core.ws.bps.fanava.ir/">',
    "<soapenv:Header/>",
    `<soapenv:Body><web:${operation}>${inner}</web:${operation}></soapenv:Body>`,
    "</soapenv:Envelope>",
  ].join("");
}

/** استخراج متن <return> از پاسخ SOAP */
function parseSoapReturn(xml: string): string | null {
  const m = xml.match(/<ns1:return[^>]*>([\s\S]*?)<\/ns1:return>|<return[^>]*>([\s\S]*?)<\/return>/);
  return m ? (m[1] ?? m[2] ?? "").trim() : null;
}

export class MellatGateway implements PaymentGateway {
  readonly id = "mellat" as const;
  readonly name = "بانک ملت";
  readonly mode: "simulated" | "real";
  private creds: GatewayCredentials;

  constructor(creds: GatewayCredentials) {
    this.creds = creds;
    this.mode = creds.mode;
  }

  async createPayment(input: CreatePaymentInput): Promise<PaymentRequestResult> {
    if (this.mode === "simulated") {
      const sim = simulatedCreatePayment(this.id);
      return { ok: true, authority: sim.authority, redirectUrl: null, message: "نشست پرداخت صادر شد", raw: { simulated: true } };
    }

    /* bpPayRequest باید orderId عددی بگیرد — gatewayOrderId صادرشده
       در ساخت نشست. اگر نشست بدون آن ساخته شده باشد (داده قدیمی)
       صریح خطا می‌دهیم؛ حدس زدن/استفاده از Payment.id ممنوع. */
    const gatewayOrderId = Number(input.gatewayOrderId);
    if (!Number.isInteger(gatewayOrderId) || gatewayOrderId <= 0) {
      return {
        ok: false, authority: null, redirectUrl: null,
        message: "شناسه عددی سفارش پذیرنده (gatewayOrderId) برای درگاه ملت موجود نیست — نشست پرداخت ساخت نمی‌شود",
      };
    }

    const now = new Date();
    const localDate = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}`;
    const localTime = `${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}`;

    try {
      const res = await fetchWithTimeout(process.env.MELLAT_WS_URL || BPM_WS_URL, {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=UTF-8", SOAPAction: "" },
        body: soapEnvelope("bpPayRequest", {
          terminalId: this.creds.terminalId || "",
          userName: this.creds.username || "",
          userPassword: this.creds.password || "",
          orderId: gatewayOrderId,
          amount: input.amount * 10, // تومان → ریال
          localDate,
          localTime,
          additionalData: input.description || "",
          callBackUrl: input.callbackUrl,
          payerId: 0,
        }),
      });
      const xml = await res.text();
      const returned = parseSoapReturn(xml);
      // پاسخ ملت: "ResCode,RefId" — ResCode=0 یعنی موفق
      const [code, refId] = (returned || "").split(",");
      if (!res.ok || code !== "0" || !refId) {
        return { ok: false, authority: null, redirectUrl: null, message: `درگاه ملت پرداخت را نپذیرفت (کد ${code})`, raw: xml.slice(0, 2000) };
      }
      return {
        ok: true,
        authority: refId.trim(),
        redirectUrl: `${process.env.MELLAT_STARTPAY_URL || BPM_STARTPAY}/${encodeURIComponent(refId.trim())}`,
        message: "شناسه پرداخت ملت صادر شد",
        raw: { code, refId, gatewayOrderId },
      };
    } catch (e: any) {
      return { ok: false, authority: null, redirectUrl: null, message: `ارتباط با درگاه ملت برقرار نشد: ${e?.message || e}` };
    }
  }

  async verifyPayment(input: {
    authority: string;
    amount: number;
    orderId: string | null;
    paymentId?: string | null;
    gatewayOrderId?: number | null;
    reference?: string | null;
  }): Promise<PaymentVerification> {
    if (this.mode === "simulated") {
      const sim = simulatedVerify({ gatewayId: this.id, authority: input.authority, amount: input.amount });
      return { ok: sim.ok, amount: sim.amount, reference: sim.reference, cardPan: null, message: sim.message, raw: sim.raw };
    }

    /* شناسه‌های واحد: orderId/saleOrderId = gatewayOrderId صادره در
       bpPayRequest؛ saleReferenceId = مرجع بانک از Callback.
       هیچ‌کدام به authority (RefId) فال‌بک نمی‌کند — این شناسه‌ها
       از یک جنس نیستند. */
    const gatewayOrderId = Number(input.gatewayOrderId);
    const saleReferenceId = input.reference ? String(input.reference).trim() : "";
    if (!Number.isInteger(gatewayOrderId) || gatewayOrderId <= 0) {
      return {
        ok: false, reference: null,
        message: "شناسه عددی سفارش پذیرنده (gatewayOrderId) برای verify ملت موجود نیست — شناسه‌ای حدس زده نمی‌شود",
      };
    }
    if (!saleReferenceId) {
      return {
        ok: false, reference: null,
        message: "SaleReferenceId بانک در Callback دریافت و ثبت نشده است — بدون آن verify معتبر نیست",
      };
    }

    try {
      const res = await fetchWithTimeout(process.env.MELLAT_WS_URL || BPM_WS_URL, {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=UTF-8", SOAPAction: "" },
        body: soapEnvelope("bpVerifyRequest", {
          terminalId: this.creds.terminalId || "",
          userName: this.creds.username || "",
          userPassword: this.creds.password || "",
          orderId: gatewayOrderId,
          saleOrderId: gatewayOrderId,
          saleReferenceId,
        }),
      });
      const xml = await res.text();
      const returned = parseSoapReturn(xml);
      const ok = res.ok && returned === "0";
      return {
        ok,
        amount: input.amount,
        reference: ok ? saleReferenceId : null,
        cardPan: null,
        message: ok ? "پرداخت توسط درگاه ملت تأیید شد" : `تأیید پرداخت ملت ناموفق بود (کد ${returned})`,
        raw: xml.slice(0, 2000),
      };
    } catch (e: any) {
      return { ok: false, reference: null, message: `ارتباط با درگاه ملت در verify برقرار نشد: ${e?.message || e}` };
    }
  }

  async refundPayment(input: RefundInput): Promise<RefundResult> {
    if (this.mode === "simulated") {
      return simulatedRefund(this.id, input.amount);
    }

    /* bpReversalRequest مبلغ نمی‌گیرد — کل تراکنش Reversal می‌شود.
       بازپرداخت جزئی ملت پشتیبانی نمی‌شود؛ در این لایه هم رد می‌شود
       تا مبلغ برگشتی بانک با دفتر فروشگاه همیشه برابر باشد.
       (کنترل اصلی در refunds.ts است؛ اینجا دفاع عمیق.) */
    if (input.fullAmount != null && input.amount < input.fullAmount) {
      return {
        ok: false, reference: null, kind: "rejected",
        message: "درگاه ملت (bpReversalRequest) فقط بازگشت «کل» مبلغ تراکنش را پشتیبانی می‌کند — بازپرداخت جزئی مجاز نیست",
      };
    }

    const gatewayOrderId = Number(input.gatewayOrderId);
    const saleReferenceId = input.reference ? String(input.reference).trim() : "";
    if (!Number.isInteger(gatewayOrderId) || gatewayOrderId <= 0) {
      return {
        ok: false, reference: null, kind: "rejected",
        message: "شناسه عددی سفارش پذیرنده (gatewayOrderId) برای Reversal ملت موجود نیست — شناسه‌ای حدس زده نمی‌شود",
      };
    }
    if (!saleReferenceId) {
      return {
        ok: false, reference: null, kind: "rejected",
        message: "SaleReferenceId بانک برای Reversal ثبت نشده است — بدون آن بازپرداخت معتبر نیست",
      };
    }

    try {
      const res = await fetchWithTimeout(process.env.MELLAT_WS_URL || BPM_WS_URL, {
        method: "POST",
        headers: { "Content-Type": "text/xml; charset=UTF-8", SOAPAction: "" },
        body: soapEnvelope("bpReversalRequest", {
          terminalId: this.creds.terminalId || "",
          userName: this.creds.username || "",
          userPassword: this.creds.password || "",
          orderId: gatewayOrderId,
          saleOrderId: gatewayOrderId,
          saleReferenceId,
        }),
      });
      const xml = await res.text();
      const returned = parseSoapReturn(xml);
      const ok = res.ok && returned === "0";
      return {
        ok,
        reference: ok ? saleReferenceId : null,
        kind: ok ? undefined : "rejected",
        message: ok ? "بازپرداخت کامل (Reversal) در درگاه ملت ثبت شد" : `بازپرداخت ملت ناموفق بود (کد ${returned})`,
        raw: xml.slice(0, 2000),
      };
    } catch (e: any) {
      return { ok: false, reference: null, kind: "timeout", message: `ارتباط با درگاه ملت در بازپرداخت برقرار نشد: ${e?.message || e}` };
    }
  }
}
