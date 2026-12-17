"use client";

import { useEffect, useState } from "react";
import { Check, CreditCard, Database, Info, Landmark, Save, Server, ShieldCheck, Store } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch } from "@/store/useAdmin";
import { fa } from "@/lib/persian";
import { GATEWAYS } from "@/lib/gateways";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ModuleHeader, SectionCard } from "@/components/admin/shared";
import { toast } from "sonner";

const DEFAULTS = {
  storeName: "دیجی‌استور",
  supportPhone: "۰۲۱-۹۱۰۰۰۰۰۰",
  supportEmail: "support@digistore.ir",
  address: "تهران، خیابان ولیعصر، پلاک ۱۰",
  freeShippingMin: "500000",
  amazingCountdown: true,
  autoConfirmComments: false,
  maintenanceMode: false,
};

export function SettingsModule() {
  const user = useAuth((s) => s.user);
  const [form, setForm] = useState(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [dbStats, setDbStats] = useState<{ productsCount: number; categoriesCount: number; usersCount: number; commentsCount: number } | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("digistore-settings");
      if (saved) setForm({ ...DEFAULTS, ...JSON.parse(saved) });
    } catch {}
  }, []);

  useEffect(() => {
    if (!user) return;
    adminFetch(user)("/api/admin/stats?days=7")
      .then((d) =>
        setDbStats({
          productsCount: d.kpis.productsCount,
          categoriesCount: d.kpis.categoriesCount,
          usersCount: d.kpis.usersCount,
          commentsCount: d.kpis.commentsCount,
        })
      )
      .catch(() => {});
  }, [user]);

  function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      localStorage.setItem("digistore-settings", JSON.stringify(form));
      toast.success("تنظیمات ذخیره شد");
    } finally {
      setSaving(false);
    }
  }

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  return (
    <div>
      <ModuleHeader title="تنظیمات فروشگاه" description="پیکربندی عمومی فروشگاه و اطلاعات تماس" />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* store info form */}
        <form onSubmit={save} className="lg:col-span-2">
          <SectionCard title="اطلاعات فروشگاه" action={<Store className="w-4 h-4 text-muted-foreground" />}>
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label>نام فروشگاه</Label>
                  <Input value={form.storeName} onChange={(e) => set("storeName", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>تلفن پشتیبانی</Label>
                  <Input value={form.supportPhone} onChange={(e) => set("supportPhone", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>ایمیل پشتیبانی</Label>
                  <Input dir="ltr" value={form.supportEmail} onChange={(e) => set("supportEmail", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>حداقل خرید برای ارسال رایگان (تومان)</Label>
                  <Input dir="ltr" type="number" step={50000} value={form.freeShippingMin}
                    onChange={(e) => set("freeShippingMin", e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>آدرس دفتر مرکزی</Label>
                <Textarea rows={2} value={form.address} onChange={(e) => set("address", e.target.value)} />
              </div>

              <div className="space-y-3 pt-2 border-t border-border">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>
                    <span className="block text-sm font-medium">شمارش معکوس پیشنهاد شگفت‌انگیز</span>
                    <span className="block text-xs text-muted-foreground">نمایش تایمر پایان پیشنهادهای شگفت‌انگیز در صفحه اصلی</span>
                  </span>
                  <Switch checked={form.amazingCountdown} onCheckedChange={(v) => set("amazingCountdown", v)} />
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>
                    <span className="block text-sm font-medium">تأیید خودکار نظرات</span>
                    <span className="block text-xs text-muted-foreground">نظرات بدون بازبینی مدیر فوراً منتشر شوند</span>
                  </span>
                  <Switch checked={form.autoConfirmComments} onCheckedChange={(v) => set("autoConfirmComments", v)} />
                </label>
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span>
                    <span className="block text-sm font-medium">حالت تعمیر و نگهداری</span>
                    <span className="block text-xs text-muted-foreground">فروشگاه برای بازدیدکنندگان موقتاً بسته می‌شود</span>
                  </span>
                  <Switch checked={form.maintenanceMode} onCheckedChange={(v) => set("maintenanceMode", v)} />
                </label>
              </div>

              <div className="pt-3 border-t border-border">
                <Button type="submit" disabled={saving} className="gap-1.5">
                  {saving ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
                  ذخیره تنظیمات
                </Button>
              </div>
            </div>
          </SectionCard>
        </form>

        {/* system info */}
        <div className="space-y-4">
          <SectionCard title="حساب مدیر" action={<ShieldCheck className="w-4 h-4 text-digi" />}>
            <ul className="space-y-2.5 text-sm">
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">نام</span>
                <span className="font-bold">{user?.name}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">شماره موبایل</span>
                <span className="font-medium tabular-nums">{fa(user?.phone || "")}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">نقش</span>
                <span className="font-bold text-digi">مدیر سیستم</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">دسترسی‌ها</span>
                <span className="text-xs">همه ماژول‌ها</span>
              </li>
            </ul>
          </SectionCard>

          {/* payment gateways card */}
          <SectionCard title="درگاه‌های پرداخت" action={<CreditCard className="w-4 h-4 text-digi" />}>
            <ul className="space-y-3">
              {GATEWAYS.map((g) => (
                <li key={g.id} className="flex items-center gap-3 rounded-lg border border-border p-3">
                  <span
                    className="w-9 h-9 rounded-lg grid place-items-center text-white shrink-0"
                    style={{ background: `linear-gradient(135deg, ${g.color}, ${g.colorDark})` }}
                  >
                    <Landmark className="w-4.5 h-4.5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold">{g.name}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{g.bank}</p>
                  </div>
                  <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                    فعال
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-[10px] text-muted-foreground leading-4 mt-3">
              تمامی درگاه‌ها از کارت‌های عضو شتاب پشتیبانی می‌کنند. مدیریت فعال/غیرفعال‌سازی درگاه‌ها در
              نسخه بعدی به‌صورت داینامیک اضافه می‌شود.
            </p>
          </SectionCard>

          <SectionCard title="وضعیت سامانه" action={<Server className="w-4 h-4 text-muted-foreground" />}>
            <ul className="space-y-2.5 text-sm">
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5"><Database className="w-3.5 h-3.5" /> پایگاه داده</span>
                <span className="font-bold text-emerald-600 dark:text-emerald-400">متصل (SQLite)</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">محصولات</span>
                <span className="font-bold tabular-nums">{fa(dbStats?.productsCount ?? 0)}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">دسته‌بندی‌ها</span>
                <span className="font-bold tabular-nums">{fa(dbStats?.categoriesCount ?? 0)}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">کاربران</span>
                <span className="font-bold tabular-nums">{fa(dbStats?.usersCount ?? 0)}</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">نظرات</span>
                <span className="font-bold tabular-nums">{fa(dbStats?.commentsCount ?? 0)}</span>
              </li>
            </ul>
          </SectionCard>

          <SectionCard title="درباره نسخه" action={<Info className="w-4 h-4 text-muted-foreground" />}>
            <ul className="space-y-2.5 text-sm">
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">نسخه پنل</span>
                <span className="font-bold">۲.۰.۰</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">فریم‌ورک</span>
                <span dir="ltr" className="font-medium">Next.js 16</span>
              </li>
              <li className="flex justify-between gap-2">
                <span className="text-muted-foreground">معماری</span>
                <span className="text-xs">ماژولار (۱۰ ماژول)</span>
              </li>
            </ul>
          </SectionCard>
        </div>
      </div>
    </div>
  );
}
