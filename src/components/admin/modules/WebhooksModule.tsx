"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell, CheckCircle2, Clock, Copy, Eye, EyeOff, Globe, KeyRound, Loader2, Pencil, Plus,
  RefreshCcw, Send, Trash2, Webhook, XCircle, Zap,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { KpiCard, ModuleHeader, EmptyState, TableSkeleton, Th, Td, SectionCard } from "@/components/admin/shared";
import { toast } from "sonner";

/* ================================================================
   مدیریت وب‌هوک‌ها — ارسال خودکار رویدادها به سیستم‌های خارجی
   endpoint CRUD + لاگ تحویل + تلاش مجدد + تست ping + امضای HMAC
   ================================================================ */

interface WebhookEventDef {
  key: string;
  label: string;
  desc: string;
  group: string;
}
interface EndpointItem {
  id: string;
  name: string;
  url: string;
  secretMasked: string;
  events: string[];
  active: boolean;
  createdAt: string;
  lastDelivery: { status: string; at: string } | null;
}
interface DeliveryItem {
  id: string;
  endpointName: string;
  event: string;
  status: string;
  attempts: number;
  responseStatus: number | null;
  durationMs: number | null;
  error: string | null;
  payload: string;
  nextRetryAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
}

const emptyForm = { id: "", name: "", url: "", events: [] as string[], active: true };

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  queued: { label: "در صف", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  delivering: { label: "در حال ارسال", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  success: { label: "موفق", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  failed: { label: "ناموفق", cls: "bg-digi/10 text-digi" },
};

export function WebhooksModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<WebhookEventDef[]>([]);
  const [endpoints, setEndpoints] = useState<EndpointItem[]>([]);
  const [deliveries, setDeliveries] = useState<DeliveryItem[]>([]);
  const [stats, setStats] = useState({ totalDeliveries: 0, successCount: 0, failedCount: 0, pendingCount: 0 });
  const [tab, setTab] = useState<"all" | "success" | "failed" | "pending">("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [showSecret, setShowSecret] = useState<string | null>(null);
  const [detailPayload, setDetailPayload] = useState<DeliveryItem | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const d = await adminFetch(user)(`/api/admin/webhooks?deliveries=${tab}`);
      setEvents(d.events || []);
      setEndpoints(d.endpoints || []);
      setDeliveries(d.deliveries || []);
      setStats(d.stats);
    } catch {
      /* handled */
    } finally {
      setLoading(false);
    }
  }, [user, tab]);

  useEffect(() => { setLoading(true); load(); }, [load, tick]);

  /* تازه‌سازی زنده هر ۵ ثانیه — تحویل‌ها از صف می‌آیند */
  useEffect(() => {
    const t = setInterval(load, 5000);
    return () => clearInterval(t);
  }, [load]);

  const save = async () => {
    if (!form.name.trim() || !form.url.trim()) {
      toast.error("نام و آدرس URL الزامی است");
      return;
    }
    if (!form.events.length) {
      toast.error("حداقل یک رویداد انتخاب کنید");
      return;
    }
    setSaving(true);
    try {
      const d = await adminFetch(user)("/api/admin/webhooks", {
        method: "POST",
        body: JSON.stringify({ action: "endpoint-save", ...form }),
      });
      if (!form.id && d.endpoint?.secret) {
        /* Phase 6.5 — راز خام فقط همین یک‌بار نمایش داده می‌شود */
        await navigator.clipboard?.writeText(d.endpoint.secret).catch(() => {});
        toast.success("وب‌هوک ثبت شد — راز امضا کپی شد (فقط همین یک‌بار قابل مشاهده است!)", { duration: 10000 });
      } else {
        toast.success(form.id ? "وب‌هوک بروزرسانی شد" : "وب‌هوک ثبت شد — راز امضا ساخته شد");
      }
      setDialogOpen(false);
      setForm(emptyForm);
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const action = async (payload: Record<string, unknown>, okMsg: string) => {
    try {
      await adminFetch(user)("/api/admin/webhooks", { method: "POST", body: JSON.stringify(payload) });
      toast.success(okMsg);
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  /* Phase 6.5 — بازتولید راز؛ مقدار خام فقط یک‌بار در پاسخ برمی‌گردد */
  const rotateSecret = async (id: string) => {
    if (!confirm("راز جدید بساز؟ راز قبلی بی‌اعتبار می‌شود و مقدار کامل فقط یک‌بار نمایش داده خواهد شد.")) return;
    try {
      const d = await adminFetch(user)("/api/admin/webhooks", {
        method: "POST",
        body: JSON.stringify({ action: "endpoint-rotate-secret", id }),
      });
      if (d.secret) {
        await navigator.clipboard?.writeText(d.secret).catch(() => {});
        toast.success("راز جدید ساخته و کپی شد — این تنها بار نمایش آن است!", { duration: 8000 });
      } else {
        toast.success("راز جدید ساخته شد");
      }
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${label} کپی شد`),
      () => toast.error("کپی ناموفق بود")
    );
  };

  return (
    <div className="space-y-5">
      <ModuleHeader
        icon={Webhook}
        title="وب‌هوک‌ها"
        desc="ارسال خودکار رویدادهای فروشگاه به سیستم‌های خارجی با امضای HMAC-SHA256 و تلاش مجدد خودکار"
        action={
          <Button onClick={() => { setForm(emptyForm); setDialogOpen(true); }} className="gap-1.5">
            <Plus className="w-4 h-4" /> وب‌هوک جدید
          </Button>
        }
      />

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="کل تحویل‌ها" value={fa(stats.totalDeliveries)} icon={Send} tone="digi" />
        <KpiCard title="موفق" value={fa(stats.successCount)} icon={CheckCircle2} tone="green" />
        <KpiCard title="ناموفق (مرده)" value={fa(stats.failedCount)} icon={XCircle} tone="amber" />
        <KpiCard title="در صف / در حال ارسال" value={fa(stats.pendingCount)} icon={Clock} tone="violet" />
      </div>

      {/* Endpoints */}
      <SectionCard title="Endpointهای ثبت‌شده">
        {loading ? (
          <TableSkeleton rows={Math.max(2, endpoints.length)} cols={5} />
        ) : endpoints.length === 0 ? (
          <EmptyState text="هنوز وب‌هوکی ثبت نشده — دکمه «وب‌هوک جدید» را بزنید" />
        ) : (
          <div className="space-y-3">
            {endpoints.map((ep) => (
              <div key={ep.id} className="rounded-xl border border-border bg-background p-3.5 sm:p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cn("w-9 h-9 rounded-lg grid place-items-center shrink-0", ep.active ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
                    <Globe className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-sm">{ep.name}</span>
                      <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-bold", ep.active ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
                        {ep.active ? "فعال" : "غیرفعال"}
                      </span>
                      {ep.lastDelivery && (
                        <span className={cn("text-[10px] px-1.5 py-0.5 rounded font-bold", STATUS_STYLE[ep.lastDelivery.status]?.cls)}>
                          آخرین: {STATUS_STYLE[ep.lastDelivery.status]?.label || ep.lastDelivery.status}
                        </span>
                      )}
                    </div>
                    <p dir="ltr" className="text-[11px] text-muted-foreground truncate mt-0.5">{ep.url}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="w-8 h-8" title="تست اتصال (ping)" onClick={() => action({ action: "ping", id: ep.id }, "رویداد ping در صف قرار گرفت")}>
                      <Zap className="w-4 h-4 text-amber-500" />
                    </Button>
                    <Button variant="ghost" size="icon" className="w-8 h-8" title={showSecret === ep.id ? "پنهان‌سازی راز" : "نمایش راز"} onClick={() => setShowSecret(showSecret === ep.id ? null : ep.id)}>
                      {showSecret === ep.id ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </Button>
                    <Button variant="ghost" size="icon" className="w-8 h-8" title="ویرایش" onClick={() => { setForm({ id: ep.id, name: ep.name, url: ep.url, events: ep.events, active: ep.active }); setDialogOpen(true); }}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="w-8 h-8 text-digi" title="حذف" onClick={() => { if (confirm(`وب‌هوک «${ep.name}» و همه لاگ تحویل آن حذف شود؟`)) action({ action: "endpoint-delete", id: ep.id }, "وب‌هوک حذف شد"); }}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                    <Switch checked={ep.active} onCheckedChange={() => action({ action: "endpoint-toggle", id: ep.id }, ep.active ? "غیرفعال شد" : "فعال شد")} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ep.events.map((ev) => (
                    <span key={ev} className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-digi/8 text-digi border border-digi/20" dir="ltr">{ev}</span>
                  ))}
                </div>
                {showSecret === ep.id && (
                  <div className="rounded-lg bg-muted/60 p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      {/* Phase 6.5 — راز در DB رمزنگاری‌شده است (AES-256-GCM)؛ مقدار خام قابل بازگردانی نیست */}
                      <code dir="ltr" className="text-[11px] font-mono break-all flex-1" title="راز با AES-256-GCM رمزنگاری شده و قابل بازگردانی نیست">
                        {ep.secretMasked}
                      </code>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1 text-[11px] shrink-0"
                        onClick={() => rotateSecret(ep.id)}
                      >
                        بازتولید راز
                      </Button>
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-relaxed">
                      🔒 راز امضا در دیتابیس رمزنگاری‌شده (AES-256-GCM) ذخیره می‌شود و پس از ساخت/بازتولید دیگر قابل مشاهده نیست.
                      هر درخواست با هدر <code dir="ltr" className="font-mono">X-DigiStore-Signature: t=timestamp,v1=HMAC_SHA256(secret, timestamp.payload)</code> امضا می‌شود.
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* Deliveries log */}
      <SectionCard
        title="لاگ تحویل"
        action={
          <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-0.5">
            {([["all", "همه"], ["success", "موفق"], ["failed", "ناموفق"], ["pending", "در صف"]] as const).map(([k, label]) => (
              <button key={k} onClick={() => setTab(k)} className={cn("px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors", tab === k ? "bg-card shadow text-foreground" : "text-muted-foreground hover:text-foreground")}>
                {label}
              </button>
            ))}
          </div>
        }
      >
        {loading ? (
          <TableSkeleton rows={5} cols={6} />
        ) : deliveries.length === 0 ? (
          <EmptyState text="تحویلی ثبت نشده — با ثبت سفارش یا تست ping رویداد تولید کنید" />
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <Th>رویداد</Th>
                  <Th>مقصد</Th>
                  <Th>وضعیت</Th>
                  <Th>تلاش</Th>
                  <Th>پاسخ</Th>
                  <Th>زمان</Th>
                  <Th>اقدام</Th>
                </tr>
              </thead>
              <tbody>
                {deliveries.map((d) => (
                  <tr key={d.id} className="border-b border-border/60 hover:bg-muted/30">
                    <Td><span className="font-mono text-[11px] text-digi" dir="ltr">{d.event}</span></Td>
                    <Td><span className="font-medium">{d.endpointName}</span></Td>
                    <Td>
                      <span className={cn("px-2 py-0.5 rounded-full text-[10px] font-bold", STATUS_STYLE[d.status]?.cls || "bg-muted")}>
                        {STATUS_STYLE[d.status]?.label || d.status}
                      </span>
                    </Td>
                    <Td><span className="tabular-nums">{fa(d.attempts)}</span></Td>
                    <Td>
                      {d.responseStatus ? (
                        <span className={cn("font-bold tabular-nums", d.responseStatus < 300 ? "text-emerald-600 dark:text-emerald-400" : "text-digi")}>{fa(d.responseStatus)}</span>
                      ) : d.durationMs != null ? (
                        <span className="text-muted-foreground tabular-nums">{fa(Math.round(d.durationMs))}ms</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </Td>
                    <Td><span className="text-muted-foreground text-[11px]">{new Date(d.createdAt).toLocaleString("fa-IR", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span></Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="w-7 h-7" title="مشاهده payload" onClick={() => setDetailPayload(d)}>
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        {(d.status === "failed" || d.status === "queued") && (
                          <Button variant="ghost" size="icon" className="w-7 h-7" title="تلاش مجدد" onClick={() => action({ action: "retry-delivery", id: d.id }, "تحویل دوباره در صف قرار گرفت")}>
                            <RefreshCcw className="w-3.5 h-3.5 text-amber-500" />
                          </Button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Docs */}
      <SectionCard title="راهنمای اتصال (برای توسعه‌دهنده)">
        <div className="space-y-2 text-xs leading-relaxed">
          <p className="text-muted-foreground">
            هر رویداد به‌صورت POST با بدنه JSON ارسال می‌شود و شامل <code dir="ltr" className="font-mono text-digi">{"{ id, event, createdAt, data }"}</code> است.
            صحت درخواست را با امضای HMAC بررسی کنید:
          </p>
          <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto leading-5">{`// Node.js — اعتبارسنجی امضا
const crypto = require('crypto');
function verify(rawBody, header, secret) {
  const parts = Object.fromEntries(
    header.split(',').map(p => p.split('='))
  );
  const mac = crypto.createHmac('sha256', secret)
    .update(parts.t + '.' + rawBody).digest('hex');
  return crypto.timingSafeEqual(
    Buffer.from(mac), Buffer.from(parts.v1)
  );
}`}</pre>
        </div>
      </SectionCard>

      {/* Create/Edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{form.id ? "ویرایش وب‌هوک" : "ثبت وب‌هوک جدید"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>نام نمایشی</Label>
              <Input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="مثلاً: سامانه انبار شرکت" />
            </div>
            <div className="space-y-1.5">
              <Label>آدرس دریافت (URL)</Label>
              <Input dir="ltr" value={form.url} onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))} placeholder="https://example.com/webhooks/digistore" />
              <p className="text-[11px] text-muted-foreground">برای تست، می‌توانید از گیرنده داخلی استفاده کنید: <code dir="ltr" className="font-mono">http://127.0.0.1:3000/api/dev/webhook-receiver</code></p>
            </div>
            <div className="space-y-2">
              <Label>رویدادهای مشترک</Label>
              <div className="space-y-3 max-h-64 overflow-y-auto rounded-lg border border-border p-3">
                {Array.from(new Set(events.map((e) => e.group))).map((group) => (
                  <div key={group}>
                    <p className="text-[11px] font-bold text-muted-foreground mb-1.5">{group}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {events.filter((e) => e.group === group).map((e) => {
                        const on = form.events.includes(e.key);
                        return (
                          <button
                            key={e.key}
                            type="button"
                            title={e.desc}
                            onClick={() => setForm((f) => ({ ...f, events: on ? f.events.filter((x) => x !== e.key) : [...f.events, e.key] }))}
                            className={cn("px-2 py-1 rounded-lg text-[11px] font-bold border transition-colors", on ? "bg-digi/10 border-digi/40 text-digi" : "bg-background border-border text-muted-foreground hover:border-digi/30")}
                          >
                            {on ? "✓ " : ""}{e.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-border p-3">
              <div>
                <p className="text-sm font-bold">فعال</p>
                <p className="text-[11px] text-muted-foreground">رویدادها به endpoint فعال ارسال می‌شوند</p>
              </div>
              <Switch checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} />
            </div>
            <div className="flex gap-2">
              <Button onClick={save} disabled={saving} className="flex-1 gap-1.5">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {form.id ? "ذخیره تغییرات" : "ثبت وب‌هوک"}
              </Button>
              <Button variant="outline" onClick={() => setDialogOpen(false)}>انصراف</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Payload dialog */}
      <Dialog open={!!detailPayload} onOpenChange={() => setDetailPayload(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-digi" />
              <span dir="ltr" className="font-mono text-xs">{detailPayload?.event}</span>
            </DialogTitle>
          </DialogHeader>
          <pre dir="ltr" className="rounded-lg bg-muted/70 p-3 text-[10.5px] font-mono overflow-x-auto max-h-80 overflow-y-auto leading-5">
            {(() => { try { return JSON.stringify(JSON.parse(detailPayload?.payload || "{}"), null, 2); } catch { return detailPayload?.payload; } })()}
          </pre>
          {detailPayload?.error && (
            <p className="text-xs text-digi">خطا: {detailPayload.error}</p>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
