import { db } from "@/lib/db";
import { OPTIMIZER_TASKS, runTask } from "@/lib/optimizer";

/* ================================================================
   زمان‌بند کرون‌جاب پلاگین بهینه‌سازی
   - با register() در instrumentation.ts و در هر بوت سرور روشن می‌شود
   - هر ۶۰ ثانیه چک می‌کند کدام جاب سررسید شده و همان‌جا اجرا می‌کند
   - در dev با هات‌ری‌لود فقط یک نمونه در هر پروسه زنده می‌ماند (گارد globalThis)
   - برای صفحات بدون ترافیک هم اجرا می‌شود چون interval مستقل از request است
   ================================================================ */

const TICK_MS = 60 * 1000;
const DEFAULT_INTERVALS: Record<string, number> = {
  "db-optimize": 1440,   // روزانه
  "image-compress": 720, // هر ۱۲ ساعت
  "temp-clean": 360,     // هر ۶ ساعت
  "asset-minify": 1440,  // روزانه
  "cache-warm": 60,      // هر ساعت
};

interface SchedulerState {
  timer?: ReturnType<typeof setInterval>;
  running: Set<string>;
  booted: boolean;
}

const g = globalThis as unknown as { __digiCron?: SchedulerState };
if (!g.__digiCron) g.__digiCron = { running: new Set(), booted: false };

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
}

export async function executeJob(key: string) {
  const state = g.__digiCron!;
  if (state.running.has(key)) return; // جلوگیری از اجرای موازی
  state.running.add(key);
  const t0 = Date.now();
  let result;
  try {
    result = await runTask(key);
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
      if (!OPTIMIZER_TASKS[job.key]) continue;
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
  console.log("[optimizer-cron] ⏱ زمان‌بند بهینه‌سازی دیجی‌استور فعال شد (تیک هر ۶۰ ثانیه)");
}
