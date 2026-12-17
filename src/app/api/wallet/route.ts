import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { GATEWAYS } from "@/lib/gateways";
import { getPaymentGateway, paymentCallbackUrl } from "@/lib/payments";
import { formatPrice } from "@/lib/persian";
import { creditWallet, debitWallet } from "@/lib/wallet";
import { withApi, logRouteError } from "@/lib/logger";

/* ===== کیف پول کاربران — Phase 1 (هویت فقط JWT) + Phase 2.5 (دفتر کل) =====
   GET  /api/wallet           → موجودی + تراکنش‌های خودِ کاربر
   POST /api/wallet           → topup | withdraw (داخل تراکنش + دفتر کل)
   ⚠️ پارامتر userId از کلاینت هرگز به‌عنوان هویت پذیرفته نمی‌شود.
*/

const TOPUP_PRESETS = [200000, 500000, 1000000, 2000000];

function serializeTx(t: any) {
  return {
    id: t.id,
    amount: t.amount,
    type: t.type,
    description: t.description,
    orderId: t.orderId,
    balanceBefore: t.balanceBefore,
    balanceAfter: t.balanceAfter,
    referenceType: t.referenceType,
    referenceId: t.referenceId,
    createdAt: t.createdAt.toISOString(),
  };
}

/** GET → موجودی + تراکنش‌های کیف پول (هویت از JWT) */
export const GET = withApi("/api/wallet", async (req: NextRequest) => {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const mismatch = identityMismatch(user, req.nextUrl.searchParams.get("userId"));
    if (mismatch) return mismatch;

    const txs = await db.walletTransaction.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({
      balance: user.walletBalance,
      presets: TOPUP_PRESETS,
      transactions: txs.map(serializeTx),
    });
  } catch (e) {
    logRouteError("/api/wallet", e);
    return NextResponse.json({ error: "خطا در دریافت کیف پول" }, { status: 500 });
  }
});

/**
 * POST — actions (هویت از JWT):
 *  - topup:   { amount, gateway } → شارژ از طریق درگاه (شبیه‌سازی + اعتبار فوری)
 *  - withdraw:{ amount }          → برداشت اتمیک از دفتر کل
 */
export const POST = withApi("/api/wallet", async (req: NextRequest) => {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const { userId: clientUserId, action, amount, gateway } = await req.json();
    const mismatch = identityMismatch(user, clientUserId);
    if (mismatch) return mismatch;

    if (!action) return NextResponse.json({ error: "پارامترهای ناقص" }, { status: 400 });

    const amt = Math.floor(Number(amount) || 0);
    if (amt < 10000) return NextResponse.json({ error: "حداقل مبلغ ۱۰,۰۰۰ تومان است" }, { status: 400 });

    /* ---------- شارژ (topup) — از جریان پرداخت واقعی (Phase 3) ----------
       دیگر «اعتبار فوری» نیست؛ مثل بانک واقعی:
         Payment(wallet_topup, pending) → درگاه → پرداخت مشتری
         → Callback → verify سروری → creditWallet دقیقاً یک‌بار
       Callback تکراری بانک هرگز دوبار موجودی را بالا نمی‌برد (3.4). */
    if (action === "topup") {
      if (amt > 50000000) return NextResponse.json({ error: "حداکثر شارژ ۵۰,۰۰۰,۰۰۰ تومان است" }, { status: 400 });
      const gwMeta = GATEWAYS.find((g) => g.id === gateway) || GATEWAYS[0];

      // تلاش‌های باز قبلی کیف پول → بسته شود
      await db.payment.updateMany({
        where: { userId: user.id, purpose: "wallet_topup", status: { in: ["pending", "redirected"] } },
        data: { status: "failed", message: "با تلاش جدید جایگزین شد" },
      });

      const payment = await db.payment.create({
        data: {
          userId: user.id,
          orderId: null,
          purpose: "wallet_topup",
          gateway: gwMeta.id,
          amount: amt,
          status: "pending",
          attemptNo: 1,
          expiresAt: new Date(Date.now() + 30 * 60 * 1000),
        },
      });

      const gw = await getPaymentGateway(gwMeta.id);
      if (!gw) {
        await db.payment.update({ where: { id: payment.id }, data: { status: "failed", message: "درگاه پیکربندی نشده است" } });
        return NextResponse.json({ error: "درگاه پرداخت در دسترس نیست" }, { status: 502 });
      }
      const creation = await gw.createPayment({
        paymentId: payment.id,
        orderId: null,
        amount: amt,
        callbackUrl: paymentCallbackUrl(gwMeta.id),
        description: `شارژ کیف پول دیجی‌استور (${formatPrice(amt)} تومان)`,
        mobile: user.phone,
      });
      if (!creation.ok || !creation.authority) {
        await db.payment.update({
          where: { id: payment.id },
          data: { status: "failed", message: creation.message, raw: creation.raw ? JSON.stringify(creation.raw).slice(0, 4000) : null },
        });
        return NextResponse.json({ error: `صدور نشست پرداخت ناموفق بود: ${creation.message}`, code: "GATEWAY_CREATE_FAILED" }, { status: 502 });
      }
      await db.payment.update({
        where: { id: payment.id },
        data: { authority: creation.authority, status: "redirected", raw: creation.raw ? JSON.stringify(creation.raw).slice(0, 4000) : null },
      });

      return NextResponse.json({
        payment: {
          id: payment.id,
          status: "redirected",
          gateway: gwMeta.id,
          amount: amt,
          authority: creation.authority,
          mode: gw.mode,
          redirectUrl: creation.redirectUrl,
          expiresAt: payment.expiresAt?.toISOString(),
        },
      });
    }

    /* ---------- برداشت (withdraw) — کسر اتمیک + دفتر کل ---------- */
    if (action === "withdraw") {
      try {
        const result = await db.$transaction(async (tx) =>
          debitWallet(tx, user.id, {
            amount: amt,
            type: "withdraw",
            description: `برداشت از کیف پول (${formatPrice(amt)} تومان)`,
            referenceType: "wallet",
          })
        );
        const txRow = await db.walletTransaction.findUnique({ where: { id: result.txId } });
        return NextResponse.json({
          balance: result.balanceAfter,
          transaction: serializeTx(txRow),
        });
      } catch (e: any) {
        if (e?.code === "INSUFFICIENT_WALLET") {
          return NextResponse.json({ error: e.message, code: e.code }, { status: 400 });
        }
        throw e;
      }
    }

    return NextResponse.json({ error: "عملیات نامعتبر است" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/wallet", e);
    return NextResponse.json({ error: "خطا در انجام عملیات کیف پول" }, { status: 500 });
  }
});
