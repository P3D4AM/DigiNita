import { db } from "@/lib/db";

/* ================================================================
   Message Queue — صف پردازش‌های پس‌زمینه
   الگوی سازگار با Redis/BullMQ اما مستقل از سرویس بیرونی:
   - اولویت (۱ = بیشترین)، تأخیر (delayed jobs)
   - تلاش مجدد با backoff نمایی + صف سکوی مرگ (dead-letter)
   - کارگر تکی درون‌پروسه‌سی با globalThis (ایمن در برابر hot-reload)
   - بازیابی کارهای معلق پس از کرش (stale processing > ۵ دقیقه)

   انواع کار:
   - sms.send        → ارسال پیامک (پنل‌های ایرانی)
   - email.send      → ارسال ایمیل قالبی
   - webhook.deliver → تحویل وب‌هوک به endpoint خارجی
   - webhook.ping    → تست اتصال endpoint
   - notify.push     → پوش اعلان زنده (WebSocket) به کاربر
   - gamify.badges   → بررسی و اعطای نشان‌ها (پردازش سنگین)
   ================================================================ */

export type JobType =
  | "sms.send"
  | "email.send"
  | "webhook.deliver"
  | "webhook.ping"
  | "notify.push"
  | "gamify.badges";

export const JOB_TYPE_LABELS: Record<string, string> = {
  "sms.send": "ارسال پیامک",
  "email.send": "ارسال ایمیل",
  "webhook.deliver": "تحویل وب‌هوک",
  "webhook.ping": "تست وب‌هوک",
  "notify.push": "پوش اعلان زنده",
  "gamify.badges": "بررسی نشان‌ها",
};

export interface EnqueueOptions {
  /** اجرا بعد از N میلی‌ثانیه */
  delayMs?: number;
  /** ۱ = بیشترین اولویت (پیش‌فرض ۵) */
  priority?: number;
  maxAttempts?: number;
}

/** Backoff تلاش مجدد — نمایی: ۳۰ث، ۲د، ۱۰د، ۳۰د */
const BACKOFF_MS = [30_000, 120_000, 600_000, 1_800_000];

/** افزودن کار به صف */
export async function enqueue(type: JobType, payload: Record<string, unknown>, opts: EnqueueOptions = {}) {
  const job = await db.job.create({
    data: {
      type,
      payload: JSON.stringify(payload),
      priority: opts.priority ?? 5,
      maxAttempts: opts.maxAttempts ?? 3,
      runAt: new Date(Date.now() + (opts.delayMs || 0)),
    },
  });
  ensureWorker(); // بیدار کردن فوری کارگر
  return job;
}

/* ---------------- Worker ---------------- */

interface WorkerGlobal {
  __queueTimer?: ReturnType<typeof setInterval>;
  __queueBusy?: boolean;
}

const g = globalThis as typeof globalThis & WorkerGlobal;

/** اجرای منطق کار — import داینامیک برای شکستن وابستگی حلقوی */
async function runJob(type: string, payload: any): Promise<unknown> {
  switch (type) {
    case "sms.send": {
      const { sendSms } = await import("@/lib/sms");
      return sendSms(payload.phone, payload.text, payload.template);
    }
    case "email.send": {
      const { sendTemplateEmail } = await import("@/lib/email");
      return sendTemplateEmail(
        payload.template,
        payload.to,
        payload.vars || {},
        payload.name,
        payload.subject
      );
    }
    case "webhook.deliver": {
      const { deliverWebhook } = await import("@/lib/webhooks");
      return deliverWebhook(payload.deliveryId);
    }
    case "webhook.ping": {
      const { pingWebhookEndpoint } = await import("@/lib/webhooks");
      return pingWebhookEndpoint(payload.endpointId);
    }
    case "notify.push": {
      const { emitToUser } = await import("@/lib/realtime");
      return emitToUser(payload.userId, "notification:new", payload.notification);
    }
    case "gamify.badges": {
      const { checkBadges } = await import("@/lib/gamify");
      return checkBadges(payload.userId);
    }
    default:
      throw new Error(`نوع کار ناشناخته: ${type}`);
  }
}

/** اجرای یک tick از صف */
async function processTick() {
  if (g.__queueBusy) return;
  g.__queueBusy = true;
  try {
    // ۱) بازیابی کارهای معلق (کرش قبلی)
    await db.job.updateMany({
      where: { status: "processing", lockedAt: { lt: new Date(Date.now() - 5 * 60_000) } },
      data: { status: "queued", lockedAt: null },
    });

    // ۲) پردازش تا ۵ کار در هر tick
    for (let i = 0; i < 5; i++) {
      const job = await db.job.findFirst({
        where: { status: "queued", runAt: { lte: new Date() } },
        orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
      });
      if (!job) break;

      // claim اتمیک — فقط اگر همچنان queued باشد
      const claimed = await db.job.updateMany({
        where: { id: job.id, status: "queued" },
        data: { status: "processing", lockedAt: new Date(), attempts: { increment: 1 } },
      });
      if (claimed.count === 0) continue;

      const started = Date.now();
      try {
        const payload = JSON.parse(job.payload || "{}");
        const result = await Promise.race([
          runJob(job.type, payload),
          new Promise((_, rej) => setTimeout(() => rej(new Error("timeout پس از ۳۰ ثانیه")), 30_000)),
        ]);
        await db.job.update({
          where: { id: job.id },
          data: {
            status: "done",
            doneAt: new Date(),
            durationMs: Date.now() - started,
            result: result === undefined ? null : JSON.stringify(result).slice(0, 500),
            error: null,
          },
        });
        // رویداد زنده آمار صف برای داشبورد ادمین
        try {
          const { emitToAdmins } = await import("@/lib/realtime");
          emitToAdmins("queue:job", { type: job.type, status: "done", durationMs: Date.now() - started });
        } catch { /* silent */ }
      } catch (e: any) {
        const attempts = job.attempts + 1;
        const dead = attempts >= job.maxAttempts;
        const backoff = BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)];
        await db.job.update({
          where: { id: job.id },
          data: {
            status: dead ? "dead" : "queued",
            error: String(e?.message || e).slice(0, 400),
            runAt: new Date(Date.now() + backoff),
            lockedAt: null,
            durationMs: Date.now() - started,
          },
        });
        try {
          const { emitToAdmins } = await import("@/lib/realtime");
          emitToAdmins("queue:job", { type: job.type, status: dead ? "dead" : "failed", error: String(e?.message || "").slice(0, 200) });
        } catch { /* silent */ }
      }
    }
  } catch (e) {
    const { structLog, errorInfo } = await import("@/lib/logger");
    structLog("error", "queue_tick_error", { route: "lib/queue", error: errorInfo(e) });
  } finally {
    g.__queueBusy = false;
  }
}

/** راه‌اندازی کارگر پس‌زمینه (تک‌نمونه روی globalThis) */
export function ensureWorker() {
  if (g.__queueTimer) return;
  g.__queueTimer = setInterval(() => {
    processTick().catch(() => {});
  }, 2500);
  // اولین tick فوری
  processTick().catch(() => {});
}

/** آمار صف برای داشبورد ادمین */
export async function queueStats() {
  const [queued, processing, done, failed, dead] = await Promise.all([
    db.job.count({ where: { status: "queued" } }),
    db.job.count({ where: { status: "processing" } }),
    db.job.count({ where: { status: "done" } }),
    db.job.count({ where: { status: "failed" } }),
    db.job.count({ where: { status: "dead" } }),
  ]);
  const last24 = await db.job.count({
    where: { doneAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
  });
  const avg = await db.job.aggregate({
    where: { status: "done", durationMs: { not: null } },
    _avg: { durationMs: true },
  });
  const byType = await db.job.groupBy({
    by: ["type"],
    _count: { _all: true },
    where: { createdAt: { gte: new Date(Date.now() - 7 * 24 * 3600_000) } },
  });
  return {
    counts: { queued, processing, done, failed, dead },
    last24,
    avgDurationMs: Math.round(avg._avg.durationMs || 0),
    byType: byType.map((t: any) => ({ type: t.type, count: t._count._all })).sort((a: any, b: any) => b.count - a.count),
    workerRunning: !!g.__queueTimer,
  };
}
