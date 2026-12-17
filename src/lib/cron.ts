import { db } from "@/lib/db";
import { OPTIMIZER_TASKS, runTask } from "@/lib/optimizer";

/* ================================================================
   زمان‌بند کرون‌جاب پلاگین بهینه‌سازی + چرخه مالی
   - با register() در instrumentation.ts و در هر بوت سرور روشن می‌شود
   - هر ۶۰ ثانیه چک می‌کند کدام جاب سررسید شده و همان‌جا اجرا می‌کند
   - در dev با هات‌ری‌لود فقط یک نمونه در هر پروسه زنده می‌ماند (گارد globalThis)
   - برای صفحات بدون ترافیک هم اجرا می‌شود چون interval مستقل از request است

   Phase 2.2 مالی — جاب‌های چرخه سفارش/پرداخت:
   - payment-expire-cleanup (هر ۵ دقیقه): انقضای نشست‌های پرداخت
     باز + لغو/آزادسازی موجودی سفارش‌های پرداخت‌نشدهٔ به‌سررسیده
     (idempotent + قابل ادامه پس از وقفه + ثبت خطا در CronRun)
   ================================================================ */

const TICK_MS = 60 * 1000;
const DEFAULT_INTERVALS: Record<string, number> = {
  "db-optimize": 1440,   // روزانه
  "image-compress": 720, // هر ۱۲ ساعت
  "temp-clean": 360,     // هر ۶ ساعت
  "asset-minify": 1440,  // روزانه
  "cache-warm": 60,      // هر ساعت
  // ===== Phase 2.2 مالی =====
  "payment-expire-cleanup": 5, // هر ۵ دقیقه — Cleanup سفارش‌های پرداخت‌نشده
};

interface SchedulerState {
  timer?: ReturnType<typeof setInterval>;
  running: Set<string>;
  booted: boolean;
}

const g = globalThis as unknown as { __digiCron?: SchedulerState };
if (!g.__digiCron) g.__digiCron = { running: new Set(), booted: false };

/** همه جاب‌های قابل زمان‌بندی — بهینه‌سازی + چرخه مالی */
export async function availableTaskKeys(): Promise<string[]> {
  return [...Object.keys(OPTIMIZER_TASKS), "payment-expire-cleanup"];
}

export async function ensureJobsSeeded() {
  for (const [key, def] of Object.entries(OPTIMIZER_TASKS)) {
    await db.cronJob.upsert({
      where: { key },
      create: {
        key,
        title: def.title,
        enabled: true,
        intervalMinutes: DEFAULT_INTERVALS[key] ?? 1440,
        nextRunAt: new Date(Date.now() + (DEFAULT_INTERVALS[key] ?? 1440) * 60_000),
      },
      update: {},
    });
  }
  /* جاب چرخه مالی — عنوان ثابت؛ run از lib/orders/cleanup */
  await db.cronJob.upsert({
    where: { key: "payment-expire-cleanup" },
    create: {
      key: "payment-expire-cleanup",
      title: "انقضای پرداخت‌ها و پاک‌سازی سفارش‌های پرداخت‌نشده",
      enabled: true,
      intervalMinutes: DEFAULT_INTERVALS["payment-expire-cleanup"],
      nextRunAt: new Date(Date.now() + 5_000), // اولین اجرا ۵ ثانیه بعد از بوت
    },
    update: {},
  });
}

/** اجرای یک جاب با کلید — از cron و مسیر مدیریت */
export async function executeJob(key: string) {
  const state = g.__digiCron!;
  if (state.running.has(key)) return { ok: false, savedBytes: 0, details: ["اجرای موازی رد شد"], error: "already-running" } as any; // جلوگیری از اجرای موازی
  state.running.add(key);
  const t0 = Date.now();
  let result;
  try {
    if (key === "payment-expire-cleanup") {
      const { runUnpaidOrderCleanup } = await import("@/lib/orders/cleanup");
      const summary = await runUnpaidOrderCleanup();
      result = {
        ok: summary.ok,
        savedBytes: 0,
        details: [
          `نشست‌های منقضی: ${summary.expiredPayments}`,
          `سفارش‌های لغوشده: ${summary.cancelledOrders}`,
          `هم‌زمان/تکراری: ${summary.skippedConcurrent}`,
          `خطاها: ${summary.errors}`,
          ...summary.details,
        ],
        error: summary.errors > 0 ? `${summary.errors} خطا — لاگ structLog را ببینید` : undefined,
      };
    } else {
      result = await runTask(key);
    }
  } catch (e: any) {
    result = { ok: false, savedBytes: 0, details: [], error: e?.message || String(e) };
  } finally {
    state.running.delete(key);
  }
  const durationMs = Date.now() - t0;
  const summary = { ...result, durationMs };
  try {
    await db.cronRun.create({
      data: {
        jobKey: key,
        status: result.ok ? "success" : "error",
        durationMs,
        savedBytes: result.savedBytes || 0,
        result: JSON.stringify(summary).slice(0, 8000),
      },
    });
    const job = await db.cronJob.findUnique({ where: { key } });
    if (job) {
      await db.cronJob.update({
        where: { key },
        data: {
          lastRunAt: new Date(),
          runsCount: job.runsCount + 1,
          lastStatus: result.ok ? "success" : "error",
          lastResult: JSON.stringify(summary).slice(0, 8000),
          totalSavedBytes: job.totalSavedBytes + (result.savedBytes || 0),
          nextRunAt: new Date(Date.now() + job.intervalMinutes * 60_000),
        },
      });
    }
    // فقط ۵۰۰ رکورد آخر تاریخ را نگه دار
    const old = await db.cronRun.findMany({ where: { jobKey: key }, orderBy: { startedAt: "desc" }, skip: 500, select: { id: true } });
    if (old.length) await db.cronRun.deleteMany({ where: { id: { in: old.map((r) => r.id) } } });
  } catch { /* دیتابیس در دسترس نیست — بی‌صدا رد شو */ }
  return summary;
}

async function tick() {
  try {
    const now = new Date();
    const due = await db.cronJob.findMany({ where: { enabled: true, OR: [{ nextRunAt: { lte: now } }, { nextRunAt: null }] } });
    for (const job of due) {
      const known = OPTIMIZER_TASKS[job.key] || job.key === "payment-expire-cleanup";
      if (!known) continue;
      executeJob(job.key); // بدون await — اجرای موازیِ مستقل
    }
  } catch { /* ساکت */ }
}

export function startScheduler() {
  const state = g.__digiCron!;
  if (state.booted) return;
  state.booted = true;
  ensureJobsSeeded()
    .then(() => tick())
    .catch(() => {});
  state.timer = setInterval(tick, TICK_MS);
  if (state.timer.unref) state.timer.unref(); // مانع بلاک شدن shutdown نمی‌شود
  console.log("[optimizer-cron] ⏱ زمان‌بند بهینه‌سازی + چرخه مالی دیجی‌استور فعال شد (تیک هر ۶۰ ثانیه)");
}
