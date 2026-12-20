"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Activity, AlertTriangle, CheckCircle2, Clock, Eye, Layers, ListRestart, Loader2,
  Mail, MessageSquare, Play, Radio, RotateCcw, Trophy, Trash2, Webhook, Zap,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { useRealtime } from "@/store/useRealtime";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { KpiCard, ModuleHeader, EmptyState, TableSkeleton, Th, Td, SectionCard } from "@/components/admin/shared";
import { toast } from "sonner";

/* ================================================================
   صف پردازش (Message Queue) — پایش زنده کارهای پس‌زمینه
   پیامک/ایمیل/وب‌هوک/پوش اعلان از این صف پردازش می‌شوند؛
   با retry نمایی و صف سکوی مرگ (dead-letter)
   ================================================================ */

interface JobItem {
  id: string;
  type: string;
  typeLabel: string;
  status: string;
  priority: number;
  attempts: number;
  maxAttempts: number;
  payload: string;
  error: string | null;
  durationMs: number | null;
  runAt: string;
  createdAt: string;
  doneAt: string | null;
}

const JOB_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  "sms.send": MessageSquare,
  "email.send": Mail,
  "webhook.deliver": Webhook,
  "webhook.ping": Zap,
  "notify.push": Radio,
  "gamify.badges": Trophy,
};

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  queued: { label: "در صف", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  processing: { label: "در حال اجرا", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  done: { label: "انجام شد", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  failed: { label: "ناموفق", cls: "bg-digi/10 text-digi" },
  dead: { label: "مرده (DLQ)", cls: "bg-neutral-500/15 text-neutral-600 dark:text-neutral-300" },
};

const STATUS_TABS = [["all", "همه"], ["queued", "در صف"], ["processing", "در حال اجرا"], ["done", "انجام‌شده"], ["failed", "ناموفق"], ["dead", "مرده"]] as const;

export function QueueModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const [loading, setLoading] = useState(true);
  const [jobs, setJobs] = useState<JobItem[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [statusTab, setStatusTab] = useState<string>("all");
  const [typeTab, setTypeTab] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [detail, setDetail] = useState<JobItem | null>(null);

  const wsConnected = useRealtime((s) => s.connected);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const d = await adminFetch(user)(`/api/admin/queue?status=${statusTab}&type=${typeTab}&page=${page}&perPage=25`);
      setJobs(d.jobs || []);
      setStats(d.stats);
      setPages(d.pages || 1);
    } catch {
      /* handled */
    } finally {
      setLoading(false);
    }
  }, [user, statusTab, typeTab, page]);

  useEffect(() => { setLoading(true); load(); }, [load, tick]);

  /* پایش زنده — هر ۳ ثانیه + رویداد WebSocket تکمیل کار */
  useEffect(() => {
    const t = setInterval(load, 3000);
    const unsub = useRealtime.getState().subscribe("queue:job", () => load());
    return () => { clearInterval(t); unsub(); };
  }, [load]);

  const action = async (payload: Record<string, unknown>, okMsg: string) => {
    try {
      await adminFetch(user)("/api/admin/queue", { method: "POST", body: JSON.stringify(payload) });
      toast.success(okMsg);
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const s = stats?.counts;

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="صف پردازش (Message Queue)"
        description="کارهای پس‌زمینه — پیامک، ایمیل، تحویل وب‌هوک و پوش اعلان — با retry نمایی و سکوی مرگ؛ سازگار با الگوی Redis/BullMQ"
        action={
          <Button variant="outline" onClick={() => action({ action: "wake-worker" }, "کارگر صف بیدار شد")} className="gap-1.5">
            <Play className="w-4 h-4" /> بیدار کردن کارگر
          </Button>
        }
      />

      {/* KPI */}
      {s && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <KpiCard title="در صف" value={fa(s.queued)} icon={Clock} tone="violet" />
          <KpiCard title="در حال اجرا" value={fa(s.processing)} icon={Loader2} tone="amber" />
          <KpiCard title="انجام‌شده" value={fa(s.done)} icon={CheckCircle2} tone="green" hint={stats.last24 ? `${fa(stats.last24)} در ۲۴ ساعت` : undefined} />
          <KpiCard title="ناموفق" value={fa(s.failed)} icon={AlertTriangle} tone="digi" />
          <KpiCard title="مرده (DLQ)" value={fa(s.dead)} icon={Trash2} tone="violet" hint={stats.avgDurationMs ? `میانگین ${fa(stats.avgDurationMs)}ms` : undefined} />
        </div>
      )}

      {/* byType chips */}
      {stats?.byType?.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-muted-foreground font-bold">۷ روز اخیر:</span>
          {stats.byType.map((t: any) => (
            <button
              key={t.type}
              onClick={() => { setTypeTab(typeTab === t.type ? "all" : t.type); setPage(1); }}
              className={cn("flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold border transition-colors", typeTab === t.type ? "bg-digi/10 border-digi/40 text-digi" : "bg-card border-border text-muted-foreground hover:border-digi/30")}
            >
              {(() => { const I = JOB_ICON[t.type] || Activity; return <I className="w-3 h-3" />; })()}
              {JOB_ICON_LABEL(t.type)} · {fa(t.count)}
            </button>
          ))}
          <span className={cn("ms-auto flex items-center gap-1.5 text-[11px] font-bold px-2 py-1 rounded-full", wsConnected ? "bg-green-500/10 text-green-600 dark:text-green-400" : "bg-muted text-muted-foreground")}>
            <span className={cn("w-1.5 h-1.5 rounded-full", wsConnected ? "bg-green-500 animate-pulse" : "bg-muted-foreground")} />
            {wsConnected ? "پایش زنده WebSocket" : "پایش دوره‌ای"}
          </span>
        </div>
      )}

      {/* Jobs table */}
      <SectionCard
        title="کارهای صف"
        action={
          <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-0.5">
            {STATUS_TABS.map(([k, label]) => (
              <button key={k} onClick={() => { setStatusTab(k); setPage(1); }} className={cn("px-2 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap", statusTab === k ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {label}
              </button>
            ))}
          </div>
        }
      >
        {loading ? (
          <TableSkeleton rows={6} cols={6} />
        ) : jobs.length === 0 ? (
          <EmptyState text="کاری در این فیلتر نیست — با ثبت سفارش یا تغییر وضعیت، کار تولید می‌شود" />
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <Th>نوع کار</Th>
                  <Th>وضعیت</Th>
                  <Th>اولویت</Th>
                  <Th>تلاش</Th>
                  <Th>مدت</Th>
                  <Th>زمان ثبت</Th>
                  <Th>اقدام</Th>
                </tr>
              </thead>
              <tbody>
                {jobs.map((j) => {
                  const Icon = JOB_ICON[j.type] || Activity;
                  return (
                    <tr key={j.id} className="border-b border-border/60 hover:bg-muted/30">
                      <Td>
                        <span className="flex items-center gap-1.5">
                          <span className="w-7 h-7 rounded-lg bg-digi/8 text-digi grid place-items-center shrink-0"><Icon className="w-3.5 h-3.5" /></span>
                          <span className="font-medium">{j.typeLabel}</span>
                        </span>
                      </Td>
                      <Td>
                        <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold", STATUS_STYLE[j.status]?.cls || "bg-muted")}>
                          {STATUS_STYLE[j.status]?.label || j.status}
                        </span>
                      </Td>
                      <Td><span className="tabular-nums text-muted-foreground">{fa(j.priority)}</span></Td>
                      <Td>
                        <span className={cn("tabular-nums", j.attempts > 1 ? "text-amber-600 dark:text-amber-400 font-bold" : "")}>{fa(j.attempts)}</span>
                        <span className="text-muted-foreground text-[10px]"> / {fa(j.maxAttempts)}</span>
                      </Td>
                      <Td><span className="tabular-nums text-muted-foreground">{j.durationMs != null ? `${fa(j.durationMs)}ms` : "—"}</span></Td>
                      <Td><span className="text-muted-foreground text-[11px]">{new Date(j.createdAt).toLocaleString("fa-IR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</span></Td>
                      <Td>
                        <div className="flex items-center gap-1">
                          <Button variant="ghost" size="icon" className="w-7 h-7" title="جزئیات payload" onClick={() => setDetail(j)}>
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          {(j.status === "failed" || j.status === "dead") && (
                            <Button variant="ghost" size="icon" className="w-7 h-7" title="تلاش مجدد" onClick={() => action({ action: "retry", id: j.id }, "کار دوباره در صف قرار گرفت")}>
                              <RotateCcw className="w-3.5 h-3.5 text-amber-500" />
                            </Button>
                          )}
                          {j.status === "queued" && (
                            <Button variant="ghost" size="icon" className="w-7 h-7" title="اجرای فوری" onClick={() => action({ action: "run-now", id: j.id }, "کار برای اجرای فوری علامت خورد")}>
                              <Zap className="w-3.5 h-3.5 text-emerald-500" />
                            </Button>
                          )}
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-center gap-2 pt-3">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</Button>
            <span className="text-xs text-muted-foreground tabular-nums">صفحه {fa(page)} از {fa(pages)}</span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>بعدی</Button>
          </div>
        )}

        <div className="flex justify-start pt-3">
          <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => action({ action: "purge-done" }, "کارهای انجام‌شده قدیمی پاک شدند")}>
            <Trash2 className="w-3.5 h-3.5" /> پاکسازی کارهای انجام‌شده قدیمی
          </Button>
        </div>
      </SectionCard>

      {/* payload dialog */}
      <Dialog open={!!detail} onOpenChange={() => setDetail(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm">
              <ListRestart className="w-4 h-4 text-digi" />
              {detail?.typeLabel} — {STATUS_STYLE[detail?.status || ""]?.label}
            </DialogTitle>
          </DialogHeader>
          <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto max-h-72 overflow-y-auto leading-5">
            {(() => { try { return JSON.stringify(JSON.parse(detail?.payload || "{}"), null, 2); } catch { return detail?.payload; } })()}
          </pre>
          {detail?.error && <p className="text-xs text-digi">خطا: {detail.error}</p>}
          {detail && (detail.attempts ?? 0) > 1 && (
            <p className="text-[11px] text-muted-foreground">
              تلاش {fa(detail.attempts ?? 0)} از {fa(detail.maxAttempts ?? 0)} — زمان‌بندی retry با backoff نمایی (۳۰ث → ۲د → ۱۰د → ۳۰د)
            </p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function JOB_ICON_LABEL(type: string) {
  const map: Record<string, string> = {
    "sms.send": "پیامک",
    "email.send": "ایمیل",
    "webhook.deliver": "وب‌هوک",
    "webhook.ping": "تست وب‌هوک",
    "notify.push": "پوش اعلان",
    "gamify.badges": "نشان‌ها",
  };
  return map[type] || type;
}
