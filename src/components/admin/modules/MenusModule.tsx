"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  ArrowDown, ArrowUp, CheckCircle2, Eye, EyeOff, ImagePlus, LayoutDashboard, Link2, Loader2, Menu as MenuIcon,
  Pencil, Plus, Power, Smartphone, Trash2, X,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { isRemoteImage } from "@/lib/img";
import { KpiCard, ModuleHeader, EmptyState, TableSkeleton } from "@/components/admin/shared";
import { MediaPickerDialog } from "@/components/admin/MediaPicker";
import { toast } from "sonner";
import type { MenuItem } from "@/lib/types";

/* ================================================================
   مدیریت منوهای داینامیک سایت — افزودن/حذف/جابجایی/مخفی‌سازی
   ================================================================ */

const LOCATIONS = [
  { id: "header", label: "نوار هدر", desc: "لینک‌های سریع زیر جستجوی دسکتاپ", icon: LayoutDashboard },
  { id: "footer-corp", label: "فوتر — با دیجی‌استور", desc: "ستون اول فوتر سایت", icon: MenuIcon },
  { id: "footer-help", label: "فوتر — خدمات مشتریان", desc: "ستون دوم فوتر سایت", icon: MenuIcon },
  { id: "footer-guide", label: "فوتر — راهنمای خرید", desc: "ستون سوم فوتر سایت", icon: MenuIcon },
  { id: "mobile", label: "منوی موبایل", desc: "چیپ‌های دسترسی سریع منوی کشویی", icon: Smartphone },
];

/** مقصدهای در دسترس */
const TARGETS = [
  { id: "home", label: "صفحه اصلی" },
  { id: "amazing", label: "پیشنهاد شگفت‌انگیز" },
  { id: "best", label: "پرفروش‌ترین‌ها" },
  { id: "newest", label: "جدیدترین‌ها" },
  { id: "mostviewed", label: "پربازدیدترین‌ها" },
  { id: "sellers", label: "فروشندگان دیجی‌استور" },
  { id: "orders", label: "پیگیری سفارش" },
  { id: "returns", label: "مرجوعی‌ها" },
  { id: "cart", label: "سبد خرید" },
  { id: "wallet", label: "کیف پول" },
  { id: "loyalty", label: "باشگاه مشتریان" },
  { id: "gamification", label: "گیمیفیکیشن" },
  { id: "chat", label: "پیام‌های من" },
  { id: "compare", label: "مقایسه محصولات" },
];

const emptyForm = { id: "", label: "", url: "home", icon: "", image: "", location: "header" };

export function MenusModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refresh = useAdmin((s) => s.refresh);

  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [stats, setStats] = useState<{ total: number; active: number; header: number; footer: number; mobile: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("header");
  const [form, setForm] = useState<typeof emptyForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const d = await adminFetch(user)("/api/admin/menus");
      setMenus(d.menus);
      setStats(d.stats);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  const action = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const d = await adminFetch(user)("/api/admin/menus", {
        method: "POST",
        body: JSON.stringify(body),
      });
      toast.success(d.message || "انجام شد");
      setForm(null);
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      const d = await adminFetch(user)(`/api/admin/menus?id=${id}`, { method: "DELETE" });
      toast.success(d.message);
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const tabMenus = menus.filter((m) => m.location === tab);
  const currentLocation = LOCATIONS.find((l) => l.id === tab)!;

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="مدیریت منوهای سایت"
        description="منوهای هدر، فوتر و موبایل — داینامیک و بدون نیاز به کدنویسی؛ حالا با پشتیبانی تصویر"
        action={(
          <Button onClick={() => setForm({ ...emptyForm, location: tab })} className="digi-gradient text-white hover:opacity-90 gap-1.5 h-9 text-xs">
            <Plus className="w-4 h-4" />
            منوی جدید
          </Button>
        )}
      />

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="کل آیتم‌ها" value={fa(stats?.total ?? 0)} icon={MenuIcon} tone="digi" />
        <KpiCard title="فعال" value={fa(stats?.active ?? 0)} icon={Eye} tone="green" />
        <KpiCard title="لینک هدر" value={fa(stats?.header ?? 0)} icon={LayoutDashboard} tone="violet" />
        <KpiCard title="لینک موبایل" value={fa(stats?.mobile ?? 0)} icon={Smartphone} tone="amber" />
      </div>

      {/* تب موقعیت‌ها */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {LOCATIONS.map((l) => {
          const count = menus.filter((m) => m.location === l.id).length;
          return (
            <button
              key={l.id}
              onClick={() => setTab(l.id)}
              className={cn(
                "rounded-full px-3.5 py-2 text-[11px] font-bold whitespace-nowrap transition-colors border flex items-center gap-1.5",
                tab === l.id ? "digi-gradient text-white border-transparent" : "border-border text-muted-foreground hover:text-foreground"
              )}
            >
              <l.icon className="w-3.5 h-3.5" />
              {l.label} ({fa(count)})
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-muted-foreground -mt-3">{currentLocation.desc}</p>

      {/* لیست آیتم‌های این موقعیت */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-5"><TableSkeleton rows={4} cols={4} /></div>
        ) : tabMenus.length === 0 ? (
          <EmptyState text="در این موقعیت منویی ثبت نشده — از دکمه «منوی جدید» اضافه کنید" />
        ) : (
          <div className="divide-y divide-border/60">
            {tabMenus.map((m, i) => (
              <div key={m.id} className={cn("flex items-center gap-3 p-3.5", !m.active && "opacity-50")}>
                {/* جابجایی */}
                <div className="flex flex-col gap-0.5 shrink-0">
                  <button
                    onClick={() => action({ action: "menu-move", id: m.id, dir: "up" })}
                    disabled={i === 0 || busy}
                    className="p-1 rounded hover:bg-secondary text-muted-foreground hover:text-foreground disabled:opacity-30"
                    aria-label="انتقال به بالا"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => action({ action: "menu-move", id: m.id, dir: "down" })}
                    disabled={i === tabMenus.length - 1 || busy}
                    className="p-1 rounded hover:bg-secondary text-muted-foreground hover:text-foreground disabled:opacity-30"
                    aria-label="انتقال به پایین"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                <span className="w-10 h-10 rounded-lg bg-digi/10 grid place-items-center shrink-0 overflow-hidden">
                  {m.image ? (
                    <Image src={m.image} alt={m.label} width={40} height={40} unoptimized={isRemoteImage(m.image)} className="w-full h-full object-cover" sizes="40px" />
                  ) : (
                    <span className="text-lg">{m.icon || "🔗"}</span>
                  )}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <b className="text-sm">{m.label}</b>
                    <span className="text-[10px] bg-secondary rounded-full px-2 py-0.5 text-muted-foreground font-mono" dir="ltr">
                      {m.url.startsWith("link:") ? m.url.slice(5) : m.url}
                    </span>
                    {!m.active && (
                      <span className="text-[10px] bg-digi/10 text-digi rounded-full px-2 py-0.5 font-bold">مخفی</span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    ترتیب: {fa(m.sortOrder)} — {LOCATIONS.find((l) => l.id === m.location)?.label}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => action({ action: "menu-toggle", id: m.id })}
                    className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-digi"
                    title={m.active ? "مخفی کردن" : "نمایش"}
                  >
                    {m.active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => setForm({ id: m.id, label: m.label, url: m.url, icon: m.icon || "", image: m.image || "", location: m.location })}
                    className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-digi"
                    title="ویرایش"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => { if (confirm(`منوی «${m.label}» حذف شود؟`)) remove(m.id); }}
                    className="p-2 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi"
                    title="حذف"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* راهنما */}
      <p className="text-[11px] text-muted-foreground leading-5 bg-secondary/40 rounded-lg px-3 py-2.5">
        💡 تغییرات بلافاصله در سایت اعمال می‌شود — نوار هدر (دسکتاپ)، ستون‌های فوتر و منوی کشویی موبایل.
        با دکمه‌های ↑↓ ترتیب را جابجا کنید و با آیکون چشم، نمایش را خاموش/روشن کنید.
      </p>

      {/* ===== دیالوگ ایجاد/ویرایش ===== */}
      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-w-md">
          {form && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="text-base flex items-center gap-2">
                  <MenuIcon className="w-4.5 h-4.5 text-digi" />
                  {form.id ? "ویرایش منو" : "منوی جدید"}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label className="text-xs">عنوان نمایشی *</Label>
                  <Input
                    value={form.label}
                    onChange={(e) => setForm({ ...form, label: e.target.value })}
                    className="h-10 text-sm"
                    placeholder="مثلاً تخفیف‌های ویژه"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">مقصد (لینک)</Label>
                  <Select
                    value={form.url.startsWith("link:") ? "custom" : form.url}
                    onValueChange={(v) => setForm({ ...form, url: v === "custom" ? "link:" : v })}
                    dir="rtl"
                  >
                    <SelectTrigger className="h-10 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TARGETS.map((t) => (
                        <SelectItem key={t.id} value={t.id}>{t.label}</SelectItem>
                      ))}
                      <SelectItem value="custom">🔗 لینک خارجی دلخواه</SelectItem>
                    </SelectContent>
                  </Select>
                  {form.url.startsWith("link:") && (
                    <Input
                      dir="ltr"
                      value={form.url === "link:" ? "" : form.url.slice(5)}
                      onChange={(e) => setForm({ ...form, url: `link:${e.target.value}` })}
                      className="h-10 text-xs text-left mt-1.5"
                      placeholder="https://example.com"
                    />
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">تصویر منو (اختیاری — به‌جای ایموجی)</Label>
                  <div className="flex items-center gap-2.5">
                    <div className="w-14 h-14 rounded-xl border border-dashed border-border bg-secondary/40 grid place-items-center overflow-hidden shrink-0">
                      {form.image ? (
                        <Image src={form.image} alt="پیش‌نمایش" width={56} height={56} unoptimized={isRemoteImage(form.image)} className="w-full h-full object-cover" sizes="56px" />
                      ) : (
                        <ImagePlus className="w-5 h-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="flex-1 space-y-1.5">
                      <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1.5 w-full" onClick={() => setMediaOpen(true)}>
                        <ImagePlus className="w-3.5 h-3.5" />
                        انتخاب از کتابخانه رسانه
                      </Button>
                      {form.image && (
                        <Button type="button" variant="ghost" size="sm" className="h-7 text-[11px] gap-1 w-full text-muted-foreground" onClick={() => setForm({ ...form, image: "" })}>
                          <X className="w-3 h-3" /> حذف تصویر
                        </Button>
                      )}
                    </div>
                  </div>
                  <p className="text-[10px] text-muted-foreground leading-4">
                    تصویر مربعی کوچک بهترین نتیجه را دارد — در منوی سایت با سایز بهینه و لود سریع نمایش داده می‌شود.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">آیکون (ایموجی — وقتی تصویر نباشد)</Label>
                  <Input
                    value={form.icon}
                    onChange={(e) => setForm({ ...form, icon: e.target.value.slice(0, 4) })}
                    className="h-10 text-sm"
                    placeholder="🔥"
                    disabled={!!form.image}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">موقعیت نمایش</Label>
                  <Select value={form.location} onValueChange={(v) => setForm({ ...form, location: v })} dir="rtl">
                    <SelectTrigger className="h-10 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LOCATIONS.map((l) => (
                        <SelectItem key={l.id} value={l.id}>{l.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button
                  onClick={() => {
                    if (!form.label.trim()) return toast.error("عنوان را وارد کنید");
                    if (!form.url.trim() || form.url === "link:") return toast.error("مقصد منو را مشخص کنید");
                    action({ action: "menu-save", ...form });
                  }}
                  disabled={busy}
                  className="w-full digi-gradient text-white hover:opacity-90 gap-1.5"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {form.id ? "ذخیره تغییرات" : "افزودن منو"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* انتخاب تصویر از کتابخانه رسانه */}
      <MediaPickerDialog
        open={mediaOpen}
        onOpenChange={setMediaOpen}
        onSelect={(url) => { setForm((f) => (f ? { ...f, image: url } : f)); setMediaOpen(false); }}
      />
    </div>
  );
}
