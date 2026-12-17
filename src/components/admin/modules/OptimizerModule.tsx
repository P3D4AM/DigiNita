"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Clock, Database, FileClock, Flame, ImageDown, Play, RefreshCcw, Sparkles, Timer, Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ModuleHeader, KpiCard } from "@/components/admin/shared";
import { adminFetch } from "@/store/useAdmin";
import { useAuth } from "@/store/useApp";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { fa } from "@/lib/persian";

/* ================================================================
   پلاگین بهینه‌سازی خودکار (کرون‌جاب‌دار)
   فشرده‌سازی دیتابیس + تصاویر + CSS/JS، پاکسازی فایل‌های موقت
   و گرم کردن کش — با زمان‌بندی خودکار و اجرای فوری
   ================================================================ */

interface Job {
  key: string;
  title: string;
  enabled: boolean;
  intervalMinutes: number;
  lastRunAt: string | null;
  nextRunAt: string | null;
  runsCount: number;
  lastStatus: string | null;
  lastResult: { ok?: boolean; savedBytes?: number; details?: string[]; error?: string; durationMs?: number } | null;
  totalSavedBytes: number;
}

interface Run {
  id: string;
  jobKey: string;
  status: string;
  startedAt: string;
  durationMs: number;
  savedBytes: number;
  result: { details?: string[]; error?: string };
}

const JOB_ICONS: Record<string, { icon: any; accent: string; desc: string }> = {
  "db-optimize": { icon: Database, accent: "bg-emerald-500/10 text-emerald-500", desc: "VACUUM + ANALYZE — فضای خالی حذف و کوئری‌ها سریع می‌شوند" },
  "image-compress": { icon: ImageDown, accent: "bg-sky-500/10 text-sky-500", desc: "فشرده‌سازی JPEG/PNG/WebP با حفظ کیفیت — بدون تغییر آدرس تصاویر" },
  "temp-clean": { icon: FileClock, accent: "bg-amber-500/10 text-amber-500", desc: "حذف کش قدیمی، فایل‌های موقت و چرخش لاگ‌های حجیم" },
  "asset-minify": { icon: Flame, accent: "bg-rose-500/10 text-rose-500", desc: "مینی‌فای CSS/JS استاتیک — حذف کامنت و کد مرده" },
  "cache-warm": { icon: Zap, accent: "bg-violet-500/10 text-violet-500", desc: "پیش‌بارگذاری صفحات پرترافیک — درخواست اولِ کاربر سریع‌تر" },
};

const INTERVALS = [
  { v: "60", label: "هر ساعت" },
  { v: "360", label: "هر ۶ ساعت" },
  { v: "720", label: "هر ۱۲ ساعت" },
  { v: "1440", label: "روزانه" },
  { v: "10080", label: "هفتگی" },
];

function fmtBytes(b: number): string {
  if (!b) return "۰";
  if (b < 1024) return `${fa(b)} بایت`;
  if (b < 1024 * 1024) return `${fa((b / 1024).toFixed(0))} کیلوبایت`;
  return `${fa((b / 1024 / 1024).toFixed(1))} مگابایت`;
}

function CronBadge({ status }: { status: string }) {
  const ok = status === "success";
  return (
    <span className={cn(
      "inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold",
      ok ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" : "bg-digi/10 text-digi border-digi/20"
    )}>
      {ok ? "موفق" : "خطا"}
    </span>
  );
}

export function OptimizerModule() {
  const user = useAuth((s) => s.user);
  const api = useMemo(() => adminFetch(user), [user]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [runs, setRuns] = useState<Run[]>([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await api("/api/admin/optimizer");
      setJobs(d.jobs || []);
      setRuns(d.runs || []);
    } catch { /* ساکت */ } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => load(), 30000);
    return () => clearInterval(t);
  }, [load]);

  const runNow = async (key: string) => {
    setRunning(key);
    try {
      const d = await api("/api/admin/optimizer", { method: "POST", body: JSON.stringify({ action: "run-now", key }) });
      const r = d.result || {};
      if (r.ok) {
        toast({
          title: `${d.message} ✓`,
          description: r.savedBytes ? `${fmtBytes(r.savedBytes)} آزاد شد` : "اجرا موفق",
        });
      } else {
        toast({ title: "اجرای تسک با خطا مواجه شد", description: r.error, variant: "destructive" });
      }
      setExpanded(key);
      await load();
    } catch (e: any) {
      toast({ title: e?.message || "خطا", variant: "destructive" });
    } finally {
      setRunning(null);
    }
  };

  const toggle = async (key: string) => {
    try {
      await api("/api/admin/optimizer", { method: "POST", body: JSON.stringify({ action: "toggle", key }) });
      load();
    } catch (e: any) { toast({ title: e?.message || "خطا", variant: "destructive" }); }
  };

  const changeInterval = async (key: string, minutes: string) => {
    try {
      await api("/api/admin/optimizer", { method: "POST", body: JSON.stringify({ action: "set-interval", key, minutes: Number(minutes) }) });
      load();
    } catch (e: any) { toast({ title: e?.message || "خطا", variant: "destructive" }); }
  };

  const totalSaved = jobs.reduce((a, j) => a + (j.totalSavedBytes || 0), 0);
  const totalRuns = jobs.reduce((a, j) => a + (j.runsCount || 0), 0);
  const activeCount = jobs.filter((j) => j.enabled).length;

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="بهینه‌سازی خودکار"
        description="پلاگین کرون‌جاب‌دار سرعت‌بخش — دیتابیس، تصاویر، فایل‌های موقت، CSS/JS و کش را خودکار بهینه می‌کند"
        action={
          <Button variant="outline" size="sm" className="text-xs h-9" onClick={load}>
            <RefreshCcw className={cn("w-4 h-4 ms-1", loading && "animate-spin")} /> به‌روزرسانی
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard title="فضای آزادشده مجموع" value={fmtBytes(totalSaved)} icon={Sparkles} tone="green" />
        <KpiCard title="دفعات اجرای خودکار" value={fa(totalRuns)} icon={Play} tone="violet" />
        <KpiCard title="جاب‌های فعال" value={`${fa(activeCount)} از ${fa(jobs.length)}`} icon={Timer} tone="digi" />
        <KpiCard title="موتور زمان‌بندی" value="فعال (تیک ۶۰ ثانیه)" icon={Clock} tone="amber" />
      </div>

      {/* کارت‌های تسک */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {jobs.map((job) => {
          const meta = JOB_ICONS[job.key] || { icon: Zap, accent: "bg-secondary", desc: "" };
          const Icon = meta.icon;
          const isRunning = running === job.key;
          const isOpen = expanded === job.key;
          return (
            <div key={job.key} className={cn("rounded-xl border bg-card p-4 transition-all", job.enabled ? "border-border" : "border-border opacity-70")}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className={cn("w-11 h-11 rounded-xl flex items-center justify-center shrink-0", meta.accent)}>
                    <Icon className="w-5.5 h-5.5" />
                  </span>
                  <div>
                    <p className="text-sm font-extrabold text-foreground">{job.title}</p>
                    <p className="text-[11px] text-muted-foreground leading-5 mt-1 max-w-xs">{meta.desc}</p>
                  </div>
                </div>
                <Switch checked={job.enabled} onCheckedChange={() => toggle(job.key)} />
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2 mt-3.5 text-[11px]">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-muted-foreground">بازه:</span>
                  <Select value={String(job.intervalMinutes)} onValueChange={(v) => changeInterval(job.key, v)}>
                    <SelectTrigger className="h-8 w-28 text-[11px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {INTERVALS.map((i) => (
                        <SelectItem key={i.v} value={i.v} className="text-xs">{i.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {job.lastStatus && <CronBadge status={job.lastStatus} />}
                </div>
                <div className="flex items-center gap-2">
                  <Button size="sm" className="h-8 text-[11px]" disabled={isRunning} onClick={() => runNow(job.key)}>
                    {isRunning ? (
                      <><span className="w-3.5 h-3.5 rounded-full border-2 border-white border-t-transparent animate-spin ms-1" /> در حال اجرا…</>
                    ) : (
                      <><Play className="w-3.5 h-3.5 ms-1 fill-white" /> اجرای فوری</>
                    )}
                  </Button>
                  {job.lastResult?.details?.length ? (
                    <button onClick={() => setExpanded(isOpen ? null : job.key)} className="text-digi font-bold hover:underline">
                      {isOpen ? "بستن گزارش" : "گزارش"}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="flex items-center gap-4 mt-3 text-[10px] text-muted-foreground flex-wrap">
                <span>اجراها: {fa(job.runsCount)}</span>
                {job.totalSavedBytes > 0 && <span className="text-emerald-600 font-bold">آزادشده: {fmtBytes(job.totalSavedBytes)}</span>}
                {job.lastRunAt && <span>آخرین اجرا: {new Date(job.lastRunAt).toLocaleString("fa-IR")}</span>}
                {job.nextRunAt && job.enabled && <span>اجرای بعدی: {new Date(job.nextRunAt).toLocaleString("fa-IR")}</span>}
              </div>

              {isOpen && job.lastResult && (
                <div className="mt-3 rounded-lg bg-secondary/50 p-3 text-[11px] leading-6 space-y-1">
                  {job.lastResult.error ? (
                    <p className="text-digi font-bold">خطا: {job.lastResult.error}</p>
                  ) : (
                    job.lastResult.details?.map((d, i) => (
                      <p key={i} className="text-foreground/80 flex items-start gap-1.5">
                        <span className="text-emerald-500 shrink-0 mt-0.5">✓</span> {d}
                      </p>
                    ))
                  )}
                  {job.lastResult.durationMs != null && (
                    <p className="text-muted-foreground">مدت اجرا: {fa(job.lastResult.durationMs)} میلی‌ثانیه</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* تاریخچه */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex items-center justify-between">
          <p className="text-sm font-extrabold flex items-center gap-2">
            <FileClock className="w-4.5 h-4.5 text-digi" /> تاریخچه اجرای خودکار
          </p>
          <span className="text-[10px] text-muted-foreground">آخرین {fa(runs.length)} اجرا</span>
        </div>
        <div className="max-h-72 overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-secondary/50 sticky top-0">
              <tr className="text-muted-foreground">
                <th className="text-right font-bold py-2.5 px-4">زمان</th>
                <th className="text-right font-bold py-2.5 px-4">تسک</th>
                <th className="text-right font-bold py-2.5 px-4">وضعیت</th>
                <th className="text-right font-bold py-2.5 px-4">مدت</th>
                <th className="text-right font-bold py-2.5 px-4">آزادشده</th>
              </tr>
            </thead>
            <tbody>
              {runs.length === 0 && (
                <tr><td colSpan={5} className="text-center py-8 text-muted-foreground">هنوز اجرایی ثبت نشده — دکمه «اجرای فوری» را امتحان کنید</td></tr>
              )}
              {runs.map((r) => (
                <tr key={r.id} className="border-t border-border/60 hover:bg-secondary/30">
                  <td className="py-2.5 px-4 text-muted-foreground tnum">{new Date(r.startedAt).toLocaleString("fa-IR")}</td>
                  <td className="py-2.5 px-4 font-bold">{jobs.find((j) => j.key === r.jobKey)?.title || r.jobKey}</td>
                  <td className="py-2.5 px-4"><CronBadge status={r.status} /></td>
                  <td className="py-2.5 px-4 tnum text-muted-foreground">{fa(r.durationMs)}ms</td>
                  <td className="py-2.5 px-4 tnum text-emerald-600 font-bold">{r.savedBytes ? fmtBytes(r.savedBytes) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
