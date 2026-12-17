"use client";

import { useEffect } from "react";
import {
  Award, ChevronLeft, Heart, MessageCircle, Package, RotateCcw, Scale, ShieldCheck, Store, Trophy, User, Wallet, Zap,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { useGamify } from "@/store/useGamify";
import { levelOf } from "@/lib/levels";
import { fa, formatPrice } from "@/lib/persian";
import { cn } from "@/lib/utils";

/* ================================================================
   پروفایل من — مقصد دکمه آدمک هدر.
   اطلاعات حساب + آمار (کیف پول، امتیاز، XP) + دسترسی سریع.
   ================================================================ */

const QUICK_LINKS = [
  { label: "سفارش‌های من", desc: "پیگیری و وضعیت ارسال", icon: Package, view: { type: "orders" } as const },
  { label: "مرجوعی‌ها", desc: "درخواست و وضعیت مرجوعی", icon: RotateCcw, view: { type: "returns" } as const },
  { label: "کیف پول", desc: "موجودی و تراکنش‌ها", icon: Wallet, view: { type: "wallet" } as const },
  { label: "باشگاه مشتریان", desc: "امتیاز و پلن‌های وفاداری", icon: Award, view: { type: "loyalty" } as const },
  { label: "مرکز گیمیفیکیشن", desc: "ماموریت‌ها، نشان‌ها و گردونه", icon: Trophy, view: { type: "gamification" } as const },
  { label: "علاقه‌مندی‌ها", desc: "کالاهای ذخیره‌شده", icon: Heart, view: { type: "wishlist" } as const },
  { label: "پیام‌های من", desc: "گفتگو با فروشندگان", icon: MessageCircle, view: { type: "chat" } as const },
  { label: "مقایسه محصولات", desc: "کنار هم گذاشتن کالاها", icon: Scale, view: { type: "compare" } as const },
];

const ROLE_LABELS: Record<string, string> = {
  admin: "مدیر فروشگاه",
  user: "مشتری",
};

export function ProfileView() {
  const navigate = useApp((s) => s.navigate);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const user = useAuth((s) => s.user);
  const gamifyProfile = useGamify((s) => s.profile);
  const fetchGamify = useGamify((s) => s.fetchProfile);

  useEffect(() => {
    if (user?.id) fetchGamify(user.id);
  }, [user?.id, fetchGamify]);

  /* اگر کاربر وارد نشده باشد */
  if (!user) {
    return (
      <div className="py-20 text-center">
        <User className="w-14 h-14 text-muted-foreground/30 mx-auto mb-4" />
        <h1 className="text-lg font-extrabold mb-2">به دیجی‌استور خوش آمدید</h1>
        <p className="text-sm text-muted-foreground mb-6">
          برای مشاهده پروفایل، سفارش‌ها و کیف پول، وارد حساب کاربری خود شوید.
        </p>
        <button
          onClick={() => setAuthOpen(true)}
          className="px-8 h-11 rounded-xl digi-gradient text-white text-sm font-bold hover:opacity-90 transition-opacity"
        >
          ورود | ثبت‌نام
        </button>
      </div>
    );
  }

  const xp = gamifyProfile?.xp ?? user.xp ?? 0;
  const level = levelOf(xp);
  const spins = gamifyProfile?.spins ?? user.spins ?? 0;

  return (
    <div className="max-w-4xl mx-auto space-y-4 sm:space-y-5">
      {/* ===== کارت شناسنامه ===== */}
      <section className="rounded-2xl border border-border bg-card p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center gap-4">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl digi-gradient grid place-items-center shrink-0 text-white text-2xl sm:text-3xl font-extrabold">
            {user.name?.trim()?.[0] || "د"}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold">{user.name}</h1>
              <span className="text-[10px] font-extrabold text-violet-600 dark:text-violet-400 bg-violet-500/10 rounded-full px-2 py-0.5 tnum">
                ⚡ سطح {formatPrice(level.level)} — {level.title}
              </span>
              {user.role === "admin" && (
                <span className="text-[10px] font-bold text-digi bg-digi/10 rounded-full px-2 py-0.5 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" /> مدیر
                </span>
              )}
              {user.seller && (
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 rounded-full px-2 py-0.5 flex items-center gap-1">
                  <Store className="w-3 h-3" /> فروشنده
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground mt-1.5 leading-6">
              {ROLE_LABELS[user.role || "user"] || "مشتری"} دیجی‌استور
              {user.seller ? ` • فروشگاه ${user.seller.name}` : ""}
            </p>
            {/* نوار پیشرفت سطح */}
            <div className="mt-3">
              <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-1">
                <span className="tnum">{formatPrice(level.currentXp)} XP</span>
                {level.nextLevelXp !== null && (
                  <span className="tnum">تا سطح بعد: {formatPrice(level.toNext ?? 0)} XP</span>
                )}
              </div>
              <div className="h-2 rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full digi-gradient rounded-full transition-all duration-500"
                  style={{ width: `${level.progressPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* اطلاعات تماس */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-5 pt-5 border-t border-border">
          <div className="flex items-center gap-3 rounded-xl bg-secondary/50 px-4 py-3">
            <span className="w-9 h-9 rounded-full bg-digi/10 text-digi grid place-items-center shrink-0 text-xs font-bold">۰۹</span>
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">شماره موبایل (نام کاربری)</p>
              <p className="text-sm font-bold tnum" dir="ltr">{fa(user.phone)}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-xl bg-secondary/50 px-4 py-3">
            <span className="w-9 h-9 rounded-full bg-digi/10 text-digi grid place-items-center shrink-0">
              <Zap className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[10px] text-muted-foreground">ایمیل</p>
              <p className="text-sm font-bold truncate" dir="ltr">{user.email || "ثبت نشده"}</p>
            </div>
          </div>
        </div>
      </section>

      {/* ===== آمار ===== */}
      <section className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <button
          onClick={() => navigate({ type: "wallet" })}
          className="rounded-2xl border border-border bg-card p-3 sm:p-4 text-center hover:border-digi/40 transition-colors"
        >
          <Wallet className="w-5 h-5 text-digi mx-auto mb-2" />
          <p className="text-[10px] text-muted-foreground">موجودی کیف پول</p>
          <p className="text-sm sm:text-base font-extrabold tnum">{formatPrice(user.walletBalance ?? 0)}</p>
          <p className="text-[9px] text-muted-foreground">تومان</p>
        </button>
        <button
          onClick={() => navigate({ type: "loyalty" })}
          className="rounded-2xl border border-border bg-card p-3 sm:p-4 text-center hover:border-digi/40 transition-colors"
        >
          <Award className="w-5 h-5 text-amber-500 mx-auto mb-2" />
          <p className="text-[10px] text-muted-foreground">امتیاز باشگاه</p>
          <p className="text-sm sm:text-base font-extrabold tnum">{formatPrice(user.loyaltyPoints ?? 0)}</p>
          <p className="text-[9px] text-muted-foreground">امتیاز</p>
        </button>
        <button
          onClick={() => navigate({ type: "gamification" })}
          className="rounded-2xl border border-border bg-card p-3 sm:p-4 text-center hover:border-digi/40 transition-colors"
        >
          <Trophy className="w-5 h-5 text-fuchsia-500 mx-auto mb-2" />
          <p className="text-[10px] text-muted-foreground">شانس گردونه</p>
          <p className="text-sm sm:text-base font-extrabold tnum">{formatPrice(spins)}</p>
          <p className="text-[9px] text-muted-foreground">چرخش باقی‌مانده</p>
        </button>
      </section>

      {/* ===== دسترسی سریع ===== */}
      <section>
        <h2 className="text-sm font-extrabold mb-3 px-1">دسترسی سریع</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {QUICK_LINKS.map((q) => (
            <button
              key={q.label}
              onClick={() => navigate(q.view)}
              className="group rounded-2xl border border-border bg-card p-3 sm:p-4 text-right hover:border-digi/40 hover:shadow-sm transition-all"
            >
              <span className={cn("w-9 h-9 rounded-xl grid place-items-center mb-2.5 bg-digi/10 text-digi")}>
                <q.icon className="w-4.5 h-4.5" />
              </span>
              <p className="text-xs sm:text-sm font-bold mb-0.5 flex items-center gap-1">
                {q.label}
                <ChevronLeft className="w-3.5 h-3.5 text-muted-foreground opacity-0 -ms-1 group-hover:opacity-100 group-hover:ms-0 transition-all" />
              </p>
              <p className="text-[10px] text-muted-foreground leading-4">{q.desc}</p>
            </button>
          ))}
        </div>
      </section>

      {/* ===== پنل‌های مدیریتی ===== */}
      {(user.role === "admin" || user.seller) && (
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {user.role === "admin" && (
            <button
              onClick={() => navigate({ type: "admin" })}
              className="flex items-center gap-3 rounded-2xl border border-digi/30 bg-digi/5 p-4 text-right hover:bg-digi/10 transition-colors"
            >
              <ShieldCheck className="w-5 h-5 text-digi shrink-0" />
              <span className="flex-1">
                <span className="block text-sm font-bold text-digi">پنل مدیریت فروشگاه</span>
                <span className="block text-[10px] text-muted-foreground">کالاها، سفارش‌ها، کاربران، ماژول‌های ۲۳گانه</span>
              </span>
              <ChevronLeft className="w-4 h-4 text-digi" />
            </button>
          )}
          {user.seller && (
            <button
              onClick={() => navigate({ type: "seller-panel" })}
              className="flex items-center gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-right hover:bg-emerald-500/10 transition-colors"
            >
              <Store className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="flex-1">
                <span className="block text-sm font-bold text-emerald-600 dark:text-emerald-400">پنل فروشندگی {user.seller.logo}</span>
                <span className="block text-[10px] text-muted-foreground">کالاهای من، سفارش‌ها، تسویه و چت با خریداران</span>
              </span>
              <ChevronLeft className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            </button>
          )}
        </section>
      )}
    </div>
  );
}
