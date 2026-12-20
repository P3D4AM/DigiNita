/* ================================================================
   پردازش Callback درگاه پرداخت (Phase 3.3 + 3.4)

   جریان صحیح:
     Create Order → Payment=pending → Gateway → Customer pays
     → Callback → Server verifies with Gateway → Payment=verified
     → Order=paid

   اصل طلایی (3.3): هیچ چیز سمت کلاینت باعث paid شدن سفارش
   نمی‌شود؛ فقط verify سروری درگاه.

   Idempotency (3.4): اگر بانک Callback را سه بار فرستاد، فقط
   «اولی» پردازش می‌شود — claim اتمیک با UPDATE شرطی:
       UPDATE Payment SET status='verified' …
       WHERE id=? AND status IN ('pending','redirected','success')
   هر Callback بعدی count=0 می‌بیند → «قبلاً پردازش شده» بدون
   هیچ عارضه جانبی دوم (wallet/loyalty/order فقط یک‌بار).

   عوارض جانبی داخل همان تراکنش claim (همه یا هیچ):
     purpose=order        → Order=paid + paymentRef + امتیاز باشگاه
     purpose=wallet_topup → creditWallet (دفتر کل) دقیقاً یک‌بار
     سفارش لغو‌شده        → پول خودکار به کیف پول برمی‌گردد
   ================================================================ */

import { db } from "@/lib/db";
import { creditWallet } from "@/lib/wallet";
import { getLoyaltyRules, computeEarned } from "@/lib/loyalty";
import { awardXp, recordEvent, checkBadges } from "@/lib/gamify";
import { notifyOrderPlaced, notifyLoyaltyEarned } from "@/lib/notify";
import { getPaymentGateway } from "./index";
import { structLog } from "@/lib/logger";
import type { GatewayCallbackPayload } from "./types";

export interface CallbackOutcome {
  ok: boolean;
  /** true = همین Callback قبلاً پردازش شده (بدون اثر دوم) */
  duplicate: boolean;
  code: string;
  message: string;
  paymentId?: string;
  orderId?: string | null;
}

/** خطاهای «گذرا» قفل SQLite — تکرار تراکنش امن است (ROLLBACK شده) */
async function withTxRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      const err = e as any;
      const msg = String(err?.message || "");
      const transient =
        err?.code === "P2024" ||
        err?.code === "P2034" ||
        /database is locked|database table is locked|Socket timeout|Unable to start a transaction|Transaction already closed/i.test(msg);
      if (!transient) throw e;
      lastErr = e;
      await new Promise((res) => setTimeout(res, 80 + Math.random() * 320 * (i + 1)));
    }
  }
  throw lastErr;
}

/**
 * پردازش Callback نرمال‌شده — از دو مسیر صدا زده می‌شود:
 *   ۱) HTTP: POST /api/payments/callback (بانک واقعی / تست)
 *   ۲) درون‌پروسه‌ای: API simulate (بانک شبیه‌سازی‌شده سندباکس)
 * هر دو مسیر دقیقاً یک تابع‌اند → رفتار یکسان.
 */
export async function processPaymentCallback(payload: GatewayCallbackPayload): Promise<CallbackOutcome> {
  if (!payload?.authority) {
    return { ok: false, duplicate: false, code: "BAD_CALLBACK", message: "Callback نامعتبر است" };
  }

  const payment = await db.payment.findUnique({
    where: { authority: payload.authority },
    include: { order: true },
  });
  if (!payment) {
    return { ok: false, duplicate: false, code: "PAYMENT_NOT_FOUND", message: "پرداختی با این شناسه یافت نشد" };
  }

  /* ---------- ۰) تطبیق مبلغ (Phase 8.5 — دفاع عمیق) ----------
     اگر Callback مبلغ را اعلام کرده باشد، باید دقیقاً با مبلغ نشست
     یکی باشد. مغایرت = تلاش جعل/خطای بانک → رد کامل بدون تغییر وضعیت. */
  if (payload.amount != null && Math.round(payload.amount) !== payment.amount) {
    structLog("error", "payment_amount_mismatch", {
      route: "/api/payments/callback",
      paymentId: payment.id,
      orderId: payment.orderId,
      error: { message: `callback amount ${payload.amount} != session amount ${payment.amount}` },
    });
    return {
      ok: false,
      duplicate: false,
      code: "AMOUNT_MISMATCH",
      message: `مبلغ Callback (${payload.amount.toLocaleString("fa-IR")}) با مبلغ نشست پرداخت (${payment.amount.toLocaleString("fa-IR")}) یکسان نیست`,
      paymentId: payment.id,
      orderId: payment.orderId,
    };
  }

  /* ---------- ۰ب) تطبیق درگاه (Phase 8.5) ----------
     توکن/authority را فقط همان بانکی که صادر کرده می‌تواند verify کند؛
     Callbackی که ادعای درگاه دیگری دارد → رد کامل. */
  if (payload.gateway && payload.gateway !== payment.gateway) {
    structLog("error", "payment_gateway_mismatch", {
      route: "/api/payments/callback",
      paymentId: payment.id,
      orderId: payment.orderId,
      error: { message: `callback gateway ${payload.gateway} != session gateway ${payment.gateway}` },
    });
    return {
      ok: false,
      duplicate: false,
      code: "GATEWAY_MISMATCH",
      message: "این شناسه پرداخت متعلق به درگاه دیگری است",
      paymentId: payment.id,
      orderId: payment.orderId,
    };
  }

  /* ---------- ۰ج) تطبیق شناسه پذیرنده (Phase 2.2) ----------
     ملت در Callback خود saleOrderId را برمی‌گرداند — همان عددی که
     در bpPayRequest فرستادیم و به Payment.gatewayOrderId سنجاق است.
     مغایرت یعنی Callback/شناسه مربوط به تراکنش دیگری است → رد کامل
     بدون هیچ تغییری (دفاع در برابر جابه‌جایی Payment↔Order). */
  if (payload.gatewayOrderId != null && payment.gatewayOrderId != null &&
      payload.gatewayOrderId !== payment.gatewayOrderId) {
    structLog("error", "payment_gateway_order_mismatch", {
      route: "/api/payments/callback",
      paymentId: payment.id,
      orderId: payment.orderId,
      error: { message: `callback saleOrderId ${payload.gatewayOrderId} != session gatewayOrderId ${payment.gatewayOrderId}` },
    });
    return {
      ok: false,
      duplicate: false,
      code: "GATEWAY_ORDER_MISMATCH",
      message: "شناسه سفارش پذیرنده در Callback با نشست پرداخت نمی‌خواند",
      paymentId: payment.id,
      orderId: payment.orderId,
    };
  }

  /* ---------- ۱) نتیجه ناموفق بانک → failed (claim شرطی) ---------- */
  if (payload.result !== "success") {
    const claimed = await db.payment.updateMany({
      where: { id: payment.id, status: { in: ["pending", "redirected"] } },
      data: { status: "failed", message: payload.message || "پرداخت ناموفق بود", raw: JSON.stringify(payload) },
    });
    return {
      ok: false,
      duplicate: claimed.count === 0,
      code: claimed.count === 0 ? "ALREADY_PROCESSED" : "PAYMENT_FAILED",
      message: claimed.count === 0 ? "این پرداخت قبلاً پردازش شده است" : "پرداخت ناموفق ثبت شد",
      paymentId: payment.id,
      orderId: payment.orderId,
    };
  }

  /* ---------- ۲) درگاه نامعتبر ---------- */
  const gateway = await getPaymentGateway(payload.gateway || payment.gateway);
  if (!gateway) {
    return { ok: false, duplicate: false, code: "GATEWAY_UNKNOWN", message: "درگاه پرداخت ناشناخته است", paymentId: payment.id };
  }

  /* ---------- ۳) verify سروری با درگاه (بیرون از تراکنش — فراخوانی شبکه)
         حتی وقتی Callback «موفق» گزارش شده، فروشگاه مستقیم از
         بانک راستی‌آزمایی می‌کند (هرگز به ادعای Callback اعتماد نیست)
         Phase 2.2 — شناسه‌های واحد: paymentId + gatewayOrderId صادره
         در bpPayRequest هم پاس می‌شود تا Verify ملت همان عدد را ببیند. ---------- */
  const verification = await gateway.verifyPayment({
    authority: payment.authority!,
    amount: payment.amount,
    orderId: payment.orderId,
    paymentId: payment.id,
    gatewayOrderId: payment.gatewayOrderId ?? null,
    reference: payload.reference ?? null,
  });

  if (!verification.ok) {
    const claimed = await db.payment.updateMany({
      where: { id: payment.id, status: { in: ["pending", "redirected"] } },
      data: { status: "failed", message: verification.message, raw: JSON.stringify(verification.raw ?? {}) },
    });
    return {
      ok: false,
      duplicate: claimed.count === 0,
      code: claimed.count === 0 ? "ALREADY_PROCESSED" : "VERIFY_FAILED",
      message: claimed.count === 0 ? "این پرداخت قبلاً پردازش شده است" : verification.message,
      paymentId: payment.id,
      orderId: payment.orderId,
    };
  }

  /* ---------- ۴) claim اتمیک + اعمال عوارض در «یک» تراکنش ----------
     دو Callback همزمان: فقط یکی count=1 می‌گیرد؛ دیگری duplicate. */
  const rules = await getLoyaltyRules();
  let earnedPoints = 0;
  let walletCreditedForCancelled = false;
  interface SnapUser { id: string; phone: string; email: string | null; name: string | null }
  interface SnapOrder { id: string; payable: number; status: string }
  // holder (نه let مستقیم) — مقداردهی داخل closure و خواندن بیرون آن
  // با CFA تایپ‌ها سالم می‌ماند
  const refs: { user: SnapUser | null; order: SnapOrder | null } = { user: null, order: null };

  const duplicate = await withTxRetry(() =>
    db.$transaction(
      async (tx) => {
        /* نشست «failed» هم اگر بانک verify-ok داد یعنی پول واقعاً گرفته
           شده (مثلاً Callback دیرهنگام بعد از انقضای تنبل) → باید شرف
           رفتار شود؛ claim شامل failed هم می‌شود. verified/refunded →
           duplicate واقعی (بدون عارضه دوم). */
        const claimed = await tx.payment.updateMany({
          where: { id: payment.id, status: { in: ["pending", "redirected", "success", "failed"] } },
          data: {
            status: "verified",
            reference: verification.reference || payload.reference || null,
            cardPan: payload.cardPan || verification.cardPan || null,
            verifiedAt: new Date(),
            message: verification.message,
            raw: JSON.stringify(verification.raw ?? {}).slice(0, 4000),
          },
        });
        if (claimed.count === 0) {
          return true; // قبلاً پردازش شده — Idempotent
        }

        if (payment.purpose === "order" && payment.orderId) {
          const order = await tx.order.findUnique({ where: { id: payment.orderId } });
          if (!order) return false;

          if (order.status === "awaiting_payment") {
            // سفارش فقط همین‌جا paid می‌شود — با verify سروری درگاه
            await tx.order.update({
              where: { id: order.id },
              data: {
                status: "paid",
                paymentRef: verification.reference || payload.reference || payment.authority,
                gateway: payment.gateway,
                paidAt: new Date(),
              },
            });
            refs.order = { id: order.id, payable: order.payable, status: "paid" };

            // امتیاز باشگاه — دقیقاً یک‌بار، داخل همان تراکنش
            const user = await tx.user.findUnique({ where: { id: payment.userId } });
            if (user) {
              refs.user = { id: user.id, phone: user.phone, email: user.email, name: user.name };
              earnedPoints = computeEarned(payment.amount, user.loyaltyPoints, rules);
              if (earnedPoints > 0) {
                await tx.user.update({
                  where: { id: user.id },
                  data: { loyaltyPoints: { increment: earnedPoints } },
                });
                await tx.loyaltyTransaction.create({
                  data: {
                    userId: user.id,
                    points: earnedPoints,
                    type: "earn",
                    description: `کسب امتیاز از سفارش ${order.id.slice(-8)}`,
                    orderId: order.id,
                  },
                });
              }
            }
          } else if (order.status === "cancelled") {
            // پول گرفته شده اما سفارش لغو شده → بازگشت خودکار به کیف پول
            await creditWallet(tx, payment.userId, {
              amount: payment.amount,
              type: "refund",
              description: `بازگشت خودکار مبلغ سفارش لغوشده ${order.id.slice(-8)}`,
              referenceType: "payment",
              referenceId: payment.id,
            });
            walletCreditedForCancelled = true;
            /* بازگشت به کیف پول = قطعی از لحظه ثبت (پول درجا حرکت کرد) —
               هر دو مقدار دفتر (مواجهه و قطعی) هم‌زمان پر می‌شوند. */
            await tx.payment.update({
              where: { id: payment.id },
              data: {
                status: "refunded", refundedAt: new Date(),
                refundAmount: payment.amount, confirmedRefundAmount: payment.amount,
                message: "سفارش لغو شده بود — مبلغ به کیف پول برگشت"
              },
            });
            /* Phase 2.2 — همین عملیات در دفتر Refund هم ثبت می‌شود تا
               مجموع بازپرداخت‌های هر Payment همیشه از دفتر قابل رسیدرسی
               باشد (gateway=wallet، عامل=سیستم، قطعی از ابتدا). */
            await tx.refund.create({
              data: {
                paymentId: payment.id,
                amount: payment.amount,
                status: "success",
                gateway: "wallet",
                actorId: null,
                reason: "بازگشت خودکار به کیف پول (verify پس از لغو سفارش)",
                message: "مبلغ به کیف پول مشتری برگشت",
                resolvedAt: new Date(),
                gatewayOutcome: "success",
              },
            });
            if (payment.orderId) {
              await tx.orderEvent.create({
                data: {
                  orderId: payment.orderId,
                  type: "wallet_refund",
                  actorRole: "system",
                  reason: "verify پرداخت پس از لغو سفارش",
                  note: `${payment.amount.toLocaleString("fa-IR")} تومان به کیف پول برگشت (پرداخت ${payment.id.slice(-6)})`,
                },
              });
            }
          }
          // وضعیت‌های دیگر (paid از قبل و…) → فقط Payment verified ثبت شد
        } else if (payment.purpose === "wallet_topup") {
          // شارژ کیف پول — دفتر کل دقیقاً یک‌بار (مثال 3.4)
          const result = await creditWallet(tx, payment.userId, {
            amount: payment.amount,
            type: "topup",
            description: `شارژ کیف پول از طریق درگاه ${gateway.name}`,
            referenceType: "payment",
            referenceId: payment.id,
          });
          const user = await tx.user.findUnique({ where: { id: payment.userId } });
          if (user) refs.user = { id: user.id, phone: user.phone, email: user.email, name: user.name };
          refs.order = null;
          void result;
        }

        return false;
      },
      { timeout: 15000, maxWait: 10000 }
    )
  );

  if (duplicate) {
    return {
      ok: true,
      duplicate: true,
      code: "ALREADY_PROCESSED",
      message: "این پرداخت قبلاً پردازش شده است",
      paymentId: payment.id,
      orderId: payment.orderId,
    };
  }

  /* ---------- ۵) پس از COMMIT — عوارض غیرمالی best-effort ---------- */
  try {
    if (refs.user) {
      if (payment.purpose === "wallet_topup") {
        // اطلاع‌رسانی شارژ موفق کیف پول (best-effort)
        const u = await db.user.findUnique({
          where: { id: payment.userId },
          select: { walletBalance: true },
        });
        const { notifyWalletTopup } = await import("@/lib/notify");
        notifyWalletTopup(refs.user, payment.amount, u?.walletBalance ?? payment.amount).catch(() => {});
      } else {
        const orderXp = Math.min(200, 10 + Math.floor(payment.amount / 100000));
        await awardXp(refs.user.id, orderXp);
        await recordEvent(refs.user.id, "order");
        await checkBadges(refs.user.id);

        if (refs.order) {
          notifyOrderPlaced(
            refs.user,
            refs.order.id,
            payment.amount,
            {}
          ).catch(() => {});
        }
        if (earnedPoints > 0) {
          notifyLoyaltyEarned(refs.user, earnedPoints, 0).catch(() => {});
        }
      }
    }
    if (refs.order) {
      const ordSnap = refs.order; // snapshot محلی — closure امن
      import("@/lib/realtime")
        .then(({ emitToAdmins }) =>
          emitToAdmins("order:paid", {
            orderId: ordSnap.id,
            orderShortId: ordSnap.id.slice(-8),
            payable: payment.amount,
            gateway: payment.gateway,
          })
        )
        .catch(() => {});
    }
  } catch (e) {
    const { structLog, errorInfo } = await import("@/lib/logger");
    structLog("error", "payment_callback_post_commit_failed", {
      route: "payments/callback",
      error: errorInfo(e),
    });
  }

  return {
    ok: true,
    duplicate: false,
    code: walletCreditedForCancelled ? "VERIFIED_REFUNDED_TO_WALLET" : "VERIFIED",
    message: walletCreditedForCancelled
      ? "پرداخت تأیید شد اما سفارش لغو بوده — مبلغ به کیف پول برگشت"
      : "پرداخت تأیید و سفارش نهایی شد",
    paymentId: payment.id,
    orderId: payment.orderId,
  };
}
