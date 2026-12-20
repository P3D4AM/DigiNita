import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/authGuards";
import { queueStats, ensureWorker, JOB_TYPE_LABELS } from "@/lib/queue";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   صف پردازش (Message Queue) — /api/admin/queue  (گارد JWT ادمین)
   GET  → آمار + لیست کارها (فیلتر وضعیت/نوع + صفحه‌بندی)
   POST → retry | run-now | purge-done | wake-worker
   ================================================================ */

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  ensureWorker(); // اطمینان از فعال بودن کارگر

  const url = req.nextUrl;
  const status = url.searchParams.get("status") || "all";
  const type = url.searchParams.get("type") || "all";
  const page = Math.max(1, Number(url.searchParams.get("page")) || 1);
  const perPage = Math.min(100, Math.max(10, Number(url.searchParams.get("perPage")) || 30));

  const where: any = {};
  if (status !== "all") where.status = status;
  if (type !== "all") where.type = type;

  const [jobs, total, stats] = await Promise.all([
    db.job.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      skip: (page - 1) * perPage,
      take: perPage,
    }),
    db.job.count({ where }),
    queueStats(),
  ]);

  return NextResponse.json({
    jobs: jobs.map((j) => ({
      id: j.id,
      type: j.type,
      typeLabel: JOB_TYPE_LABELS[j.type] || j.type,
      status: j.status,
      priority: j.priority,
      attempts: j.attempts,
      maxAttempts: j.maxAttempts,
      payload: j.payload.length > 400 ? j.payload.slice(0, 400) + "…" : j.payload,
      error: j.error,
      durationMs: j.durationMs,
      runAt: j.runAt.toISOString(),
      createdAt: j.createdAt.toISOString(),
      doneAt: j.doneAt?.toISOString() || null,
    })),
    total,
    page,
    perPage,
    pages: Math.ceil(total / perPage) || 1,
    stats,
    typeLabels: JOB_TYPE_LABELS,
  });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const { action, id } = await req.json();

    /* تلاش مجدد کار ناموفق/مرده */
    if (action === "retry") {
      const job = await db.job.findUnique({ where: { id } });
      if (!job) return NextResponse.json({ error: "کار یافت نشد" }, { status: 404 });
      if (!["failed", "dead", "done"].includes(job.status)) {
        return NextResponse.json({ error: "فقط کارهای ناموفق/مرده قابل تلاش مجدد هستند" }, { status: 400 });
      }
      await db.job.update({
        where: { id },
        data: { status: "queued", attempts: 0, error: null, runAt: new Date(), lockedAt: null },
      });
      ensureWorker();
      return NextResponse.json({ ok: true });
    }

    /* اجرای فوری کار در صف */
    if (action === "run-now") {
      const job = await db.job.findUnique({ where: { id } });
      if (!job) return NextResponse.json({ error: "کار یافت نشد" }, { status: 404 });
      await db.job.update({
        where: { id },
        data: { status: "queued", runAt: new Date(), lockedAt: null },
      });
      ensureWorker();
      return NextResponse.json({ ok: true });
    }

    /* پاکسازی کارهای انجام‌شده قدیمی */
    if (action === "purge-done") {
      const r = await db.job.deleteMany({ where: { status: "done", createdAt: { lt: new Date(Date.now() - 3600_000) } } });
      return NextResponse.json({ ok: true, deleted: r.count });
    }

    /* بیدار کردن کارگر */
    if (action === "wake-worker") {
      ensureWorker();
      return NextResponse.json({ ok: true, workerRunning: true });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/queue", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
