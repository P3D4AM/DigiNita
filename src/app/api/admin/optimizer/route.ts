import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { OPTIMIZER_TASKS } from "@/lib/optimizer";
import { ensureJobsSeeded, executeJob } from "@/lib/cron";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   پلاگین بهینه‌سازی و کرون‌جاب (ادمین)
   GET              → وضعیت جاب‌ها + آمار + تاریخ اجرا
   POST { action }  → run-now | toggle | set-interval
   ================================================================ */

function serializeJob(j: any) {
  return {
    id: j.id,
    key: j.key,
    title: j.title,
    enabled: j.enabled,
    intervalMinutes: j.intervalMinutes,
    lastRunAt: j.lastRunAt?.toISOString?.() ?? null,
    nextRunAt: j.nextRunAt?.toISOString?.() ?? null,
    runsCount: j.runsCount,
    lastStatus: j.lastStatus,
    lastResult: j.lastResult ? safeJson(j.lastResult) : null,
    totalSavedBytes: j.totalSavedBytes,
  };
}

function safeJson(s: string) {
  try { return JSON.parse(s); } catch { return { details: [s] }; }
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    await ensureJobsSeeded();
    const jobs = await db.cronJob.findMany();
    const runs = await db.cronRun.findMany({ orderBy: { startedAt: "desc" }, take: 60 });
    return NextResponse.json({
      jobs: jobs.map(serializeJob),
      runs: runs.map((r: any) => ({
        id: r.id,
        jobKey: r.jobKey,
        status: r.status,
        startedAt: r.startedAt.toISOString(),
        durationMs: r.durationMs,
        savedBytes: r.savedBytes,
        result: safeJson(r.result),
      })),
      tasks: Object.entries(OPTIMIZER_TASKS).map(([key, t]) => ({ key, title: t.title })),
    });
  } catch (e) {
    logRouteError("/api/admin/optimizer", e);
    return NextResponse.json({ error: "خطا در دریافت وضعیت بهینه‌سازی" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const body = await req.json();
    const { action, key } = body;

    if (action === "run-now") {
      if (!key || !OPTIMIZER_TASKS[key]) return NextResponse.json({ error: "تسک نامعتبر" }, { status: 400 });
      const result = await executeJob(key);
      return NextResponse.json({ ok: true, result, message: "تسک اجرا شد" });
    }

    if (action === "toggle") {
      const job = await db.cronJob.findUnique({ where: { key } });
      if (!job) return NextResponse.json({ error: "جاب یافت نشد" }, { status: 404 });
      const updated = await db.cronJob.update({
        where: { key },
        data: { enabled: !job.enabled, nextRunAt: !job.enabled ? new Date(Date.now() + 60_000) : job.nextRunAt },
      });
      return NextResponse.json({ ok: true, job: serializeJob(updated), message: updated.enabled ? "جاب فعال شد" : "جاب غیرفعال شد" });
    }

    if (action === "set-interval") {
      const minutes = Math.max(5, Math.min(43200, Number(body.minutes) || 1440));
      const updated = await db.cronJob.update({
        where: { key },
        data: { intervalMinutes: minutes, nextRunAt: new Date(Date.now() + minutes * 60_000) },
      });
      return NextResponse.json({ ok: true, job: serializeJob(updated), message: "بازه زمانی به‌روزرسانی شد" });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/optimizer", e);
    return NextResponse.json({ error: "خطا در اجرای درخواست" }, { status: 500 });
  }
}
