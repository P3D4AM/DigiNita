"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Award, ChevronDown, ChevronLeft, Gift, Heart, Home, LogOut, MapPin, Menu, MessageCircle, Moon, Newspaper, Package, RotateCcw, Scale, Search, ShieldCheck, ShoppingCart, Store, Sun, Trophy, User, Wallet, X, Loader2,
} from "lucide-react";
import { useApp } from "@/store/useApp";
import { useAuth } from "@/store/useApp";
import { useCart } from "@/store/useCart";
import { useCompare } from "@/store/useCompare";
import { useGamify } from "@/store/useGamify";
import { levelOf } from "@/lib/levels";
import { ThemePanel } from "./ThemePanel";
import { NotificationsBell, MobileNotificationsList } from "./NotificationsBell";
import { useTheme } from "next-themes";
import { formatPrice } from "@/lib/persian";
import { useChat, useSiteMenus, menuNavigate } from "@/store/useChat";
import type { Category, Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { isRemoteImage, preloadUrl } from "@/lib/img";
import { Skeleton } from "@/components/ui/skeleton";

export function Header({ categories }: { categories: Category[] }) {
  const navigate = useApp((s) => s.navigate);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const setCartOpen = useApp((s) => s.setCartOpen);
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const cartItems = useCart((s) => s.items);
  const compareIds = useCompare((s) => s.ids);
  const gamifyProfile = useGamify((s) => s.profile);
  const fetchGamify = useGamify((s) => s.fetchProfile);
  /* ===== منوهای داینامیک + چت ===== */
  const { menus, loaded: menusLoaded } = useSiteMenus();
  const fetchMenus = useSiteMenus((s) => s.fetchMenus);
  const chatUnread = useChat((s) => s.totalUnread);
  const fetchChats = useChat((s) => s.fetchConversations);
  const userXp = user?.xp ?? 0;
  const userLevel = levelOf(userXp);
  const claimable = gamifyProfile
    ? gamifyProfile.missions.filter((m) => m.progress >= m.goal && !m.claimed).length +
      (gamifyProfile.spins > 0 ? 1 : 0)
    : 0;

  useEffect(() => {
    fetchMenus();
  }, [fetchMenus]);

  useEffect(() => {
    if (!user?.id) return;
    fetchChats(user.id);
    const t = setInterval(() => fetchChats(user.id), 15000);
    return () => clearInterval(t);
  }, [user?.id, fetchChats]);
  const { theme, setTheme } = useTheme();
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [megaOpen, setMegaOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const megaRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const isDark = theme === "dark";

  /* ============================================================
     پیش‌بارگذاری تصاویر مگامنو — راز «لود آنی»:
     به‌محض hover/focus روی دکمه «دسته‌بندی کالاها» (قبل از کلیک)
     همه تصاویر دسته‌ها در پس‌زمینه decode می‌شوند؛ وقتی پنل باز
     می‌شود تصاویر از کش مرورگر فوری رسم می‌شوند و کاربر هیچ
     منتظرشدنی حس نمی‌کند. فقط یک‌بار per-mount اجرا می‌شود.
     ============================================================ */
  const megaPreloaded = useRef(false);
  const preloadMegaImages = useCallback(() => {
    if (megaPreloaded.current || typeof window === "undefined") return;
    megaPreloaded.current = true;
    for (const c of categories) {
      if (!c.image) continue;
      const img = new window.Image();
      img.decoding = "async";
      img.src = preloadUrl(c.image, 128);
      if (typeof img.decode === "function") {
        img.decode().catch(() => {});
      }
    }
  }, [categories]);

  /* نوار تبلیغاتی بالای هدر — مثل نوار دیجی‌پلاس دیجی‌کالا (قابل بستن) */
  const promoClosed = useSyncExternalStore(
    () => () => {},
    () => {
      try { return localStorage.getItem("digi-promo-closed") === "1"; } catch { return false; }
    },
    () => false
  );
  const [promoManualHide, setPromoManualHide] = useState(false);
  const promoHidden = promoClosed || promoManualHide;
  const hidePromo = () => {
    setPromoManualHide(true);
    try { localStorage.setItem("digi-promo-closed", "1"); } catch {}
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (megaRef.current && !megaRef.current.contains(e.target as Node)) setMegaOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  /* بستن منوی کاربر با کلیک بیرون (لمسی و دسکتاپ) */
  useEffect(() => {
    if (!userMenuOpen) return;
    const handler = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [userMenuOpen]);

  const parents = categories.filter((c) => !c.parentId);
  const effectiveHovered = hoveredCat ?? parents[0]?.id ?? null;
  const childrenOf = (id: string) => categories.filter((c) => c.parentId === id);
  const cartCount = cartItems.reduce((s, i) => s + i.qty, 0);

  return (
    <header className="sticky top-0 z-50 bg-card border-b border-border shadow-sm">
      {/* نوار تبلیغاتی — الگوی دیجی‌کالا */}
      {!promoHidden && (
        <div className="relative bg-gradient-to-l from-violet-700 via-purple-700 to-indigo-700 text-white text-center text-[11px] sm:text-xs py-2 px-10">
          <span className="inline-flex items-center gap-1.5">
            <Gift className="w-3.5 h-3.5" />
            جشنواره دیجی‌استور — با کد <b className="mx-1 bg-white/20 rounded px-1.5 py-0.5">DIGI15</b> ۱۵٪ تخفیف روی اولین سفارش شما
          </span>
          <button
            onClick={hidePromo}
            className="absolute left-3 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-white/15 transition-colors"
            aria-label="بستن"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {/* top bar */}
      <div className="max-w-[1400px] mx-auto px-3 sm:px-4">
        <div className="flex items-center gap-3 sm:gap-5 h-14 sm:h-16">
          {/* mobile menu */}
          <button
            className="lg:hidden p-2 -ms-2 text-foreground"
            aria-label="منو"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="w-6 h-6" />
          </button>

          {/* logo */}
          <button
            onClick={() => navigate({ type: "home" })}
            className="flex items-center gap-1.5 shrink-0"
            aria-label="صفحه اصلی دیجی‌استور"
          >
            <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl digi-gradient flex items-center justify-center">
              <ShoppingCart className="w-5 h-5 text-white" />
            </span>
            <span className="hidden sm:block text-lg font-extrabold text-digi">دیجی‌استور</span>
          </button>

          {/* search */}
          <SearchBar />

          {/* actions */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* site theme panel — در موبایل از پنل تم منوی اصلی در دسترس است */}
            <span className="hidden sm:flex">
              <ThemePanel />
            </span>
            {/* quick dark/light toggle (موبایل: مخفی — از پنل تم استفاده کنید) */}
            {mounted && (
              <button
                onClick={() => setTheme(isDark ? "light" : "dark")}
                className="hidden sm:flex p-2 rounded-lg hover:bg-secondary text-foreground"
                aria-label="تغییر حالت روشن و تاریک"
              >
                {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            )}
            {/* gamification hub — در موبایل از منوی کشویی */}
            {user && (
              <button
                onClick={() => navigate({ type: "gamification" })}
                className="relative hidden xs:flex sm:flex p-2 rounded-lg hover:bg-secondary text-amber-500"
                aria-label="مرکز گیمیفیکیشن"
                title="مرکز گیمیفیکیشن — ماموریت‌ها، نشان‌ها و گردونه شانس"
              >
                <Trophy className="w-5 h-5" />
                {claimable > 0 && (
                  <span className="absolute -top-0.5 -left-0.5 min-w-4.5 h-4.5 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold flex items-center justify-center animate-pulse">
                    {formatPrice(claimable)}
                  </span>
                )}
              </button>
            )}
            {/* compare */}
            <button
              onClick={() => navigate({ type: "compare" })}
              className="relative hidden md:flex p-2 rounded-lg hover:bg-secondary text-foreground"
              aria-label="مقایسه محصولات"
              title="مقایسه محصولات"
            >
              <Scale className="w-5 h-5" />
              {compareIds.length > 0 && (
                <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full digi-gradient text-white text-[10px] font-bold flex items-center justify-center">
                  {formatPrice(compareIds.length)}
                </span>
              )}
            </button>
            {/* زنگ اعلان‌های زنده */}
            <NotificationsBell />
            {/* چت با فروشندگان */}
            <button
              onClick={() => navigate({ type: "chat" })}
              className="relative hidden md:flex p-2 rounded-lg hover:bg-secondary text-foreground"
              aria-label="پیام‌های من — گفتگو با فروشندگان"
              title="پیام‌های من — گفتگو با فروشندگان"
            >
              <MessageCircle className="w-5 h-5" />
              {chatUnread > 0 && (
                <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full digi-gradient text-white text-[10px] font-bold flex items-center justify-center animate-pulse">
                  {formatPrice(chatUnread)}
                </span>
              )}
            </button>
            <button
              onClick={() => navigate({ type: "wishlist" })}
              className="hidden md:flex p-2 rounded-lg hover:bg-secondary text-foreground"
              aria-label="علاقه‌مندی‌ها"
            >
              <Heart className="w-5 h-5" />
            </button>

            {/* user */}
            {user ? (
              <div className="relative group" ref={userMenuRef}>
                <button
                  onClick={() => {
                    /* در موبایل/لمسی: رفتن مستقیم به پروفایل — در دسکتاپ: باز/بسته کردن منو */
                    if (typeof window !== "undefined" && !window.matchMedia("(hover: hover) and (min-width: 640px)").matches) {
                      navigate({ type: "profile" });
                      return;
                    }
                    setUserMenuOpen((v) => !v);
                  }}
                  className="flex items-center gap-2 px-2 sm:px-3 h-9 rounded-lg border border-border hover:border-digi/50 text-foreground text-xs sm:text-sm transition-colors"
                  aria-label="حساب کاربری من"
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                >
                  <User className="w-4 h-4" />
                  <span className="hidden sm:inline max-w-20 truncate">{user.name}</span>
                  <span className="hidden sm:inline-flex items-center gap-0.5 text-[9px] font-extrabold text-violet-600 dark:text-violet-400 bg-violet-500/10 rounded-full px-1.5 py-0.5 tnum shrink-0" title={`سطح ${userLevel.level} — ${userLevel.title}`}>
                    ⚡{formatPrice(userLevel.level)}
                  </span>
                  <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", userMenuOpen && "rotate-180")} />
                </button>
                <div
                  role="menu"
                  className={cn(
                    "absolute left-0 top-full pt-2 z-50",
                    userMenuOpen ? "block" : "hidden group-hover:block"
                  )}
                >
                  <div className="w-48 bg-popover border border-border rounded-lg shadow-xl py-2 text-sm">
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "profile" }); }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right font-bold text-digi"
                      role="menuitem"
                    >
                      <User className="w-4 h-4" />
                      پروفایل من
                    </button>
                    <div className="border-t border-border my-1.5" />
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "chat" }); }}
                      className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-secondary text-right"
                    >
                      <span className="flex items-center gap-2">
                        <MessageCircle className="w-4 h-4 text-muted-foreground" />
                        پیام‌های من
                      </span>
                      {chatUnread > 0 && (
                        <span className="min-w-4.5 h-4.5 px-1 rounded-full digi-gradient text-white text-[9px] font-bold grid place-items-center">
                          {formatPrice(chatUnread)}
                        </span>
                      )}
                    </button>
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "orders" }); }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right"
                    >
                      <Package className="w-4 h-4 text-muted-foreground" />
                      سفارش‌های من
                    </button>
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "returns" }); }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right"
                    >
                      <RotateCcw className="w-4 h-4 text-muted-foreground" />
                      مرجوعی‌های من
                    </button>
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "wishlist" }); }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right"
                    >
                      <Heart className="w-4 h-4 text-muted-foreground" />
                      علاقه‌مندی‌ها
                    </button>
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "wallet" }); }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right"
                    >
                      <Wallet className="w-4 h-4 text-muted-foreground" />
                      کیف پول من
                    </button>
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "loyalty" }); }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right"
                    >
                      <Award className="w-4 h-4 text-muted-foreground" />
                      باشگاه مشتریان
                    </button>
                    <button
                      onClick={() => { setUserMenuOpen(false); navigate({ type: "gamification" }); }}
                      className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-secondary text-right"
                    >
                      <span className="flex items-center gap-2">
                        <Trophy className="w-4 h-4 text-amber-500" />
                        مرکز گیمیفیکیشن
                      </span>
                      {claimable > 0 && (
                        <span className="min-w-4.5 h-4.5 px-1 rounded-full bg-amber-500 text-white text-[9px] font-bold grid place-items-center">
                          {formatPrice(claimable)}
                        </span>
                      )}
                    </button>
                    {user.role === "admin" && (
                      <button
                        onClick={() => { setUserMenuOpen(false); navigate({ type: "admin" }); }}
                        className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right font-bold text-digi"
                      >
                        <ShieldCheck className="w-4 h-4" />
                        پنل مدیریت
                      </button>
                    )}
                    {user.seller && (
                      <button
                        onClick={() => { setUserMenuOpen(false); navigate({ type: "seller-panel" }); }}
                        className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right font-bold text-emerald-600 dark:text-emerald-400"
                      >
                        <Store className="w-4 h-4" />
                        پنل فروشندگی {user.seller.logo}
                      </button>
                    )}
                    <button
                      onClick={() => { setUserMenuOpen(false); logout(); navigate({ type: "home" }); }}
                      className="w-full flex items-center gap-2 px-4 py-2.5 hover:bg-secondary text-right text-digi"
                    >
                      <LogOut className="w-4 h-4" />
                      خروج از حساب
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setAuthOpen(true)}
                className="flex items-center gap-1.5 px-2 sm:px-4 h-9 rounded-lg border border-border hover:border-digi/50 text-foreground text-xs sm:text-sm transition-colors"
                aria-label="ورود یا ثبت‌نام"
              >
                {/* آدمک بدون فلش — آیکون فلش‌دار ورود در موبایل شبیه دکمه بازگشت دیده می‌شد */}
                <User className="w-4 h-4 text-digi" />
                <span className="hidden xs:inline">ورود | ثبت‌نام</span>
              </button>
            )}

            {/* cart */}
            <button
              onClick={() => setCartOpen(true)}
              className="relative p-2 rounded-lg hover:bg-secondary text-foreground"
              aria-label="سبد خرید"
            >
              <ShoppingCart className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -left-1 min-w-5 h-5 px-1 rounded-full digi-gradient text-white text-[10px] font-bold flex items-center justify-center">
                  {formatPrice(cartCount)}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* bottom bar - desktop */}
      <div className="hidden lg:block border-t border-border/60">
        <div className="max-w-[1400px] mx-auto px-4 flex items-center gap-6 h-11 text-sm relative" ref={megaRef}>
          <div className="relative h-full">
            <button
              onClick={() => setMegaOpen(!megaOpen)}
              onMouseEnter={preloadMegaImages}
              onFocus={preloadMegaImages}
              className={cn(
                "flex items-center gap-1 h-full text-foreground hover:text-digi transition-colors",
                megaOpen && "text-digi"
              )}
            >
              <Menu className="w-4 h-4" />
              دسته‌بندی کالاها
              <ChevronDown className={cn("w-4 h-4 transition-transform", megaOpen && "rotate-180")} />
            </button>
          </div>
          {/* منوی داینامیک — از داشبورد مدیریت قابل تنظیم است */}
          {menusLoaded && menus.header.length > 0 ? (
            <nav className="flex items-center gap-4 xl:gap-5 text-foreground/80 overflow-x-auto">
              {menus.header.map((m) => (
                <button
                  key={m.id}
                  onClick={() => menuNavigate(m.url, navigate)}
                  className={cn(
                    "hover:text-digi transition-colors flex items-center gap-1.5 whitespace-nowrap",
                    m.url === "amazing" && "text-digi font-medium"
                  )}
                >
                  {m.image ? (
                    /* تصویر منو — کوچک و eager چون بالای صفحه است؛ next/image آن را
                       به WebP بهینه با حجم چند-KB تبدیل می‌کند (لود تقریباً آنی) */
                    <Image
                      src={m.image}
                      alt={m.label}
                      width={22}
                      height={22}
                      sizes="22px"
                      loading="eager"
                      unoptimized={isRemoteImage(m.image)}
                      className="rounded-md object-cover shrink-0"
                    />
                  ) : (
                    m.icon && <span className="text-sm">{m.icon}</span>
                  )}
                  {m.label}
                </button>
              ))}
            </nav>
          ) : (
          <nav className="flex items-center gap-5 text-foreground/80">
            <button onClick={() => navigate({ type: "category", categoryId: "amazing", title: "پیشنهاد شگفت‌انگیز" })} className="hover:text-digi transition-colors flex items-center gap-1 text-digi font-medium">
              <ZapIcon /> شگفت‌انگیزها
            </button>
            <button onClick={() => navigate({ type: "category", categoryId: "bestseller", title: "پرفروش‌ترین‌ها" })} className="hover:text-digi transition-colors">
              پرفروش‌ترین‌ها
            </button>
            <button onClick={() => navigate({ type: "category", categoryId: "mostviewed", title: "محبوب‌ترین‌ها" })} className="hover:text-digi transition-colors">
              محبوب‌ترین‌ها
            </button>
            <button onClick={() => navigate({ type: "sellers" })} className="hover:text-digi transition-colors flex items-center gap-1">
              <Store className="w-4 h-4" /> فروشندگان
            </button>
            <button onClick={() => navigate({ type: "blog" })} className="hover:text-digi transition-colors flex items-center gap-1">
              <Newspaper className="w-4 h-4" /> مجله
            </button>
          </nav>
          )}

          {/* انتخاب آدرس ارسال — الگوی «ارسال به تهران» دیجی‌کالا */}
          <button
            onClick={() => navigate({ type: "profile" })}
            className="ms-auto hidden xl:flex items-center gap-1 text-xs text-foreground/70 hover:text-digi transition-colors shrink-0"
            title="انتخاب آدرس ارسال"
          >
            <MapPin className="w-4 h-4 text-digi" />
            ارسال به تهران
          </button>

          {/* mega menu panel */}
          {megaOpen && (
            <div className="absolute top-full right-0 left-0 mt-0 bg-popover border border-border rounded-b-xl shadow-2xl overflow-hidden" onMouseEnter={preloadMegaImages}>
              <div className="flex min-h-80">
                {/* parent categories */}
                <div className="w-60 border-e border-border bg-secondary/40 py-2 max-h-96 overflow-y-auto custom-scroll">
                  {parents.map((c) => (
                    <button
                      key={c.id}
                      onMouseEnter={() => { setHoveredCat(c.id); preloadMegaImages(); }}
                      onClick={() => { navigate({ type: "category", categoryId: c.id, title: c.title }); setMegaOpen(false); }}
                      className={cn(
                        "w-full flex items-center gap-2.5 justify-between px-3.5 py-2.5 text-sm text-right hover:bg-popover transition-colors",
                        effectiveHovered === c.id && "bg-popover text-digi font-medium"
                      )}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {c.image ? (
                          /* تصویر دسته — قبل از باز شدن پنل preload شده؛ از کش فوری رسم می‌شود */
                          <Image
                            src={c.image}
                            alt={c.title}
                            width={36}
                            height={36}
                            sizes="36px"
                            loading="eager"
                            unoptimized={isRemoteImage(c.image)}
                            className="rounded-lg object-cover bg-secondary shrink-0"
                          />
                        ) : c.icon ? (
                          <span className="w-9 h-9 rounded-lg bg-digi/10 grid place-items-center text-base shrink-0">{c.icon}</span>
                        ) : null}
                        <span className="truncate">{c.title}</span>
                      </span>
                      <ChevronLeft className="w-4 h-4 text-muted-foreground shrink-0" />
                    </button>
                  ))}
                </div>
                {/* subcategories */}
                <div className="flex-1 p-6 max-h-96 overflow-y-auto custom-scroll">
                  {effectiveHovered ? (
                    <>
                      {/* کارت‌های تصویری ساب‌دسته‌ها — الگوی جدید دیجی‌کالا؛
                          فقط ساب‌دسته‌های دارای عکس */}
                      {childrenOf(effectiveHovered).some((c) => c.image) && (
                        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-4 mb-2">
                          {childrenOf(effectiveHovered).filter((c) => c.image).map((c) => (
                            <button
                              key={c.id}
                              onClick={() => { navigate({ type: "category", categoryId: c.id, title: c.title }); setMegaOpen(false); }}
                              className="group flex flex-col items-center gap-1.5 shrink-0 w-24"
                            >
                              <span className="w-20 h-20 rounded-2xl bg-secondary overflow-hidden grid place-items-center group-hover:ring-2 ring-digi/40 transition-all">
                                <Image
                                  src={c.image!}
                                  alt={c.title}
                                  width={80}
                                  height={80}
                                  sizes="80px"
                                  loading="eager"
                                  unoptimized={isRemoteImage(c.image!)}
                                  className="w-full h-full object-cover"
                                />
                              </span>
                              <span className="text-[11px] text-foreground/80 group-hover:text-digi leading-4 text-center line-clamp-2">{c.title}</span>
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="grid grid-cols-2 xl:grid-cols-3 gap-x-8 gap-y-1">
                        <button
                          onClick={() => { navigate({ type: "category", categoryId: effectiveHovered, title: parents.find((p) => p.id === effectiveHovered)?.title }); setMegaOpen(false); }}
                          className="col-span-2 xl:col-span-3 text-sm font-bold text-digi mb-2 hover:underline text-right"
                        >
                          همه کالاهای {parents.find((p) => p.id === effectiveHovered)?.title}
                        </button>
                        {childrenOf(effectiveHovered).map((c) => (
                          <button
                            key={c.id}
                            onClick={() => { navigate({ type: "category", categoryId: c.id, title: c.title }); setMegaOpen(false); }}
                            className="text-sm text-foreground/80 hover:text-digi hover:underline py-2 text-right transition-colors"
                          >
                            {c.title}
                            <span className="text-[11px] text-muted-foreground ms-1">({formatPrice(c.productCount || 0)})</span>
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-muted-foreground">روی یک دسته‌بندی نشان کنید…</p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <div className="absolute top-0 right-0 bottom-0 w-80 max-w-[85vw] bg-popover shadow-2xl flex flex-col">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <span className="font-bold text-digi">دیجی‌استور</span>
              <button onClick={() => setMobileOpen(false)} aria-label="بستن">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto custom-scroll py-2">
              <button
                onClick={() => { navigate({ type: "home" }); setMobileOpen(false); }}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
              >
                <Home className="w-4 h-4 text-digi" /> صفحه اصلی
              </button>
              <button
                onClick={() => { navigate({ type: "profile" }); setMobileOpen(false); }}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
              >
                <User className="w-4 h-4 text-digi" /> {user ? "پروفایل من" : "ورود | ثبت‌نام"}
              </button>
              <button
                onClick={() => { navigate({ type: "compare" }); setMobileOpen(false); }}
                className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
              >
                <span className="flex items-center gap-3">
                  <Scale className="w-4 h-4 text-digi" /> مقایسه محصولات
                </span>
                {compareIds.length > 0 && (
                  <span className="min-w-5 h-5 px-1.5 rounded-full digi-gradient text-white text-[10px] font-bold flex items-center justify-center">
                    {formatPrice(compareIds.length)}
                  </span>
                )}
              </button>
              {user?.role === "admin" && (
                <button
                  onClick={() => { navigate({ type: "admin" }); setMobileOpen(false); }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold hover:bg-secondary text-right text-digi"
                >
                  <ShieldCheck className="w-4 h-4" /> پنل مدیریت
                </button>
              )}
              {user?.seller && (
                <button
                  onClick={() => { navigate({ type: "seller-panel" }); setMobileOpen(false); }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-sm font-bold hover:bg-secondary text-right text-emerald-600 dark:text-emerald-400"
                >
                  <Store className="w-4 h-4" /> پنل فروشندگی {user.seller.logo}
                </button>
              )}
              {user && (
                <button
                  onClick={() => { navigate({ type: "chat" }); setMobileOpen(false); }}
                  className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
                >
                  <span className="flex items-center gap-3">
                    <MessageCircle className="w-4 h-4 text-digi" /> پیام‌های من
                  </span>
                  {chatUnread > 0 && (
                    <span className="min-w-5 h-5 px-1.5 rounded-full digi-gradient text-white text-[10px] font-bold flex items-center justify-center">
                      {formatPrice(chatUnread)}
                    </span>
                  )}
                </button>
              )}
              {user && (
                <>
                  <button
                    onClick={() => { navigate({ type: "orders" }); setMobileOpen(false); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
                  >
                    <Package className="w-4 h-4 text-digi" /> سفارش‌های من
                  </button>
                  <button
                    onClick={() => { navigate({ type: "returns" }); setMobileOpen(false); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
                  >
                    <RotateCcw className="w-4 h-4 text-digi" /> مرجوعی‌های من
                  </button>
                  <button
                    onClick={() => { navigate({ type: "wallet" }); setMobileOpen(false); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
                  >
                    <Wallet className="w-4 h-4 text-digi" /> کیف پول من
                  </button>
                  <button
                    onClick={() => { navigate({ type: "loyalty" }); setMobileOpen(false); }}
                    className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
                  >
                    <Award className="w-4 h-4 text-digi" /> باشگاه مشتریان
                  </button>
                  <button
                    onClick={() => { navigate({ type: "gamification" }); setMobileOpen(false); }}
                    className="w-full flex items-center justify-between px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
                  >
                    <span className="flex items-center gap-3">
                      <Trophy className="w-4 h-4 text-amber-500" /> مرکز گیمیفیکیشن
                    </span>
                    {claimable > 0 && (
                      <span className="min-w-5 h-5 px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center">
                        {formatPrice(claimable)}
                      </span>
                    )}
                  </button>
                  <MobileNotificationsList />
                </>
              )}
              <button
                onClick={() => { navigate({ type: "sellers" }); setMobileOpen(false); }}
                className="w-full flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
              >
                <Store className="w-4 h-4 text-digi" /> فروشندگان دیجی‌استور
              </button>
              {/* منوی داینامیک موبایل */}
              {menusLoaded && menus.mobile.length > 0 && (
                <>
                  <p className="px-4 pt-3 pb-1 text-xs text-muted-foreground">دسترسی سریع</p>
                  <div className="flex flex-wrap gap-2 px-4 pb-3">
                    {menus.mobile.map((m) => (
                      <button
                        key={m.id}
                        onClick={() => { menuNavigate(m.url, navigate); setMobileOpen(false); }}
                        className={cn(
                          "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors",
                          m.active
                            ? "border-digi/30 bg-digi/5 text-foreground hover:bg-digi/10"
                            : "border-border text-muted-foreground"
                        )}
                      >
                        {m.image ? (
                          <Image src={m.image} alt={m.label} width={16} height={16} sizes="16px" unoptimized={isRemoteImage(m.image)} className="rounded-full object-cover" />
                        ) : (
                          m.icon && <span>{m.icon}</span>
                        )}
                        {m.label}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p className="px-4 pt-3 pb-1 text-xs text-muted-foreground">دسته‌بندی‌ها</p>
              {parents.map((p) => (
                <div key={p.id} className="border-b border-border/40 last:border-0">
                  <button
                    onClick={() => { navigate({ type: "category", categoryId: p.id, title: p.title }); setMobileOpen(false); }}
                    className="w-full flex items-center gap-2.5 justify-between px-4 py-3 text-sm font-medium hover:bg-secondary text-right"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {p.image ? (
                        <Image src={p.image} alt={p.title} width={28} height={28} sizes="28px" unoptimized={isRemoteImage(p.image)} className="rounded-lg object-cover bg-secondary shrink-0" />
                      ) : p.icon ? (
                        <span>{p.icon}</span>
                      ) : null}
                      <span className="truncate">{p.title}</span>
                    </span>
                    <ChevronLeft className="w-4 h-4 text-muted-foreground shrink-0" />
                  </button>
                  <div className="pb-2">
                    {childrenOf(p.id).map((c) => (
                      <button
                        key={c.id}
                        onClick={() => { navigate({ type: "category", categoryId: c.id, title: c.title }); setMobileOpen(false); }}
                        className="w-full px-4 py-2 pr-8 text-xs text-foreground/70 hover:text-digi text-right block"
                      >
                        {c.title}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

function ZapIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
      <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z" />
    </svg>
  );
}

export function SearchBar() {
  const navigate = useApp((s) => s.navigate);
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!q.trim() || q.trim().length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/products?q=${encodeURIComponent(q.trim())}&perPage=6`);
        const data = await res.json();
        setResults(data.products || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [q]);

  const submit = () => {
    if (!q.trim()) return;
    setOpen(false);
    navigate({ type: "search", q: q.trim() });
  };

  return (
    <div className="flex-1 relative" ref={wrapRef}>
      <div className="relative">
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="جستجوی محصولات، برند و دسته‌بندی…"
          className="w-full h-10 rounded-lg bg-secondary focus:bg-background border border-transparent focus:border-ring px-4 pr-10 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors"
          aria-label="جستجو در دیجی‌استور"
        />
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-muted-foreground" />
      </div>

      {open && q.trim().length >= 2 && (
        <div className="absolute top-full mt-2 inset-x-0 bg-popover border border-border rounded-xl shadow-2xl overflow-hidden z-50">
          {loading ? (
            <div className="p-4 space-y-3">
              {[...Array(3)].map((_, i) => (
                <div key={i} className="flex items-center gap-3">
                  <Skeleton className="w-12 h-12 rounded-lg" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-3.5 w-3/4" />
                    <Skeleton className="h-3 w-1/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : results.length > 0 ? (
            <>
              {results.map((p) => (
                <button
                  key={p.id}
                  onClick={() => { setOpen(false); navigate({ type: "product", productId: p.id }); }}
                  className="w-full flex items-center gap-3 p-2.5 hover:bg-secondary text-right border-b border-border/40 last:border-0"
                >
                  <div className="relative w-12 h-12 shrink-0 rounded-lg overflow-hidden bg-secondary">
                    <Image src={p.images[0]} alt={p.title} fill className="object-contain p-1" unoptimized />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-foreground line-clamp-1">{p.title}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {p.brand} • {p.category?.title}
                    </p>
                  </div>
                  <span className="text-[11px] font-bold text-foreground shrink-0">
                    {formatPrice(p.finalPrice)}
                  </span>
                </button>
              ))}
              <button
                onClick={submit}
                className="w-full p-2.5 text-xs font-medium text-digi hover:bg-digi/5 border-t border-border"
              >
                مشاهده همه نتایج «{q}»
              </button>
            </>
          ) : (
            <p className="p-4 text-sm text-muted-foreground text-center">
              نتیجه‌ای برای «{q}» یافت نشد
            </p>
          )}
        </div>
      )}
    </div>
  );
}
