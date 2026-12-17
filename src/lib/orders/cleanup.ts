/* ================================================================
   Cleanup سفارش‌های پرداخت‌نشده — Phase 2.2 مالی

   قبل از این فاز، انقضای نشست پرداخت فقط «تنبل» بود (هنگام poll
   کلاینت)؛ سفارش awaiting_payment بدون مشاهده هیچ‌وقت منقضی نمی‌شد و
   موجودی آن برای همیشه قفل می‌ماند.

   این ماژول یک جاب زمان‌بندی‌شده (هر ۵ دقیقه از cron.ts) است:

     گام ۱) نشست‌های پرداخت باز (pending/redirected) که expiresAt آن‌ها
            گذشته → failed (claim اتمیک — تکرار بی‌اثر).
     گام ۲) سفارش‌های awaiting_payment بدون هیچ نشست باز که «مهلت
            تلاش مجدد» (پیش‌فرض ۳۰ دقیقه) از آخرین پرداخت/ایجادشان
            گذشته → cancelOrder (آزادسازی موجودی، اتمیک، idempotent).
     گام ۳) سفارش‌های awaiting_payment از «TTL سخت» (پیش‌فرض ۲۴ ساعت)
            گذشته → حتی با نشست بازِ منقضی، لغو + آزادسازی.

   ویژگی‌ها:
     - اجرای مکرر امن است (claim اتمیک + cancelOrder idempotent).
     - اگر پروسه وسط کار متوقف شود، اجرای بعدی از همان جا ادامه
       می‌دهد — اسکن stateless است و هیچ جدول «در حال انجام» وجود ندارد.
     - خطاها با structLog + رکورد CronRun ثبت و قابل پیگیری‌اند.
     - هر تیک حداکثر BATCH سفارش را پردازش می‌کند تا تراکنش کوتاه
       بماند؛ باقی در تیک بعدی.
   ================================================================ */

import { db } from "@/lib/db";
import { cancelOrder } from "./lifecycle";
import { structLog } from "@/lib/logger";

/** مهلت تلاش مجدد پرداخت پس از بسته شدن آخرین نشست (دقیقه) */
const RETRY_GRACE_MINUTES = Number(process.env.ORDER_RETRY_GRACE_MINUTES || 30);
/** TTL سخت سفارش پرداخت‌نشده (ساعت) */
const ORDER_TTL_HOURS = Number(process.env.ORDER_TTL_HOURS || 24);
/** حداکثر سفارش در هر تیک */
const BATCH = Number(process.env.ORDER_CLEANUP_BATCH || 50);

export interface CleanupSummary {
  ok: boolean;
  expiredPayments: number;
  cancelledOrders: number;
  skippedConcurrent: number;
  errors: number;
  details: string[];
}

/**
 * انقضای نشست‌های باز پرداخت — claim اتمیک:
 *   UPDATE Payment SET status='failed'
 *   WHERE status IN ('pending','redirected') AND expiresAt < now
 * تکرار این عملیات بی‌اثر است (دفعات بعد count=0).
 */
export async function expireStalePayments(now = new Date()): Promise<number> {
  const res = await db.payment.updateMany({
    where: {
      status: { in: ["pending", "redirected"] },
      expiresAt: { lt: now },
    },
    data: { status: "failed", message: "مهلت پرداخت منقضی شد (پاک‌سازی زمان‌بندی‌شده)" },
  });
  if (res.count > 0) {
    structLog("info", "payment_sessions_expired", {
      route: "orders/cleanup",
      count: res.count,
    });
  }
  return res.count;
}

/** شناسه سفارش‌های awaiting_payment واجد شرایط لغو */
async function findStaleUnpaidOrderIds(now: Date): Promise<string[]> {
  const staleIds: string[] = [];

  /* ۱) بدون نشست باز + پایان مهلت تلاش مجدد */
  const grace = new Date(now.getTime() - RETRY_GRACE_MINUTES * 60_000);
  const noSession = await db.order.findMany({
    where: {
      status: "awaiting_payment",
      createdAt: { lt: grace },
      payments: { none: { status: { in: ["pending", "redirected"] } } },
    },
    select: { id: true, createdAt: true },
    orderBy: { createdAt: "asc" },
    take: BATCH,
  });
  for (const o of noSession) {
    // آخرین فعالیت پرداختی/ایجاد سفارش هم باید مهلتش گذشته باشد (فرصت تلاش مجدد)
    const last = await db.payment.findFirst({
      where: { orderId: o.id },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    });
    const lastActivity = last?.createdAt || o.createdAt;
    if (lastActivity < grace) staleIds.push(o.id);
  }

  /* ۲) TTL سخت — مستقل از وضعیت نشست‌ها */
  const hardTtl = new Date(now.getTime() - ORDER_TTL_HOURS * 3_600_000);
  if (staleIds.length < BATCH) {
    const hard = await db.order.findMany({
      where: {
        status: "awaiting_payment",
        createdAt: { lt: hardTtl },
        id: { notIn: staleIds.length ? staleIds : undefined },
      },
      select: { id: true },
      orderBy: { createdAt: "asc" },
      take: BATCH - staleIds.length,
    });
    for (const o of hard) staleIds.push(o.id);
  }

  return staleIds.slice(0, BATCH);
}

/**
 * اجرای کامل Cleanup — از cron (هر ۵ دقیقه) و مسیر مدیریت قابل
 * فراخوانی است. خروجی خلاصه قابل پیگیری برمی‌گرداند.
 */
export async function runUnpaidOrderCleanup(now = new Date()): Promise<CleanupSummary> {
  const details: string[] = [];
  let errors = 0;
  let skippedConcurrent = 0;

  let expiredPayments = 0;
  try {
    expiredPayments = await expireStalePayments(now);
    if (expiredPayments > 0) details.push(`${expiredPayments} نشست پرداخت منقضی شد`);
  } catch (e) {
    errors++;
    structLog("error", "cleanup_expire_payments_failed", {
      route: "orders/cleanup",
      error: { message: (e as Error)?.message, stack: (e as Error)?.stack },
    });
  }

  let cancelledOrders = 0;
  try {
    const staleIds = await findStaleUnpaidOrderIds(now);
    for (const orderId of staleIds) {
      try {
        const r = await cancelOrder({
          orderId,
          actor: { actorRole: "system", reason: "انقضای خودکار سفارش پرداخت‌نشده (Cleanup)" },
          source: "cleanup-cron",
          quiet: true,
        });
        if (r.ok && !r.duplicate) {
          cancelledOrders++;
          details.push(`سفارش ${orderId.slice(-8)} لغو و موجودی آزاد شد`);
        } else if (r.duplicate) {
          skippedConcurrent++;
        } else if (!r.ok) {
          details.push(`سفارش ${orderId.slice(-8)} قابل لغو نبود: ${r.code}`);
        }
      } catch (e) {
        errors++;
        structLog("error", "cleanup_cancel_order_failed", {
          route: "orders/cleanup",
          orderId,
          error: { message: (e as Error)?.message, stack: (e as Error)?.stack },
        });
      }
      /* هر سفارش در تراکنش خودش — خطای یکی، بقیه را متوقف نمی‌کند */
    }
  } catch (e) {
    errors++;
    structLog("error", "cleanup_scan_failed", {
      route: "orders/cleanup",
      error: { message: (e as Error)?.message, stack: (e as Error)?.stack },
    });
  }

  const summary: CleanupSummary = {
    ok: errors === 0,
    expiredPayments,
    cancelledOrders,
    skippedConcurrent,
    errors,
    details: details.slice(0, 20),
  };
  structLog("info", "unpaid_order_cleanup_finished", {
    route: "orders/cleanup",
    ...summary,
    details: undefined,
  });
  return summary;
}
