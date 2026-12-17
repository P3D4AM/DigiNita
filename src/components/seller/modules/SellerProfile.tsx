"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, Store } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { sellerFetch, useSellerPanel } from "@/store/useSellerPanel";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ModuleHeader } from "@/components/admin/shared";
import { toast } from "sonner";
import type { SellerOverview } from "../SellerPanelApp";

/* ================================================================
   پروفایل فروشگاه — ویرایش اطلاعات تماس، توضیحات و حساب تسویه
   ================================================================ */

const LOGOS = ["🏬", "📱", "💻", "🎧", "⌚", "🎮", "🏠", "👕", "💄", "🛠️", "📚", "🚗"];

export function SellerProfile() {
  const user = useAuth((s) => s.user);
  const tick = useSellerPanel((s) => s.tick);
  const [data, setData] = useState<SellerOverview | null>(null);
  const [form, setForm] = useState({ description: "", phone: "", email: "", city: "", bankAccount: "", logo: "🏬" });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const d = await sellerFetch(user)("/api/seller-panel");
      setData(d);
      setForm({
        description: d.seller.description || "",
        phone: d.seller.phone || "",
        email: d.seller.email || "",
        city: d.seller.city || "",
        bankAccount: d.seller.bankAccount || "",
        logo: d.seller.logo || "🏬",
      });
    } catch {
      /* handled */
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  if (!data) {
    return <div className="p-10 text-center text-sm text-muted-foreground">در حال بارگذاری پروفایل…</div>;
  }

  const save = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const d = await sellerFetch(user)("/api/seller-panel", {
        method: "POST",
        body: JSON.stringify({ action: "profile-save", ...form }),
      });
      toast.success(d.message);
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <ModuleHeader
        title="پروفایل فروشگاه"
        description="اطلاعاتی که خریداران در صفحه فروشگاه شما می‌بینند"
      />

      {/* اطلاعات ثابت */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-sm font-bold mb-3 flex items-center gap-1.5">
          <Store className="w-4 h-4 text-digi" />
          اطلاعات پایه (غیرقابل تغییر)
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div><p className="text-muted-foreground">نام فروشگاه</p><p className="font-bold mt-1">{data.seller.name}</p></div>
          <div><p className="text-muted-foreground">نوع</p><p className="font-bold mt-1">{data.seller.isMarketplace ? "فروشنده دیگر" : "رسمی"}</p></div>
          <div><p className="text-muted-foreground">کمیسیون</p><p className="font-bold mt-1">{fa(data.seller.commission)}٪</p></div>
          <div><p className="text-muted-foreground">رضایت</p><p className="font-bold mt-1">{fa(Math.round(data.seller.rating))}٪</p></div>
        </div>
      </div>

      {/* فرم ویرایش */}
      <div className="rounded-xl border border-border bg-card p-4 sm:p-5 space-y-3.5">
        <div className="space-y-1.5">
          <Label className="text-xs">آواتار فروشگاه</Label>
          <div className="flex items-center gap-1.5 flex-wrap">
            {LOGOS.map((l) => (
              <button
                key={l}
                onClick={() => setForm({ ...form, logo: l })}
                className={`w-9 h-9 rounded-lg text-lg grid place-items-center border transition-colors ${
                  form.logo === l ? "border-digi bg-digi/10" : "border-border hover:border-digi/40"
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs">توضیحات فروشگاه</Label>
          <Textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3}
            className="text-xs"
            placeholder="معرفی فروشگاه برای خریداران…"
          />
        </div>

        <div className="grid sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">تلفن فروشگاه</Label>
            <Input dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-10 text-sm text-left" placeholder="021-12345678" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">ایمیل فروشگاه</Label>
            <Input dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-10 text-sm text-left" placeholder="shop@example.com" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">شهر</Label>
            <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="h-10 text-sm" placeholder="تهران" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">شماره شبا (حساب تسویه)</Label>
            <Input dir="ltr" value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value })} className="h-10 text-sm text-left font-mono" placeholder="IR012345678901234567890123" />
          </div>
        </div>

        <Button onClick={save} disabled={saving} className="digi-gradient text-white hover:opacity-90 gap-1.5">
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          ذخیره تغییرات
        </Button>
      </div>
    </div>
  );
}
