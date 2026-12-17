"use client";

import { useEffect, useState } from "react";
import { BarChart3, MessageCircle, Package, ShoppingBag, Wallet } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { sellerFetch, useSellerPanel } from "@/store/useSellerPanel";
import { formatDate, formatPrice, fa } from "@/lib/persian";
import type { SellerOverview } from "../SellerPanelApp";
import { EmptyState, Money } from "@/components/admin/shared";

/* ================================================================
   داشبورد پنل فروشنده — KPI + نمودار فروش + تسویه اخیر
   ================================================================ */

export function SellerDashboard() {
  const user = useAuth((s) => s.user);
  const tick = useSellerPanel((s) => s.tick);
  const setSection = useSellerPanel((s) => s.setSection);
  const [data, setData] = useState<SellerOverview | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!user) return;
      try {
        const d = await sellerFetch(user)("/api/seller-panel");
        if (!cancelled) setData(d);
      } catch {
        /* handled */
      }
    })();
    return () => { cancelled = true; };
  }, [user, tick]);

  if (!data) {
    return <div className="p-10 text-center text-sm text-muted-foreground">در حال بارگذاری داشبورد…</div>;
  }

  const { seller, stats, owner } = data;
  const maxDay = Math.max(1, ...stats.salesByDay.map((d) => d.gross));

  const kpis = [
    { title: "کالاهای من", value: formatPrice(stats.productCount), icon: Package, tone: "digi" as const, sub: "کالای فعال فروشگاه" },
    { title: "فروش ۳۰ روز اخیر", value: formatPrice(stats.sales30), icon: BarChart3, tone: "violet" as const, sub: "تومان" },
    { title: "سفارش‌های این دوره", value: formatPrice(stats.ordersCount), icon: ShoppingBag, tone: "amber" as const, sub: "سفارش حاوی کالای شما" },
    { title: "در انتظار تسویه", value: formatPrice(stats.pendingSettlement), icon: Wallet, tone: "green" as const, sub: "تومان قابل پرداخت" },
  ];

  return (
    <div className="space-y-5">
      {/* هیرو فروشگاه */}
      <div
        className="rounded-2xl border p-5 sm:p-6 text-white relative overflow-hidden"
        style={{ background: `linear-gradient(135deg, ${seller.color}, ${seller.color}cc)` }}
      >
        <div className="flex items-center gap-4 flex-wrap relative z-10">
          <span className="w-14 h-14 rounded-2xl bg-white/15 backdrop-blur grid place-items-center text-3xl shrink-0">
            {seller.logo}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="font-extrabold text-lg">{seller.name}</h2>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${seller.active ? "bg-emerald-400/25 text-emerald-50" : "bg-amber-400/25 text-amber-50"}`}>
                {seller.active ? "● فعال" : "● غیرفعال"}
              </span>
            </div>
            <p className="text-xs text-white/80 mt-1 leading-5 line-clamp-2">{seller.description || "فروشنده دیجی‌استور"}</p>
            <div className="flex items-center gap-3 mt-2 text-[11px] text-white/85 flex-wrap">
              <span>رضایت {fa(Math.round(seller.rating))}٪</span>
              <span>ارسال به‌موقع {fa(seller.shipOnTime)}٪</span>
              <span>پاسخ‌گویی {fa(seller.responseHours)} ساعت</span>
              <span>کمیسیون {fa(seller.commission)}٪</span>
            </div>
          </div>
          <div className="text-center bg-white/10 rounded-xl px-4 py-3 backdrop-blur">
            <p className="text-[10px] text-white/75">عضویت از</p>
            <p className="font-bold text-sm mt-0.5">{formatDate(seller.createdAt)}</p>
          </div>
        </div>
      </div>

      {/* KPIها */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {kpis.map((k) => (
          <div key={k.title} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center justify-between mb-2">
              <span className={
                k.tone === "digi" ? "w-9 h-9 rounded-lg bg-digi/10 text-digi grid place-items-center"
                : k.tone === "violet" ? "w-9 h-9 rounded-lg bg-violet-500/10 text-violet-600 dark:text-violet-400 grid place-items-center"
                : k.tone === "amber" ? "w-9 h-9 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-items-center"
                : "w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center"
              }>
                <k.icon className="w-4.5 h-4.5" />
              </span>
            </div>
            <p className="text-lg font-extrabold tabular-nums">{k.value}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{k.title}</p>
            {k.sub && <p className="text-[10px] text-muted-foreground/70">{k.sub}</p>}
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        {/* نمودار فروش روزانه */}
        <div className="lg:col-span-2 rounded-xl border border-border bg-card p-4">
          <h3 className="text-sm font-bold mb-4 flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-digi" />
            فروش روزانه شما (۱۴ روز اخیر)
          </h3>
          {stats.salesByDay.length === 0 ? (
            <EmptyState text="در این دوره فروشی ثبت نشده است" />
          ) : (
            <div className="flex items-end gap-1.5 h-40" dir="ltr">
              {stats.salesByDay.map((d) => (
                <div key={d.date} className="flex-1 flex flex-col items-center gap-1 group relative">
                  <div
                    className="w-full rounded-t-md digi-gradient opacity-80 group-hover:opacity-100 transition-opacity"
                    style={{ height: `${Math.max(6, (d.gross / maxDay) * 130)}px` }}
                  />
                  <span className="text-[8px] text-muted-foreground tabular-nums">
                    {new Date(d.date).getDate()}
                  </span>
                  <span className="absolute -top-8 hidden group-hover:block bg-popover border border-border rounded-lg px-2 py-1 text-[10px] whitespace-nowrap z-10 shadow-lg">
                    {formatPrice(d.gross)} ت
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* خلاصه مالی */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <h3 className="text-sm font-bold flex items-center gap-1.5">
            <Wallet className="w-4 h-4 text-digi" />
            خلاصه مالی
          </h3>
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">در انتظار تسویه</span>
              <Money value={stats.pendingSettlement} className="text-amber-600 dark:text-amber-400 font-bold" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">پرداخت‌شده</span>
              <Money value={stats.paidTotal} className="text-emerald-600 dark:text-emerald-400 font-bold" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">مجموع کمیسیون</span>
              <Money value={stats.commissionTotal} className="text-digi font-bold" />
            </div>
            <div className="border-t border-border pt-2.5 flex items-center justify-between">
              <span className="font-bold">شماره شبا</span>
              <span dir="ltr" className="text-[10px] text-muted-foreground">
                {seller.bankAccount ? `${seller.bankAccount.slice(0, 10)}…` : "ثبت نشده"}
              </span>
            </div>
          </div>
          <button
            onClick={() => setSection("settlements")}
            className="w-full text-xs font-bold text-digi border border-digi/30 rounded-lg py-2 hover:bg-digi/5 transition-colors"
          >
            مشاهده صورت‌حساب‌ها
          </button>
        </div>
      </div>

      {/* پیام‌های خوانده‌نشده */}
      {stats.unreadChats > 0 && (
        <button
          onClick={() => setSection("chat")}
          className="w-full flex items-center gap-3 rounded-xl border border-digi/25 bg-digi/5 hover:bg-digi/10 p-4 transition-colors text-right"
        >
          <span className="w-10 h-10 rounded-xl digi-gradient grid place-items-center text-white shrink-0">
            <MessageCircle className="w-5 h-5" />
          </span>
          <span className="flex-1">
            <b className="block text-sm">{fa(stats.unreadChats)} پیام خوانده‌نشده از خریداران</b>
            <span className="text-xs text-muted-foreground">برای پاسخ‌گویی، صندوق چت را باز کنید</span>
          </span>
          <span className="text-digi text-xs font-bold">مشاهده ←</span>
        </button>
      )}
    </div>
  );
}
