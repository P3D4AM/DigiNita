"use client";

import { useEffect, useState } from "react";
import {
  Award, CheckCircle2, ChevronLeft, Copy, Crown, Gift, Loader2, Minus, PartyPopper, Sparkles, Star, TrendingUp, Trophy, Users, Zap,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { authFetch } from "@/lib/apiClient";
import { formatPrice, formatDate, fa } from "@/lib/persian";
import type { LoyaltyData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ================================================================
   باشگاه مشتریان دیجی‌استور — نسخه پیشرفته جهانی
   ۶ سطح VIP + کاتالوگ کسب امتیاز + معرفی دوستان + مزایای ویژه
   ================================================================ */

const TIER_ICONS: Record<string, string> = {
  member: "👤", bronze: "🥉", silver: "🥈", gold: "🥇", platinum: "💠", diamond: "💎",
};

export function LoyaltyView() {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const navigate = useApp((s) => s.navigate);
  const [data, setData] = useState<LoyaltyData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    authFetch("/api/loyalty")
      .then((r) => r.json())
      .then((d) => { if (!cancelled && d.points !== undefined) setData(d); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user]);

  if (!user) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <Award className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-2">برای مشاهده باشگاه مشتریان وارد حساب شوید</h3>
        <p className="text-sm text-muted-foreground mb-5">با ثبت‌نام، ۱۰۰ امتیاز هدیه + ۱ شانس گردونه بگیرید!</p>
        <Button onClick={() => setAuthOpen(true)} className="digi-gradient text-white hover:opacity-90">
          ورود | ثبت‌نام
        </Button>
      </div>
    );
  }

  if (loading || !data) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-72 rounded-xl" />
      </div>
    );
  }

  const { points, pointsValue, tier, nextTier, tiers, rules, transactions, earnCatalog, level, referral } = data;
  const progressPct = nextTier
    ? Math.min(100, Math.round(((points - tier.min) / (nextTier.min - tier.min)) * 100))
    : 100;

  function copyCode() {
    if (!referral?.code) return;
    navigator.clipboard?.writeText(referral.code).then(
      () => toast.success("کد معرف کپی شد! برای دوستان بفرستید 🤝"),
      () => toast.error("کپی ناموفق بود")
    );
  }

  return (
    <div className="max-w-5xl mx-auto">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Crown className="w-5 h-5 text-digi" />
            باشگاه مشتریان دیجی‌استور
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            هر فعالیت = امتیاز؛ امتیاز = تخفیف؛ سطح بالاتر = مزایای بیشتر
          </p>
        </div>
        <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => navigate({ type: "gamification" })}>
          <Trophy className="w-3.5 h-3.5 text-amber-500" />
          مرکز گیمیفیکیشن
          <ChevronLeft className="w-3.5 h-3.5" />
        </Button>
      </div>

      {/* ===== VIP hero ===== */}
      <div className="rounded-3xl border border-border bg-card overflow-hidden mb-5 relative">
        <div
          className="absolute inset-x-0 top-0 h-1.5"
          style={{ background: `linear-gradient(90deg, transparent, ${tier.color}, transparent)` }}
        />
        <div className="relative p-6 sm:p-8" style={{ background: `linear-gradient(135deg, ${tier.color}14, transparent 55%)` }}>
          <div className="flex flex-wrap items-start justify-between gap-5">
            {/* tier identity */}
            <div className="flex items-center gap-4">
              <div
                className="w-20 h-20 rounded-3xl grid place-items-center text-4xl shadow-lg shrink-0 relative"
                style={{ background: `linear-gradient(135deg, ${tier.color}, ${tier.color}aa)` }}
              >
                {TIER_ICONS[tier.id] || "👑"}
                <span className="absolute -bottom-2 -left-2 w-7 h-7 rounded-full bg-card border border-border grid place-items-center">
                  <Star className="w-3.5 h-3.5" style={{ color: tier.color }} />
                </span>
              </div>
              <div>
                <p className="text-[11px] text-muted-foreground mb-0.5">عضویت شما در باشگاه</p>
                <p className="text-2xl font-extrabold leading-7" style={{ color: tier.color }}>
                  سطح {tier.name}
                </p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  ضریب کسب امتیاز: <b className="text-foreground">×{fa(tier.multiplier)}</b> در هر خرید
                </p>
                <div className="flex items-center gap-1.5 mt-2.5">
                  {level && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-violet-600 dark:text-violet-400 bg-violet-500/10 rounded-full px-2 py-1">
                      <Zap className="w-3 h-3" /> سطح {fa(level.level)} بازی — {level.title}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* points */}
            <div className="rounded-2xl bg-secondary/50 border border-border/60 px-5 py-4 min-w-44">
              <p className="text-[11px] text-muted-foreground mb-1">موجودی امتیاز</p>
              <p className="text-3xl font-extrabold tnum text-foreground leading-9">{formatPrice(points)}</p>
              <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-amber-500" />
                معادل <b className="text-foreground tnum">{formatPrice(pointsValue)}</b> تومان تخفیف
              </p>
            </div>
          </div>

          {/* tier progress */}
          {nextTier ? (
            <div className="mt-6">
              <div className="flex items-center justify-between text-[11px] mb-1.5">
                <span className="text-muted-foreground flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                  تا سطح <b style={{ color: nextTier.color }}>{nextTier.name}</b> (×{fa(nextTier.multiplier)} امتیاز): {formatPrice(nextTier.remaining)} امتیاز دیگر
                </span>
                <span className="text-muted-foreground tnum">{fa(progressPct)}٪</span>
              </div>
              <div className="h-3 w-full rounded-full bg-border overflow-hidden relative">
                <div
                  className="h-full rounded-full transition-all duration-700 relative shine-sweep"
                  style={{ width: `${progressPct}%`, background: `linear-gradient(90deg, ${tier.color}, ${nextTier.color})` }}
                />
              </div>
              <div className="flex justify-between mt-2">
                {tiers.map((t) => (
                  <div key={t.id} className="text-center">
                    <span
                      className={cn("w-2.5 h-2.5 rounded-full inline-block mb-1", points >= t.min ? "" : "opacity-30")}
                      style={{ background: t.color }}
                    />
                    <p className={cn("text-[9px]", points >= t.min ? "font-bold text-foreground" : "text-muted-foreground")}>{t.name}</p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-6 flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-500/20 px-4 py-3 text-xs font-bold text-amber-600 dark:text-amber-400">
              <PartyPopper className="w-4 h-4" />
              تبریک! شما در بالاترین سطح باشگاه (الماس) هستید — از همه مزایای ویژه برخوردارید 🎉
            </div>
          )}
        </div>
      </div>

      {/* ===== referral + quick rules ===== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-5">
        {/* referral */}
        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-l from-emerald-500/10 to-transparent p-5">
          <div className="flex items-center gap-2 mb-2">
            <Users className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
            <h3 className="font-extrabold text-sm">معرفی دوستان، امتیاز هدیه بگیرید</h3>
          </div>
          <p className="text-[11px] text-muted-foreground leading-5 mb-3">
            کد اختصاصی خود را با دوستان به اشتراک بگذارید؛ با اولین ثبت‌نام هر دوست،
            <b className="text-emerald-600 dark:text-emerald-400"> ۲۰۰ امتیاز + ۵۰ XP + ۱ شانس گردونه </b>
            می‌گیرید و دوست شما <b>۱۰۰ امتیاز + ۱ شانس گردونه</b> هدیه می‌گیرد.
          </p>
          <div className="flex items-center gap-2">
            <div className="flex-1 rounded-xl border border-dashed border-emerald-500/40 bg-card px-4 py-2.5 text-center">
              <p className="text-[9px] text-muted-foreground mb-0.5">کد معرف شما</p>
              <p dir="ltr" className="font-mono font-extrabold tracking-wider text-emerald-600 dark:text-emerald-400">{referral?.code || "—"}</p>
            </div>
            <Button size="sm" onClick={copyCode} className="gap-1.5 bg-emerald-600 hover:bg-emerald-600/90 text-white h-10">
              <Copy className="w-3.5 h-3.5" /> کپی
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground mt-2.5">
            دوستان معرفی‌شده: <b className="text-foreground tnum">{fa(referral?.count || 0)}</b> نفر
          </p>
        </div>

        {/* rules */}
        <div className="rounded-2xl border border-border bg-card p-5">
          <div className="flex items-center gap-2 mb-3">
            <Star className="w-4.5 h-4.5 text-digi" />
            <h3 className="font-extrabold text-sm">قواعد امتیاز</h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
            {[
              { label: "کسب امتیاز از خرید", value: `هر ${formatPrice(rules.spendPerPoint)} تومان = ۱ امتیاز × ضریب سطح` },
              { label: "ارزش هر امتیاز", value: `${formatPrice(rules.pointValue)} تومان تخفیف` },
              { label: "استفاده در پرداخت", value: `تا ${fa(rules.maxRedeemPercent)}٪ مبلغ هر سفارش` },
              { label: "حداقل امتیاز مصرفی", value: `${fa(rules.minRedeemPoints)} امتیاز` },
            ].map((r) => (
              <div key={r.label} className="rounded-xl bg-secondary/50 px-3 py-2.5">
                <p className="text-muted-foreground text-[10px] mb-0.5">{r.label}</p>
                <p className="font-bold text-foreground leading-4">{r.value}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ===== tiers ladder ===== */}
      <h2 className="font-bold text-sm mb-3 flex items-center gap-2">
        <Crown className="w-4 h-4 text-amber-500" />
        نردبان سطوح VIP — هر سطح، مزایای بیشتر
      </h2>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        {tiers.map((t) => (
          <div
            key={t.id}
            className={cn(
              "rounded-2xl border p-3.5 transition-all relative overflow-hidden",
              t.id === tier.id ? "border-transparent shadow-lg ring-2 bg-card" : "border-border bg-card opacity-80 hover:opacity-100"
            )}
            style={t.id === tier.id ? { ["--tw-ring-color" as string]: `${t.color}66` } : undefined}
          >
            {t.id === tier.id && (
              <span className="absolute top-2 left-2 text-[8px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                فعلی
              </span>
            )}
            <div className="text-center mb-2.5">
              <span
                className="w-12 h-12 mx-auto rounded-2xl grid place-items-center text-2xl"
                style={{ background: `${t.color}1a`, border: `1.5px solid ${t.color}44` }}
              >
                {TIER_ICONS[t.id] || "👑"}
              </span>
              <p className="font-extrabold text-xs mt-2" style={{ color: t.color }}>{t.name}</p>
              <p className="text-[9px] text-muted-foreground mt-0.5">
                از {formatPrice(t.min)} امتیاز • ×{fa(t.multiplier)}
              </p>
            </div>
            <ul className="space-y-1">
              {t.benefits.slice(0, 3).map((b, i) => (
                <li key={i} className="text-[9px] text-muted-foreground flex items-start gap-1 leading-4">
                  <CheckCircle2 className="w-2.5 h-2.5 text-success shrink-0 mt-0.5" />
                  {b}
                </li>
              ))}
              {t.benefits.length > 3 && (
                <li className="text-[9px] text-digi font-bold">+{fa(t.benefits.length - 3)} مزیت دیگر</li>
              )}
            </ul>
          </div>
        ))}
      </div>

      {/* ===== earn catalog ===== */}
      <h2 className="font-bold text-sm mb-3 flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-amber-500" />
        راه‌های کسب امتیاز — همه فعالیت‌ها پاداش دارند
      </h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
        {(earnCatalog || []).map((c, i) => (
          <div key={i} className="flex items-start gap-3 bg-card border border-border/60 rounded-2xl p-4 hover:border-digi/30 transition-colors">
            <span className="w-10 h-10 rounded-xl bg-secondary grid place-items-center text-xl shrink-0">{c.icon}</span>
            <div className="min-w-0">
              <p className="text-xs font-bold mb-1">{c.title}</p>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold leading-4">✨ {c.points}</p>
              <p className="text-[10px] text-violet-600 dark:text-violet-400 font-bold leading-4">⚡ {c.xp}</p>
            </div>
          </div>
        ))}
      </div>

      {/* ===== history ===== */}
      <div className="bg-card rounded-2xl border border-border/60 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between">
          <h2 className="font-bold text-sm flex items-center gap-2">
            <Gift className="w-4 h-4 text-digi" />
            تاریخچه امتیازها
          </h2>
          <span className="text-[11px] text-muted-foreground tnum">{formatPrice(transactions.length)} مورد</span>
        </div>
        {transactions.length ? (
          <ul className="divide-y divide-border/60 max-h-96 overflow-y-auto custom-scroll">
            {transactions.map((t) => {
              const isEarn = t.points > 0;
              return (
                <li key={t.id} className="flex items-center gap-3 px-4 sm:px-5 py-3.5 hover:bg-secondary/30 transition-colors">
                  <span className={cn(
                    "w-9 h-9 rounded-full grid place-items-center shrink-0",
                    isEarn ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-digi/10 text-digi"
                  )}>
                    {isEarn ? <Sparkles className="w-4 h-4" /> : <Minus className="w-4 h-4" />}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-foreground truncate">{t.description}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">{formatDate(t.createdAt)}</p>
                  </div>
                  <span className={cn(
                    "text-sm font-extrabold tnum shrink-0",
                    isEarn ? "text-emerald-600 dark:text-emerald-400" : "text-digi"
                  )}>
                    {isEarn ? "+" : "−"}{formatPrice(Math.abs(t.points))}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">هنوز امتیازی کسب نکرده‌اید</p>
        )}
      </div>
    </div>
  );
}
