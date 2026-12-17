"use client";

import { useEffect, useState } from "react";
import {
  BadgeCheck, Clock, Loader2, Package, Star, Store, TrendingUp, Truck, UserPlus,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { authFetch } from "@/lib/apiClient";
import { formatPrice, fa } from "@/lib/persian";
import type { Product, SellerInfo } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { ProductCard } from "./ProductCard";

/* ================================================================
   فروشندگان — لیست فروشندگان + درخواست فروشندگی + صفحه فروشنده
   ================================================================ */

export function SellersView() {
  const [sellers, setSellers] = useState<SellerInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [applyOpen, setApplyOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/sellers")
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setSellers(d.sellers || []); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div>
      {/* هدر */}
      <div className="digi-gradient rounded-2xl p-6 sm:p-8 text-white relative overflow-hidden mb-6">
        <div className="absolute -left-10 -top-10 w-40 h-40 rounded-full bg-white/10" />
        <div className="absolute left-20 bottom-0 w-24 h-24 rounded-full bg-white/10" />
        <div className="relative flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold flex items-center gap-2">
              <Store className="w-6 h-6" />
              دیجی‌استور
            </h1>
            <p className="text-xs sm:text-sm text-white/85 mt-2 leading-6 max-w-lg">
              بازار آنلاین با صدها فروشنده معتبر — خرید مستقیم از فروشندگان منتخب با ضمانت
              دیجی‌استور، ارسال سریع و امکان مرجوعی ۷ روزه.
            </p>
            <div className="flex items-center gap-4 mt-4 text-xs">
              <span className="flex items-center gap-1.5">
                <Store className="w-4 h-4" />
                {loading ? "…" : `${formatPrice(sellers.length)} فروشنده فعال`}
              </span>
              <span className="flex items-center gap-1.5">
                <Package className="w-4 h-4" />
                {formatPrice(sellers.reduce((s, x) => s + (x.productCount || 0), 0))} کالا
              </span>
            </div>
          </div>
          <Button
            onClick={() => setApplyOpen(true)}
            variant="secondary"
            className="bg-white text-digi hover:bg-white/90 gap-1.5 h-10 font-bold"
          >
            <UserPlus className="w-4 h-4" />
            فروشنده شوید
          </Button>
        </div>
      </div>

      {/* لیست فروشندگان */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {[...Array(6)].map((_, i) => <Skeleton key={i} className="h-40 rounded-xl" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {sellers.map((s) => (
            <SellerCard key={s.id} seller={s} />
          ))}
        </div>
      )}

      <SellerApplyDialog open={applyOpen} onOpenChange={setApplyOpen} />
    </div>
  );
}

/* ---------- کارت فروشنده ---------- */
function SellerCard({ seller }: { seller: SellerInfo }) {
  const navigate = useApp((s) => s.navigate);
  return (
    <button
      onClick={() => navigate({ type: "seller", slug: seller.slug })}
      className="bg-card rounded-xl border border-border/60 p-4 text-right hover:border-digi/40 hover:shadow-md transition-all group"
    >
      <div className="flex items-center gap-3 mb-3">
        <span
          className="w-12 h-12 rounded-xl grid place-items-center text-2xl shrink-0 group-hover:scale-105 transition-transform"
          style={{ backgroundColor: `${seller.color}18` }}
        >
          {seller.logo}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-extrabold flex items-center gap-1.5">
            <span className="truncate">{seller.name}</span>
            {!seller.isMarketplace && <BadgeCheck className="w-4 h-4 text-digi shrink-0" />}
          </h3>
          <p className="text-[10px] text-muted-foreground mt-0.5 line-clamp-1">
            {seller.isMarketplace ? "فروشنده دیگر" : "فروشگاه رسمی دیجی‌استور"}
          </p>
        </div>
      </div>
      <p className="text-[11px] text-muted-foreground leading-5 line-clamp-2 mb-3 min-h-10">
        {seller.description || "بدون توضیحات"}
      </p>
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg bg-secondary/50 py-1.5">
          <span className="block text-[11px] font-extrabold text-success tnum">{fa(Math.round(seller.rating))}٪</span>
          <span className="block text-[9px] text-muted-foreground mt-0.5">رضایت</span>
        </div>
        <div className="rounded-lg bg-secondary/50 py-1.5">
          <span className="block text-[11px] font-extrabold text-blue-500 tnum">{fa(Math.round(seller.shipOnTime))}٪</span>
          <span className="block text-[9px] text-muted-foreground mt-0.5">ارسال به‌موقع</span>
        </div>
        <div className="rounded-lg bg-secondary/50 py-1.5">
          <span className="block text-[11px] font-extrabold text-foreground tnum">{formatPrice(seller.productCount || 0)}</span>
          <span className="block text-[9px] text-muted-foreground mt-0.5">کالا</span>
        </div>
      </div>
    </button>
  );
}

/* ---------- دیالوگ درخواست فروشندگی ---------- */
function SellerApplyDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const [storeName, setStoreName] = useState("");
  const [phone, setPhone] = useState(user?.phone || "");
  const [email, setEmail] = useState(user?.email || "");
  const [categories, setCategories] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!user) {
      onOpenChange(false);
      setAuthOpen(true);
      return;
    }
    if (!storeName.trim()) return toast.error("نام فروشگاه را وارد کنید");
    if (!/^09\d{9}$/.test(phone)) return toast.error("شماره موبایل معتبر وارد کنید");

    setSubmitting(true);
    try {
      const res = await authFetch("/api/sellers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ storeName, phone, email, categories, description }),
      });
      const d = await res.json();
      if (res.ok) {
        toast.success("درخواست شما ثبت شد! نتیجه بررسی از طریق اعلان‌ها و پیامک اعلام می‌شود.");
        onOpenChange(false);
        setStoreName(""); setCategories(""); setDescription("");
      } else {
        toast.error(d.error || "خطا در ثبت درخواست");
      }
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle className="flex items-center gap-2">
            <Store className="w-5 h-5 text-digi" />
            درخواست فروشندگی در دیجی‌استور
          </DialogTitle>
          <DialogDescription className="text-right">
            اطلاعات زیر را کامل کنید؛ کارشناسان ما تا ۴۸ ساعت آینده بررسی می‌کنند.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label className="text-xs">نام فروشگاه *</Label>
            <Input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="مثلاً گجت‌لند" className="h-10 text-sm" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">موبایل *</Label>
              <Input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="09121234567" className="h-10 text-sm text-left" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">ایمیل</Label>
              <Input dir="ltr" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="info@store.ir" className="h-10 text-sm text-left" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">حوزه فعالیت / دسته‌بندی‌ها</Label>
            <Input value={categories} onChange={(e) => setCategories(e.target.value)} placeholder="مثلاً موبایل، لوازم جانبی، ساعت هوشمند" className="h-10 text-sm" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">معرفی کوتاه کسب‌وکار</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value.slice(0, 800))} placeholder="سابقه فعالیت، نوع کالاها، ظرفیت ارسال روزانه…" rows={3} className="text-sm" />
          </div>

          <div className="rounded-lg bg-digi-light dark:bg-digi/10 border border-digi/15 px-3 py-2.5 text-[11px] leading-5 text-digi-dark dark:text-digi">
            <b>مزایای فروشندگی:</b> دسترسی به میلیون‌ها خریدار، تسویه هفتگی، پنل مدیریت کالا،
            پشتیبانی اختصاصی و کمیسون رقابتی از ۵ درصد.
          </div>

          <Button onClick={submit} disabled={submitting} className="w-full digi-gradient text-white hover:opacity-90 gap-1.5">
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
            ثبت درخواست فروشندگی
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ================================================================ */
/* صفحه فروشنده                                                     */
/* ================================================================ */
export function SellerView({ slug }: { slug: string }) {
  const navigate = useApp((s) => s.navigate);
  const [seller, setSeller] = useState<(SellerInfo & { totalSold?: number }) | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [loadedSlug, setLoadedSlug] = useState<string | null>(null);
  const [failedSlug, setFailedSlug] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sellers?slug=${encodeURIComponent(slug)}`)
      .then(async (r) => {
        if (!r.ok) throw new Error("404");
        return r.json();
      })
      .then(async (d) => {
        if (cancelled) return;
        setSeller(d.seller);
        const p = await fetch(`/api/products?sellerId=${d.seller.id}&perPage=48`).then((r) => r.json());
        if (!cancelled) {
          setProducts(p.products || []);
          setLoadedSlug(slug);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFailedSlug(slug);
          setLoadedSlug(slug);
        }
      });
    return () => { cancelled = true; };
  }, [slug]);

  const loading = loadedSlug !== slug;
  const notFound = !loading && failedSlug === slug && !seller;

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-44 rounded-2xl" />
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => <Skeleton key={i} className="aspect-[3/4] rounded-xl" />)}
        </div>
      </div>
    );
  }

  if (notFound || !seller) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <Store className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-2">این فروشگاه یافت نشد</h3>
        <Button onClick={() => navigate({ type: "sellers" })} className="digi-gradient text-white hover:opacity-90">
          مشاهده همه فروشندگان
        </Button>
      </div>
    );
  }

  return (
    <div>
      {/* بنر فروشنده */}
      <div
        className="rounded-2xl p-6 sm:p-8 text-white relative overflow-hidden mb-5"
        style={{ background: `linear-gradient(250deg, ${seller.color}, ${seller.color}cc 55%, #1f2937)` }}
      >
        <div className="absolute -left-8 -bottom-8 w-40 h-40 rounded-full bg-white/10" />
        <div className="relative">
          <button
            onClick={() => navigate({ type: "sellers" })}
            className="text-[11px] text-white/80 hover:text-white mb-4 flex items-center gap-1 transition-colors"
          >
            ← همه فروشندگان
          </button>
          <div className="flex items-start gap-4">
            <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/15 backdrop-blur grid place-items-center text-4xl shrink-0">
              {seller.logo}
            </span>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2 flex-wrap">
                {seller.name}
                {!seller.isMarketplace && (
                  <span className="text-[10px] bg-white/20 rounded-full px-2 py-0.5 flex items-center gap-1">
                    <BadgeCheck className="w-3 h-3" /> فروشگاه رسمی
                  </span>
                )}
              </h1>
              <p className="text-xs sm:text-sm text-white/85 mt-1.5 leading-6 max-w-2xl">
                {seller.description || "فروشنده معتبر دیجی‌استور"}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-5 max-w-lg">
            {[
              { icon: Star, label: "رضایت مشتری", value: `${fa(Math.round(seller.rating))}٪`, cls: "text-amber-300" },
              { icon: Truck, label: "ارسال به‌موقع", value: `${fa(Math.round(seller.shipOnTime))}٪`, cls: "text-blue-300" },
              { icon: Package, label: "تعداد کالا", value: formatPrice(seller.productCount || 0), cls: "text-white" },
              { icon: Clock, label: "زمان پاسخ", value: `${fa(seller.responseHours)} ساعت`, cls: "text-emerald-300" },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-white/10 backdrop-blur px-3 py-2.5">
                <s.icon className={cn("w-4 h-4 mb-1", s.cls)} />
                <span className="block text-sm font-extrabold tnum">{s.value}</span>
                <span className="block text-[10px] text-white/75">{s.label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* کالاهای فروشنده */}
      <div className="flex items-center gap-2 mb-4">
        <TrendingUp className="w-4.5 h-4.5 text-digi" />
        <h2 className="font-bold text-sm">کالاهای {seller.name}</h2>
        <span className="text-xs text-muted-foreground">({formatPrice(products.length)} کالا)</span>
      </div>
      {products.length ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {products.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      ) : (
        <div className="bg-card rounded-xl py-16 text-center">
          <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm font-bold text-foreground mb-1">این فروشنده فعلاً کالایی ثبت نکرده است</p>
          <p className="text-xs text-muted-foreground">به‌زودی کالاهای جدید اضافه می‌شود</p>
        </div>
      )}
    </div>
  );
}
