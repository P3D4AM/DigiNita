/* ================================================================
   چرخه حیات سفارش — Phase 2.2 مالی (یکپارچگی سفارش/موجودی)

   اصول:
     ۱) موجودی در «ثبت سفارش» کسر می‌شود (orders/route.ts)؛ این ماژول
        تکلیف آن را در تمام مسیرهای ناموفق/لغو/انقضا مشخص می‌کند:
        آزادسازی + بازگرداندن «sold» — دقیقاً یک‌بار.
     ۲) «دقیقاً یک‌بار» با claim اتمیک روی خودِ وضعیت سفارش تضمین
        می‌شود:
            UPDATE Order SET status='cancelled'
            WHERE id=? AND status IN (<وضعیت‌های زنده>)
        فقط یک اجرا count=1 می‌گیرد؛ اجراها/تکرارها بعدی duplicate
        می‌بینند و هیچ عارضه جانبی دوم ندارند (Idempotent).
     ۳) انتقال وضعیت‌های نامعتبر از مسیر مدیریت ممکن نیست —
        TRANSITIONS فقط مسیرهای مجاز را تعریف می‌کند.
     ۴) هر تغییر، ردیف OrderEvent (عامل + علت + زمان) ثبت می‌کند —
        Audit Trail مالی حفظ می‌شود.

   وضعیت‌های Order:
     awaiting_payment → paid | cancelled
     processing       → shipped | delivered | cancelled
     paid             → shipped | delivered | (cancelled فقط از مسیر بازپرداخت کامل)
     shipped          → delivered
     delivered        → (پایانی)
     cancelled        → (پایانی)
   ================================================================ */

import { db } from "@/lib/db";
import { creditWallet } from "@/lib/wallet";
import { structLog } from "@/lib/logger";

export type OrderStatus =
  | "awaiting_payment"
  | "processing"
  | "paid"
  | "shipped"
  | "delivered"
  | "cancelled";

export const ORDER_STATUSES_ALL: OrderStatus[] = [
  "awaiting_payment", "processing", "paid", "shipped", "delivered", "cancelled",
];

/** وضعیت‌هایی که سفارش در آن‌ها موجودی را «نگه داشته» است */
const STOCK_HOLDING: OrderStatus[] = ["awaiting_payment", "processing", "paid", "shipped"];

/** نقشه انتقال‌های مجاز (از → مجموعه به) */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  awaiting_payment: ["paid", "cancelled"],
  processing: ["shipped", "delivered", "cancelled"],
  // paid: آماده‌سازی/ارسال/تحویل؛ لغو فقط از مسیر بازپرداخت کامل (cancelOrderAfterFullRefund)
  paid: ["processing", "shipped", "delivered"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export class OrderLifecycleError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 409, code = "ORDER_LIFECYCLE") {
    super(message);
    this.name = "OrderLifecycleError";
    this.status = status;
    this.code = code;
  }
}

/** خطاهای «گذرا» قفل SQLite — تکرار تراکنش امن است (ROLLBACK شده) */
export async function withLifecycleTxRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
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

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];
type DbOrTx = typeof db | Tx;

interface LifecycleActor {
  /** شناسه ادمین/کاربر (null = سیستم/cron) */
  actorId?: string | null;
  actorRole?: "admin" | "system" | "user";
  reason?: string | null;
}

async function logOrderEvent(
  tx: DbOrTx,
  orderId: string,
  type: string,
  data: LifecycleActor & { fromStatus?: string | null; toStatus?: string | null; note?: string | null }
) {
  await tx.orderEvent.create({
    data: {
      orderId,
      type,
      fromStatus: data.fromStatus ?? null,
      toStatus: data.toStatus ?? null,
      actorId: data.actorId ?? null,
      actorRole: data.actorRole ?? "system",
      reason: data.reason ?? null,
      note: data.note ?? null,
    },
  });
}

/* ----------------------------------------------------------------
   آزادسازی موجودی سفارش — داخل تراکنش صدا زده می‌شود
   آیتم‌های نرمال (orderItems) + فال‌بک legacy JSON برای سفارش‌های قدیمی.
   caller باید «claim» وضعیت را انجام داده باشد؛ این تابع فرض می‌کند
   آزادسازی هنوز اتفاق نیفتاده (تضمین‌شده توسط claim اتمیک).
   ---------------------------------------------------------------- */
export async function releaseOrderStock(tx: DbOrTx, orderId: string): Promise<{ items: { productId: string; qty: number }[] }> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    include: { orderItems: true },
  });
  if (!order) return { items: [] };

  let items: { productId: string; qty: number }[] = order.orderItems
    .filter((it) => it.productId)
    .map((it) => ({ productId: it.productId!, qty: it.qty }));

  // فال‌بک legacy — سفارش‌های قبل از نرمال‌سازی (items JSON)
  if (!items.length) {
    try {
      const legacy = JSON.parse(order.items || "[]");
      if (Array.isArray(legacy)) {
        items = legacy
          .filter((it: any) => it?.productId && Number(it?.qty) > 0)
          .map((it: any) => ({ productId: String(it.productId), qty: Math.floor(Number(it.qty)) }));
      }
    } catch {
      /* JSON خراب legacy — رد شو */
    }
  }

  for (const it of items) {
    // موجودی برمی‌گردد + شمارنده «sold» که هنگام ثبت سفارش زیاد شده بود کم می‌شود
    await tx.product.updateMany({
      where: { id: it.productId },
      data: { stock: { increment: it.qty }, sold: { decrement: it.qty } },
    });
  }
  return { items };
}

/* ----------------------------------------------------------------
   لغو سفارش — تنها نقطه لغو برای همه مسیرها (مدیر/cron/سیستم)

   قواعد:
     - awaiting_payment / processing → لغو + آزادسازی موجودی + بستن
       نشست‌های باز پرداخت (failed) + ثبت رویداد.
     - paid(wallet) → فقط با refundWallet=true: لغو + بازگشت وجه به
       کیف پول (دفتر کل) + آزادسازی موجودی — همه اتمیک.
     - paid(online) → رد: لغو سفارش درگاهی فقط از مسیر «بازپرداخت کامل»
       (Refund → cancelOrderAfterFullRefund) تا وجه و موجودی هم‌زمان
       تعیین تکلیف شوند.
     - shipped/delivered → رد (مسیر مرجوعی).
     - cancelled → idempotent: بدون هیچ عارضه دوم، نتیجه «قبلاً لغو شده».

   خروجی duplicate=true یعنی این سفارش قبلاً در همین وضعیت پایانی بوده
   و «هیچ» تغییری اعمال نشد (نه موجودی، نه کیف پول، نه رویداد مالی).
   ---------------------------------------------------------------- */
export interface CancelOrderResult {
  ok: boolean;
  duplicate: boolean;
  code: string;
  message: string;
  orderId: string;
  fromStatus?: string;
  walletRefunded?: number;
  releasedItems?: number;
}

export async function cancelOrder(params: {
  orderId: string;
  actor?: LifecycleActor;
  /** true = سفارش paid-کیف‌پولی همراه با بازگشت وجه به کیف پول لغو شود */
  refundWallet?: boolean;
  source: string;
  /** اگر true، رد صریح به‌جای خطا برای وضعیت‌های غیرقابل لغو (برای cron) */
  quiet?: boolean;
}): Promise<CancelOrderResult> {
  const { orderId, actor = {}, refundWallet = false, source, quiet = false } = params;

  return withLifecycleTxRetry(() =>
    db.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({
          where: { id: orderId },
          include: { orderItems: true },
        });
        if (!order) {
          throw new OrderLifecycleError("سفارش یافت نشد", 404, "ORDER_NOT_FOUND");
        }

        /* ---------- ۱) idempotency — سفارشِ از قبل لغوشده ---------- */
        if (order.status === "cancelled") {
          return {
            ok: true, duplicate: true, code: "ALREADY_CANCELLED",
            message: "این سفارش قبلاً لغو شده است — هیچ تغییری اعمال نشد",
            orderId, fromStatus: order.status,
          } satisfies CancelOrderResult;
        }

        const from = order.status as OrderStatus;

        /* ---------- ۲) مسیرهای غیرقابل لغو ---------- */
        if (from === "shipped" || from === "delivered") {
          const err = new OrderLifecycleError(
            "سفارش ارسال/تحویل‌شده قابل لغو نیست — از فرایند مرجوعی استفاده کنید",
            409, "NOT_CANCELLABLE"
          );
          if (quiet) {
            return {
              ok: false, duplicate: false, code: err.code, message: err.message, orderId, fromStatus: from,
            };
          }
          throw err;
        }

        if (from === "paid") {
          // paid آنلاین → وجه از درگاه آمده؛ لغو فقط از مسیر بازپرداخت کامل
          if (order.paymentMethod === "online") {
            const err = new OrderLifecycleError(
              "لغو سفارش پرداخت‌شدهٔ آنلاین فقط پس از «بازپرداخت کامل» از درگاه انجام می‌شود — از عملیات بازپرداخت استفاده کنید",
              409, "REQUIRES_GATEWAY_REFUND"
            );
            if (quiet) {
              return { ok: false, duplicate: false, code: err.code, message: err.message, orderId, fromStatus: from };
            }
            throw err;
          }
          // paid کیف‌پولی → بازگشت وجه صریح لازم است (تعیین تکلیف وجه)
          if (order.paymentMethod === "wallet" && !refundWallet) {
            const err = new OrderLifecycleError(
              "برای لغو سفارش پرداخت‌شده با کیف پول، بازگشت وجه به کیف پول را صریح تأیید کنید (refundWallet=true)",
              409, "NEEDS_REFUND_DECISION"
            );
            if (quiet) {
              return { ok: false, duplicate: false, code: err.code, message: err.message, orderId, fromStatus: from };
            }
            throw err;
          }
          if (order.paymentMethod === "wallet" && refundWallet) {
            return await cancelPaidWalletOrder(tx, order, actor, source);
          }
          // روش پرداخت ناشناخته روی paid → محافظه‌کارانه رد شو
          const err = new OrderLifecycleError(
            "روش پرداخت این سفارش قابل تأیید نیست — لغو خودکار انجام نشد",
            409, "UNKNOWN_PAYMENT_METHOD"
          );
          if (quiet) {
            return { ok: false, duplicate: false, code: err.code, message: err.message, orderId, fromStatus: from };
          }
          throw err;
        }

        /* ---------- ۳) لغو مسیرهای زنده بدون پرداخت قطعی ----------
           claim اتمیک: فقط اگر وضعیت هنوز awaiting_payment/processing
           باشد این UPDATE ردیف را می‌گیرد — اجرای همزمان/تکراری بعدی
           duplicate است و موجودی دوباره آزاد نمی‌شود. */
        const claimed = await tx.order.updateMany({
          where: { id: orderId, status: { in: ["awaiting_payment", "processing"] } },
          data: { status: "cancelled" },
        });
        if (claimed.count === 0) {
          // رقابت: مسیر دیگر (callback/cron/لغو همزمان) جلو زد — بدون عارضه دوم
          const fresh = await tx.order.findUnique({ where: { id: orderId }, select: { status: true } });
          return {
            ok: true, duplicate: true, code: "CONCURRENTLY_CLOSED",
            message: "این سفارش هم‌زمان در مسیر دیگری تکلیف یافت — تغییری اعمال نشد",
            orderId, fromStatus: fresh?.status || from,
          } satisfies CancelOrderResult;
        }

        /* ---------- ۴) آزادسازی موجودی + sold ---------- */
        const released = await releaseOrderStock(tx, orderId);

        /* ---------- ۵) بستن نشست‌های باز پرداخت ---------- */
        await tx.payment.updateMany({
          where: { orderId, status: { in: ["pending", "redirected"] } },
          data: { status: "failed", message: "سفارش لغو شد" },
        });

        /* ---------- ۶) Audit Trail ---------- */
        await logOrderEvent(tx, orderId, "status_change", {
          ...actor, fromStatus: from, toStatus: "cancelled",
          reason: actor.reason || `لغو سفارش (${source})`,
          note: `آزادسازی ${released.items.length} قلم موجودی`,
        });
        if (released.items.length) {
          await logOrderEvent(tx, orderId, "stock_release", {
            ...actor, fromStatus: "cancelled", toStatus: "cancelled",
            note: released.items.map((i) => `${i.productId.slice(-6)}×${i.qty}`).join(", "),
          });
        }

        structLog("info", "order_cancelled", {
          route: "orders/lifecycle",
          orderId, fromStatus: from, source,
          releasedItems: released.items.length,
        });

        return {
          ok: true, duplicate: false, code: "CANCELLED",
          message: "سفارش لغو و موجودی آزاد شد",
          orderId, fromStatus: from,
          releasedItems: released.items.length,
        } satisfies CancelOrderResult;
      },
      { timeout: 15000, maxWait: 10000 }
    )
  );
}

/** لغو سفارش پرداخت‌شدهٔ کیف‌پولی با بازگشت وجه — همه اتمیک */
async function cancelPaidWalletOrder(
  tx: Tx,
  order: { id: string; userId: string; payable: number; paymentRef: string | null },
  actor: LifecycleActor,
  source: string
): Promise<CancelOrderResult> {
  const claimed = await tx.order.updateMany({
    where: { id: order.id, status: "paid" },
    data: { status: "cancelled" },
  });
  if (claimed.count === 0) {
    return {
      ok: true, duplicate: true, code: "CONCURRENTLY_CLOSED",
      message: "این سفارش هم‌زمان در مسیر دیگری تکلیف یافت — تغییری اعمال نشد",
      orderId: order.id,
    };
  }

  // بازگشت وجه به کیف پول — دفتر کل، دقیقاً یک‌بار (داخل همان تراکنش claim)
  const credit = await creditWallet(tx, order.userId, {
    amount: order.payable,
    type: "refund",
    description: `بازگشت وجه لغو سفارش کیف‌پولی ${order.id.slice(-8)}`,
    referenceType: "order",
    referenceId: order.id,
    orderId: order.id,
  });

  const released = await releaseOrderStock(tx, order.id);

  await logOrderEvent(tx, order.id, "status_change", {
    ...actor, fromStatus: "paid", toStatus: "cancelled",
    reason: actor.reason || `لغو سفارش پرداخت‌شده (${source})`,
    note: `بازگشت ${order.payable} تومان به کیف پول + آزادسازی ${released.items.length} قلم`,
  });
  await logOrderEvent(tx, order.id, "wallet_refund", {
    ...actor, fromStatus: "paid", toStatus: "cancelled",
    note: `موجودی ${credit.balanceBefore} → ${credit.balanceAfter}`,
    reason: actor.reason,
  });
  if (released.items.length) {
    await logOrderEvent(tx, order.id, "stock_release", {
      ...actor, fromStatus: "paid", toStatus: "cancelled",
      note: released.items.map((i) => `${i.productId.slice(-6)}×${i.qty}`).join(", "),
    });
  }

  structLog("info", "order_cancelled_wallet_refund", {
    route: "orders/lifecycle",
    orderId: order.id, amount: order.payable, source,
  });

  return {
    ok: true, duplicate: false, code: "CANCELLED_WALLET_REFUNDED",
    message: "سفارش لغو شد، وجه به کیف پول بازگشت و موجودی آزاد شد",
    orderId: order.id, fromStatus: "paid",
    walletRefunded: order.payable,
    releasedItems: released.items.length,
  };
}

/* ----------------------------------------------------------------
   لغو سفارش پرداخت‌شدهٔ درگاهی — پس از «بازپرداخت کامل» موفق صدا
   زده می‌شود (از refunds.ts). وجه از درگاه برگشته؛ موجودی آزاد
   می‌شود؛ سفارش و Payment هم‌زمان سازگار می‌شوند.
   ---------------------------------------------------------------- */
export async function cancelOrderAfterFullRefundTx(
  tx: Tx,
  params: {
    orderId: string;
    paymentId: string;
    /** جمع بازپرداخت «قطعی» (نه رزرو) */
    refundTotal: number;
    actor?: LifecycleActor;
  }
): Promise<CancelOrderResult> {
  const { orderId, paymentId, refundTotal, actor = {} } = params;

  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) {
    throw new OrderLifecycleError("سفارش یافت نشد", 404, "ORDER_NOT_FOUND");
  }
  if (order.status === "cancelled") {
    return {
      ok: true, duplicate: true, code: "ALREADY_CANCELLED",
      message: "سفارش قبلاً لغو شده است", orderId,
    } satisfies CancelOrderResult;
  }
  const from = order.status as OrderStatus;
  if (from === "shipped" || from === "delivered") {
    /* کالا رفته — مرجوعی موجودی را برمی‌گرداند؛ وضعیت سفارش حفظ می‌شود
       (بازپرداختِ کالای تحویل‌شده نباید باعث آزادسازی اشتباه موجودی شود) */
    await logOrderEvent(tx, orderId, "status_change", {
      ...actor, fromStatus: from, toStatus: from,
      reason: "بازپرداخت کامل بدون لغو — کالا ارسال/تحویل شده",
      note: `پرداخت ${paymentId.slice(-6)} به‌طور کامل بازگردانده شد (${refundTotal} تومان)`,
    });
    return {
      ok: true, duplicate: false, code: "REFUNDED_KEPT_STATUS",
      message: "بازپرداخت کامل ثبت شد؛ سفارش تحویل‌شده لغو نشد",
      orderId, fromStatus: from,
    } satisfies CancelOrderResult;
  }

  const claimed = await tx.order.updateMany({
    where: { id: orderId, status: { in: ["paid", "processing", "awaiting_payment"] } },
    data: { status: "cancelled" },
  });
  if (claimed.count === 0) {
    return {
      ok: true, duplicate: true, code: "CONCURRENTLY_CLOSED",
      message: "سفارش هم‌زمان در مسیر دیگری تکلیف یافت", orderId,
    } satisfies CancelOrderResult;
  }

  const released = await releaseOrderStock(tx, orderId);

  await logOrderEvent(tx, orderId, "status_change", {
    ...actor, fromStatus: from, toStatus: "cancelled",
    reason: "لغو پس از بازپرداخت کامل از درگاه",
    note: `پرداخت ${paymentId.slice(-6)} — ${refundTotal} تومان برگشت؛ ${released.items.length} قلم موجودی آزاد شد`,
  });
  if (released.items.length) {
    await logOrderEvent(tx, orderId, "stock_release", {
      ...actor, fromStatus: from, toStatus: "cancelled",
      note: released.items.map((i) => `${i.productId.slice(-6)}×${i.qty}`).join(", "),
    });
  }

  structLog("info", "order_cancelled_after_refund", {
    route: "orders/lifecycle", orderId, paymentId, refundTotal,
  });

  return {
    ok: true, duplicate: false, code: "CANCELLED_AFTER_REFUND",
    message: "بازپرداخت کامل ثبت شد، سفارش لغو و موجودی آزاد شد",
    orderId, fromStatus: from, releasedItems: released.items.length,
  } satisfies CancelOrderResult;
}

/**
 * wrapper مستقل — تراکنش خودش را باز می‌کند.
 * منطق اصلی در cancelOrderAfterFullRefundTx است تا از «همان تراکنشِ
 * نهایی‌سازی بازپرداخت» (refunds.ts) با tx مشترک اجرا شود:
 * ثبت موفقیت بازپرداخت + لغو سفارش + آزادسازی موجودی = یک تراکنش
 * اتمیک (یا همه یا هیچ). این wrapper فقط برای مسیر بازیابی/ادمین است.
 */
export async function cancelOrderAfterFullRefund(params: {
  orderId: string;
  paymentId: string;
  refundTotal: number;
  actor?: LifecycleActor;
}): Promise<CancelOrderResult> {
  const { orderId, paymentId, refundTotal, actor = {} } = params;
  return withLifecycleTxRetry(() =>
    db.$transaction(
      (tx) => cancelOrderAfterFullRefundTx(tx, { orderId, paymentId, refundTotal, actor }),
      { timeout: 15000, maxWait: 10000 }
    )
  );
}

/* ----------------------------------------------------------------
   انتقال وضعیت ادمین — فقط مسیرهای مجاز TRANSITIONS
   لغو (→ cancelled) به cancelOrder هدایت می‌شود تا منطق مالی/موجودی
   یکجا بماند؛ سایر انتقال‌ها ساده‌اند اما همه Audit می‌شوند.
   ---------------------------------------------------------------- */
export async function transitionOrderStatus(params: {
  orderId: string;
  toStatus: OrderStatus;
  actor: { actorId: string | null; reason?: string | null };
  refundWallet?: boolean;
}): Promise<{ ok: boolean; code: string; message: string; order?: { id: string; status: string; userId: string } }> {
  const { orderId, toStatus, actor, refundWallet = false } = params;

  // لغو → مسیر مالی کامل
  if (toStatus === "cancelled") {
    const r = await cancelOrder({
      orderId,
      actor: { actorId: actor.actorId, actorRole: "admin", reason: actor.reason },
      refundWallet,
      source: "admin-status",
    });
    return { ok: r.ok, code: r.code, message: r.message };
  }

  return withLifecycleTxRetry(() =>
    db.$transaction(
      async (tx) => {
        const order = await tx.order.findUnique({ where: { id: orderId } });
        if (!order) throw new OrderLifecycleError("سفارش یافت نشد", 404, "ORDER_NOT_FOUND");

        const from = order.status as OrderStatus;
        if (from === toStatus) {
          return { ok: true, code: "NO_CHANGE", message: "سفارش از قبل در همین وضعیت است", order: { id: order.id, status: order.status, userId: order.userId } };
        }

        // paid از مسیر ادمین «هرگز» با PATCH خام ست نمی‌شود — فقط verify درگاه
        if (toStatus === "paid") {
          throw new OrderLifecycleError(
            "وضعیت paid فقط از طریق تأیید سروری درگاه تنظیم می‌شود",
            409, "PAID_VIA_VERIFY_ONLY"
          );
        }
        const allowed = ORDER_TRANSITIONS[from] || [];
        if (!allowed.includes(toStatus)) {
          throw new OrderLifecycleError(
            `انتقال وضعیت «${from}» به «${toStatus}» مجاز نیست`,
            409, "INVALID_TRANSITION"
          );
        }

        await tx.order.update({ where: { id: orderId }, data: { status: toStatus } });
        await logOrderEvent(tx, orderId, "status_change", {
          actorId: actor.actorId, actorRole: "admin",
          fromStatus: from, toStatus,
          reason: actor.reason || "تغییر وضعیت توسط مدیر",
        });

        structLog("info", "order_status_changed", {
          route: "orders/lifecycle", orderId, from, to: toStatus,
        });

        return { ok: true, code: "UPDATED", message: "وضعیت سفارش بروزرسانی شد", order: { id: order.id, status: toStatus, userId: order.userId } };
      },
      { timeout: 15000, maxWait: 10000 }
    )
  );
}

/** آیا سفارش در وضعیت نگه‌دارنده موجودی است؟ (برای گزارش/عیب‌یابی) */
export function isStockHolding(status: string): boolean {
  return STOCK_HOLDING.includes(status as OrderStatus);
}
