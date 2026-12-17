"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft, ClipboardList, LayoutDashboard, Loader2, LogOut, Menu, MessageCircle, Moon, Package,
  PanelRightClose, PanelRightOpen, ReceiptText, Settings, ShoppingBag, Store, Sun, X,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { useApp, useAuth } from "@/store/useApp";
import { sellerFetch, useSellerPanel, type SellerSection } from "@/store/useSellerPanel";
import { fa } from "@/lib/persian";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/* ---------- modules ---------- */
import { SellerDashboard } from "./modules/SellerDashboard";
import { SellerProducts } from "./modules/SellerProducts";
import { SellerOrders } from "./modules/SellerOrders";
import { SellerSettlements } from "./modules/SellerSettlements";
import { SellerChatInbox } from "./modules/SellerChat";
import { SellerProfile } from "./modules/SellerProfile";

export interface SellerOverview {
  seller: {
    id: string; name: string; slug: string; logo: string; color: string; description: string;
    rating: number; shipOnTime: number; responseHours: number; commission: number;
    isMarketplace: boolean; active: boolean; phone: string | null; email: string | null;
    city: string | null; bankAccount: string | null; suspendedNote: string | null; createdAt: string;
  };
  owner: { id: string; name: string; phone: string };
  stats: {
    productCount: number; sales30: number; ordersCount: number; pendingSettlement: number;
    paidTotal: number; commissionTotal: number; unreadChats: number;
    salesByDay: { date: string; gross: number }[];
  };
}

const MODULES: Record<SellerSection, { label: string; icon: React.ComponentType<{ className?: string }>; component: React.ComponentType }> = {
  dashboard: { label: "داشبورد", icon: LayoutDashboard, component: SellerDashboard },
  products: { label: "کالاهای من", icon: Package, component: SellerProducts },
  orders: { label: "سفارش‌ها", icon: ShoppingBag, component: SellerOrders },
  settlements: { label: "تسویه حساب", icon: ReceiptText, component: SellerSettlements },
  chat: { label: "چت با خریداران", icon: MessageCircle, component: SellerChatInbox },
  profile: { label: "پروفایل فروشگاه", icon: Settings, component: SellerProfile },
};

export function SellerPanelApp() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useApp((s) => s.navigate);
  const section = useSellerPanel((s) => s.section);
  const setSection = useSellerPanel((s) => s.setSection);
  const sidebarOpen = useSellerPanel((s) => s.sidebarOpen);
  const setSidebarOpen = useSellerPanel((s) => s.setSidebarOpen);
  const [mobileNav, setMobileNav] = useState(false);
  const { theme, setTheme } = useTheme();
  const [overview, setOverview] = useState<SellerOverview | null>(null);
  const [loading, setLoading] = useState(true);

  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);

  const loadOverview = useCallback(async () => {
    if (!user) return;
    try {
      const d = await sellerFetch(user)("/api/seller-panel");
      setOverview(d);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { loadOverview(); }, [loadOverview]);

  /* ---------- گیت: ورود یا فقدان فروشگاه ---------- */
  if (!user) return <SellerGate mode="login" />;
  if (!user.seller) return <SellerGate mode="noseller" />;
  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center bg-neutral-body dark:bg-background" dir="rtl">
        <div className="text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-digi mx-auto" />
          <p className="text-sm text-muted-foreground">در حال بارگذاری پنل فروشندگی…</p>
        </div>
      </div>
    );
  }
  if (!overview) {
    return <SellerGate mode="noseller" />;
  }

  const Active = MODULES[section].component;
  const SectionIcon = MODULES[section].icon;

  /* ---------- فروشگاه غیرفعال: بنر هشدار ولی دسترسی مشاهده ---------- */
  const inactive = !overview.seller.active;

  return (
    <div className="min-h-screen bg-neutral-body dark:bg-background flex" dir="rtl">
      {/* ===== Sidebar (desktop) ===== */}
      <aside
        className={cn(
          "hidden lg:flex flex-col shrink-0 border-s border-border bg-card transition-all duration-300 sticky top-0 h-screen",
          sidebarOpen ? "w-64" : "w-[68px]"
        )}
      >
        <SellerSidebar
          overview={overview}
          section={section}
          onNavigate={(s) => { setSection(s); setMobileNav(false); }}
          collapsed={!sidebarOpen}
          onToggleCollapse={() => setSidebarOpen(!sidebarOpen)}
          onExit={() => navigate({ type: "home" })}
          onLogout={() => { logout(); navigate({ type: "home" }); }}
        />
      </aside>

      {/* ===== Mobile nav ===== */}
      {mobileNav && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileNav(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-card border-e border-border flex flex-col h-full animate-in slide-in-from-right duration-200">
            <SellerSidebar
              overview={overview}
              section={section}
              onNavigate={(s) => { setSection(s); setMobileNav(false); }}
              onExit={() => { setMobileNav(false); navigate({ type: "home" }); }}
              onLogout={() => { logout(); navigate({ type: "home" }); }}
              onMobileClose={() => setMobileNav(false)}
            />
          </aside>
        </div>
      )}

      {/* ===== Main ===== */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* بنر فروشگاه غیرفعال */}
        {inactive && (
          <div className="bg-amber-500/10 border-b border-amber-500/25 px-4 py-2.5 text-center">
            <p className="text-xs font-bold text-amber-600 dark:text-amber-400">
              ⚠️ این فروشگاه توسط مدیر غیرفعال شده است — {overview.seller.suspendedNote || "با پشتیبانی تماس بگیرید"}
              (مشاهده اطلاعات ممکن است اما ثبت/ویرایش کالا مسدود است)
            </p>
          </div>
        )}

        <header className="sticky top-0 z-40 h-14 sm:h-16 bg-card/80 backdrop-blur border-b border-border flex items-center gap-2 sm:gap-3 px-3 sm:px-5">
          <button
            className="lg:hidden p-2 -ms-1 rounded-lg hover:bg-secondary"
            onClick={() => setMobileNav(true)}
            aria-label="منوی پنل فروشندگی"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden sm:grid w-8 h-8 rounded-lg bg-digi/10 text-digi place-items-center shrink-0">
              <SectionIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm sm:text-base truncate">{MODULES[section].label}</h1>
              <p className="hidden md:block text-[11px] text-muted-foreground truncate">
                پنل فروشندگی {overview.seller.logo} {overview.seller.name}
              </p>
            </div>
          </div>
          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 text-xs"
              onClick={() => navigate({ type: "seller", slug: overview.seller.slug })}
            >
              <Store className="w-4 h-4" />
              <span className="hidden sm:inline">مشاهده فروشگاه من</span>
            </Button>
            {mounted && (
              <button
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="p-2 rounded-lg hover:bg-secondary text-foreground"
                aria-label="تغییر حالت روشن و تاریک"
              >
                {theme === "dark" ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
              </button>
            )}
            <span className="flex items-center gap-2 ps-1.5 sm:ps-2 border-s border-border">
              <span
                className="w-8 h-8 rounded-full grid place-items-center text-white shrink-0"
                style={{ backgroundColor: overview.seller.color }}
              >
                {overview.seller.logo}
              </span>
              <span className="hidden md:block text-xs leading-tight">
                <span className="block font-bold max-w-28 truncate">{overview.owner.name}</span>
                <span className="block text-[10px] text-muted-foreground">فروشنده</span>
              </span>
            </span>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1200px] mx-auto p-3 sm:p-5 lg:p-6">
          <Active />
        </main>

        <footer className="border-t border-border bg-card py-3 text-center text-[11px] text-muted-foreground">
          پنل فروشندگان دیجی‌استور — نسخه {fa("1.0.0")}
        </footer>
      </div>
    </div>
  );
}

/* ================= Sidebar ================= */
function SellerSidebar({
  overview, section, onNavigate, collapsed, onToggleCollapse, onExit, onLogout, onMobileClose,
}: {
  overview: SellerOverview;
  section: SellerSection;
  onNavigate: (s: SellerSection) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onExit: () => void;
  onLogout: () => void;
  onMobileClose?: () => void;
}) {
  const unreadChats = overview.stats.unreadChats;
  return (
    <>
      <div className={cn("flex items-center gap-2.5 h-14 sm:h-16 px-4 border-b border-border shrink-0", collapsed && "justify-center px-0")}>
        <span
          className="w-9 h-9 rounded-xl grid place-items-center shrink-0 text-lg"
          style={{ backgroundColor: `${overview.seller.color}20` }}
        >
          {overview.seller.logo}
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block font-extrabold text-sm truncate">{overview.seller.name}</span>
            <span className="block text-[10px] text-digi font-bold">پنل فروشندگی</span>
          </span>
        )}
        {onMobileClose && (
          <button className="ms-auto p-1.5 rounded-lg hover:bg-secondary" onClick={onMobileClose} aria-label="بستن">
            <X className="w-4.5 h-4.5" />
          </button>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1.5 admin-scroll">
        {(Object.keys(MODULES) as SellerSection[]).map((key) => {
          const m = MODULES[key];
          const active = section === key;
          return (
            <button
              key={key}
              onClick={() => onNavigate(key)}
              title={collapsed ? m.label : undefined}
              className={cn(
                "w-full flex items-center gap-2.5 rounded-lg px-2.5 h-10 text-sm transition-colors",
                collapsed && "justify-center px-0",
                active ? "digi-gradient text-white font-bold shadow-sm" : "text-foreground hover:bg-secondary"
              )}
            >
              <m.icon className={cn("w-4.5 h-4.5 shrink-0", active ? "text-white" : "text-muted-foreground")} />
              {!collapsed && <span className="truncate">{m.label}</span>}
              {!collapsed && key === "chat" && unreadChats > 0 && (
                <span className={cn(
                  "ms-auto min-w-5 h-5 px-1 rounded-full text-[10px] font-bold grid place-items-center",
                  active ? "bg-white/25 text-white" : "digi-gradient text-white"
                )}>
                  {fa(unreadChats)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-border p-3 space-y-1 shrink-0">
        {!collapsed && (
          <button
            onClick={onExit}
            className="w-full flex items-center gap-2.5 rounded-lg px-2.5 h-10 text-sm text-foreground hover:bg-secondary transition-colors"
          >
            <Store className="w-4.5 h-4.5 text-muted-foreground" />
            مشاهده فروشگاه
          </button>
        )}
        <button
          onClick={onLogout}
          className={cn(
            "w-full flex items-center gap-2.5 rounded-lg px-2.5 h-10 text-sm text-digi hover:bg-digi/10 transition-colors",
            collapsed && "justify-center px-0"
          )}
          title={collapsed ? "خروج از حساب" : undefined}
        >
          <LogOut className="w-4.5 h-4.5 shrink-0" />
          {!collapsed && "خروج از حساب"}
        </button>
        {onToggleCollapse && (
          <button
            onClick={onToggleCollapse}
            className={cn(
              "w-full hidden lg:flex items-center gap-2.5 rounded-lg px-2.5 h-9 text-xs text-muted-foreground hover:bg-secondary transition-colors",
              collapsed && "justify-center px-0"
            )}
          >
            {collapsed ? <PanelRightOpen className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
            {!collapsed && "جمع کردن منو"}
          </button>
        )}
      </div>
    </>
  );
}

/* ================= Gate ================= */
function SellerGate({ mode }: { mode: "login" | "noseller" }) {
  const login = useAuth((s) => s.login);
  const navigate = useApp((s) => s.navigate);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!phone || !password) return setError("شماره موبایل و رمز عبور را وارد کنید");
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "login", phone, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "خطا در ورود");
      if (!data.user.seller) throw new Error("این حساب به فروشگاهی متصل نیست");
      login(data.user, data.accessToken ? { accessToken: data.accessToken, refreshToken: data.refreshToken, expiresIn: data.expiresIn } : undefined);
      toast.success(`خوش آمدید، ${data.user.seller.name}`);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-neutral-body dark:bg-background grid place-items-center p-4" dir="rtl">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <span className="inline-grid w-14 h-14 rounded-2xl digi-gradient place-items-center mb-3 shadow-lg shadow-digi/25">
            <Store className="w-7 h-7 text-white" />
          </span>
          <h1 className="text-xl font-extrabold">پنل فروشندگان دیجی‌استور</h1>
          <p className="text-sm text-muted-foreground mt-1">
            {mode === "noseller" ? "حساب شما به فروشگاهی متصل نیست" : "مدیریت کالا، سفارش و تسویه فروشگاه شما"}
          </p>
        </div>

        {mode === "noseller" ? (
          <div className="rounded-2xl border border-border bg-card p-5 text-center space-y-4 shadow-sm">
            <p className="text-xs leading-6 text-muted-foreground">
              برای دسترسی به پنل فروشندگی، ابتدا درخواست فروشندگی ثبت کنید و پس از تأیید مدیر،
              فروشگاه شما فعال خواهد شد.
            </p>
            <div className="flex flex-col gap-2">
              <Button onClick={() => navigate({ type: "sellers" })} className="digi-gradient text-white hover:opacity-90">
                ثبت درخواست فروشندگی
              </Button>
              <Button variant="outline" onClick={() => navigate({ type: "home" })} className="gap-1">
                <ChevronLeft className="w-4 h-4" /> بازگشت به فروشگاه
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-sm">
            {error && (
              <p className="text-xs text-digi bg-digi/10 border border-digi/20 rounded-lg px-3 py-2 leading-5">{error}</p>
            )}
            <div className="space-y-1.5">
              <Label>شماره موبایل فروشنده</Label>
              <Input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="09xxxxxxxxx" className="text-center" />
            </div>
            <div className="space-y-1.5">
              <Label>رمز عبور</Label>
              <Input dir="ltr" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" className="text-center" />
            </div>
            <Button type="submit" disabled={loading} className="w-full gap-1.5">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ClipboardList className="w-4 h-4" />}
              ورود به پنل فروشندگی
            </Button>
            {/* حساب آزمایشی — فقط در Development؛ در Production هرگز نمایش داده نمی‌شود */}
            {process.env.NODE_ENV !== "production" && (
              <div className="rounded-lg bg-digi-light dark:bg-digi/10 border border-digi/15 px-3 py-2.5 text-[11px] leading-5 text-digi-dark dark:text-digi">
                <b>حساب آزمایشی فروشنده:</b>
                <span dir="ltr" className="block font-mono">09121112222 / vendor1234</span>
                <span className="block">(فروشگاه 🎧 گجت پرو)</span>
              </div>
            )}
            <div className="text-center">
              <button type="button" onClick={() => setAuthOpen(true)} className="text-[11px] text-muted-foreground hover:text-digi">
                حساب کاربری معمولی دارید؟ ورود/ثبت‌نام
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
