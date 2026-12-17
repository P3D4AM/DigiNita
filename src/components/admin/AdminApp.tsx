"use client";

import { useEffect, useState } from "react";
import {
  BarChart3, BadgePercent, Bell, ChevronLeft, Code2, Crown, Gauge, Images, Layers, LayoutDashboard, LayoutTemplate, Loader2, LogOut, Menu as MenuIcon, Moon, Newspaper, Package,
  CreditCard, PanelRightClose, PanelRightOpen, RotateCcw, Settings, ShieldCheck, ShoppingCart, Store, Sun, Target, Trophy, Vote, Wallet,
  Truck, MessageSquare, FolderTree, Users, X, MessageCircleQuestion, Webhook,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { useApp, useAuth } from "@/store/useApp";
import { useAdmin, type AdminSection } from "@/store/useAdmin";
import { useRealtime } from "@/store/useRealtime";
import { fa } from "@/lib/persian";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

/* ---------- module registry (modular architecture) ---------- */
import { DashboardModule } from "@/components/admin/modules/DashboardModule";
import { AnalyticsModule } from "@/components/admin/modules/AnalyticsModule";
import { ProductsModule } from "@/components/admin/modules/ProductsModule";
import { OrdersModule } from "@/components/admin/modules/OrdersModule";
import { ReturnsModule } from "@/components/admin/modules/ReturnsModule";
import { ShippingModule } from "@/components/admin/modules/ShippingModule";
import { MarketplaceModule } from "@/components/admin/modules/MarketplaceModule";
import { CategoriesModule } from "@/components/admin/modules/CategoriesModule";
import { CommentsModule } from "@/components/admin/modules/CommentsModule";
import { QuestionsModule } from "@/components/admin/modules/QuestionsModule";
import { CouponsModule } from "@/components/admin/modules/CouponsModule";
import { UsersModule } from "@/components/admin/modules/UsersModule";
import { WalletModule } from "@/components/admin/modules/WalletModule";
import { PaymentsModule } from "@/components/admin/modules/PaymentsModule";
import { LoyaltyModule } from "@/components/admin/modules/LoyaltyModule";
import { GamificationModule } from "@/components/admin/modules/GamificationModule";
import { PollsModule } from "@/components/admin/modules/PollsModule";
import { NotificationsModule } from "@/components/admin/modules/NotificationsModule";
import { SettingsModule } from "@/components/admin/modules/SettingsModule";
import { MenusModule } from "@/components/admin/modules/MenusModule";
import { PageBuilderModule } from "@/components/admin/modules/PageBuilderModule";
import { OptimizerModule } from "@/components/admin/modules/OptimizerModule";
import { SeoModule } from "@/components/admin/modules/SeoModule";
import { MediaModule } from "@/components/admin/modules/MediaModule";
import { BlogModule } from "@/components/admin/modules/BlogModule";
import { WebhooksModule } from "@/components/admin/modules/WebhooksModule";
import { QueueModule } from "@/components/admin/modules/QueueModule";
import { ApiPlatformModule } from "@/components/admin/modules/ApiPlatformModule";

const MODULES: Record<AdminSection, { label: string; icon: React.ComponentType<{ className?: string }>; component: React.ComponentType }> = {
  dashboard: { label: "داشبورد", icon: LayoutDashboard, component: DashboardModule },
  analytics: { label: "تحلیل و گزارش", icon: BarChart3, component: AnalyticsModule },
  products: { label: "محصولات", icon: Package, component: ProductsModule },
  orders: { label: "سفارش‌ها", icon: ShoppingCart, component: OrdersModule },
  payments: { label: "پرداخت‌ها", icon: CreditCard, component: PaymentsModule },
  returns: { label: "مرجوعی‌ها", icon: RotateCcw, component: ReturnsModule },
  shipping: { label: "حمل و نقل", icon: Truck, component: ShippingModule },
  marketplace: { label: "فروشندگان", icon: Store, component: MarketplaceModule },
  categories: { label: "دسته‌بندی‌ها", icon: FolderTree, component: CategoriesModule },
  comments: { label: "نظرات", icon: MessageSquare, component: CommentsModule },
  questions: { label: "پرسش و پاسخ", icon: MessageCircleQuestion, component: QuestionsModule },
  coupons: { label: "کدهای تخفیف", icon: BadgePercent, component: CouponsModule },
  menus: { label: "منوهای سایت", icon: MenuIcon, component: MenusModule },
  media: { label: "کتابخانه تصاویر", icon: Images, component: MediaModule },
  pagebuilder: { label: "صفحه‌ساز", icon: LayoutTemplate, component: PageBuilderModule },
  optimizer: { label: "بهینه‌سازی خودکار", icon: Gauge, component: OptimizerModule },
  seo: { label: "سئو (Yoast)", icon: Target, component: SeoModule },
  blog: { label: "بلاگ و محتوا", icon: Newspaper, component: BlogModule },
  users: { label: "کاربران", icon: Users, component: UsersModule },
  wallet: { label: "کیف پول", icon: Wallet, component: WalletModule },
  loyalty: { label: "باشگاه مشتریان", icon: Crown, component: LoyaltyModule },
  gamification: { label: "گیمیفیکیشن", icon: Trophy, component: GamificationModule },
  polls: { label: "نظرسنجی‌ها", icon: Vote, component: PollsModule },
  notifications: { label: "اطلاع‌رسانی", icon: Bell, component: NotificationsModule },
  webhooks: { label: "وب‌هوک‌ها", icon: Webhook, component: WebhooksModule },
  queue: { label: "صف پردازش", icon: Layers, component: QueueModule },
  api: { label: "API و توسعه‌دهندگان", icon: Code2, component: ApiPlatformModule },
  settings: { label: "تنظیمات", icon: Settings, component: SettingsModule },
};

const NAV_GROUPS: { title: string; items: AdminSection[] }[] = [
  { title: "تحلیل", items: ["dashboard", "analytics"] },
  { title: "مدیریت فروشگاه", items: ["products", "orders", "payments", "returns", "shipping", "marketplace", "categories", "comments", "questions", "coupons", "polls", "users"] },
  { title: "محتوا و ظاهر", items: ["blog", "menus", "media", "pagebuilder", "seo"] },
  { title: "مالی و مشتریان", items: ["wallet", "loyalty", "gamification"] },
  { title: "سیستم و پلتفرم", items: ["notifications", "webhooks", "queue", "optimizer", "api", "settings"] },
];

export function AdminApp() {
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useApp((s) => s.navigate);
  const section = useAdmin((s) => s.section);
  const setSection = useAdmin((s) => s.setSection);
  const sidebarOpen = useAdmin((s) => s.sidebarOpen);
  const setSidebarOpen = useAdmin((s) => s.setSidebarOpen);
  const refresh = useAdmin((s) => s.refresh);
  const [mobileNav, setMobileNav] = useState(false);
  const { theme, setTheme } = useTheme();

  /* کانال بلادرنگ مدیر — سفارش جدید و رویدادهای زنده از طریق WebSocket (JWT) */
  const wsConnected = useRealtime((s) => s.connected);
  const online = useRealtime((s) => s.online);
  useEffect(() => {
    if (!user) return;
    const realtime = useRealtime.getState();
    realtime.connect();
    const unsubOrder = realtime.subscribe("order:created", (d: any) => {
      toast.success(`🛒 سفارش جدید ثبت شد — ${d?.orderShortId || ""}`, {
        description: d?.customerName ? `خریدار: ${d.customerName}` : undefined,
      });
      refresh();
    });
    return unsubOrder;
  }, [user?.id, refresh]);

  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const isAdmin = !!user && user.role === "admin";

  if (!isAdmin) return <AdminGate />;

  const Active = MODULES[section].component;
  const SectionIcon = MODULES[section].icon;

  return (
    <div className="min-h-screen bg-neutral-body dark:bg-background flex" dir="rtl">
      {/* ===== Sidebar (desktop) ===== */}
      <aside
        className={cn(
          "hidden lg:flex flex-col shrink-0 border-s border-border bg-card transition-all duration-300 sticky top-0 h-screen",
          sidebarOpen ? "w-64" : "w-[68px]"
        )}
      >
        <SidebarContent
          section={section}
          onNavigate={(s) => { setSection(s); setMobileNav(false); }}
          collapsed={!sidebarOpen}
          onToggleCollapse={() => setSidebarOpen(!sidebarOpen)}
          onExit={() => navigate({ type: "home" })}
          onLogout={() => { logout(); navigate({ type: "home" }); }}
          adminName={user!.name}
        />
      </aside>

      {/* ===== Mobile nav overlay ===== */}
      {mobileNav && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div className="absolute inset-0 bg-black/50" onClick={() => setMobileNav(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-card border-e border-border flex flex-col h-full animate-in slide-in-from-right duration-200">
            <SidebarContent
              section={section}
              onNavigate={(s) => { setSection(s); setMobileNav(false); }}
              onExit={() => { setMobileNav(false); navigate({ type: "home" }); }}
              onLogout={() => { logout(); navigate({ type: "home" }); }}
              adminName={user!.name}
              onMobileClose={() => setMobileNav(false)}
            />
          </aside>
        </div>
      )}

      {/* ===== Main ===== */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* topbar */}
        <header className="sticky top-0 z-40 h-14 sm:h-16 bg-card/80 backdrop-blur border-b border-border flex items-center gap-2 sm:gap-3 px-3 sm:px-5">
          <button
            className="lg:hidden p-2 -ms-1 rounded-lg hover:bg-secondary"
            onClick={() => setMobileNav(true)}
            aria-label="منوی مدیریت"
          >
            <MenuIcon className="w-5 h-5" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="hidden sm:grid w-8 h-8 rounded-lg bg-digi/10 text-digi place-items-center shrink-0">
              <SectionIcon className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h1 className="font-extrabold text-sm sm:text-base truncate">{MODULES[section].label}</h1>
              <p className="hidden md:block text-[11px] text-muted-foreground">پنل مدیریت دیجی‌استور</p>
            </div>
          </div>

          <div className="ms-auto flex items-center gap-1.5 sm:gap-2">
            {/* وضعیت اتصال بلادرنگ — WebSocket با JWT */}
            <span
              className={cn(
                "hidden sm:flex items-center gap-1.5 h-9 px-2.5 rounded-full border text-[11px] font-bold",
                wsConnected
                  ? "border-green-500/40 bg-green-500/10 text-green-600 dark:text-green-400"
                  : "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
              )}
              title={wsConnected ? `WebSocket متصل — ${online} کاربر آنلاین` : "اتصال بلادرنگ قطع — حالت fallback"}
            >
              <span className={cn("w-1.5 h-1.5 rounded-full", wsConnected ? "bg-green-500 animate-pulse" : "bg-amber-500")} />
              {wsConnected ? "زنده" : "آفلاین"}
            </span>

            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 text-xs"
              onClick={() => navigate({ type: "home" })}
            >
              <Store className="w-4 h-4" />
              <span className="hidden sm:inline">بازگشت به فروشگاه</span>
              <ChevronLeft className="w-3.5 h-3.5" />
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
              <span className="w-8 h-8 rounded-full digi-gradient grid place-items-center text-white shrink-0">
                <ShieldCheck className="w-4 h-4" />
              </span>
              <span className="hidden md:block text-xs leading-tight">
                <span className="block font-bold max-w-28 truncate">{user!.name}</span>
                <span className="block text-[10px] text-muted-foreground">مدیر سیستم</span>
              </span>
            </span>
          </div>
        </header>

        {/* content */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto p-3 sm:p-5 lg:p-6">
          <Active />
        </main>

        <footer className="border-t border-border bg-card py-3 text-center text-[11px] text-muted-foreground">
          پنل مدیریت دیجی‌استور — نسخه {fa("2.0.0")} — همه حقوق محفوظ است
        </footer>
      </div>
    </div>
  );
}

/* ================= Sidebar ================= */
function SidebarContent({
  section, onNavigate, collapsed, onToggleCollapse, onExit, onLogout, adminName, onMobileClose,
}: {
  section: AdminSection;
  onNavigate: (s: AdminSection) => void;
  collapsed?: boolean;
  onToggleCollapse?: () => void;
  onExit: () => void;
  onLogout: () => void;
  adminName: string;
  onMobileClose?: () => void;
}) {
  return (
    <>
      {/* logo */}
      <div className={cn("flex items-center gap-2.5 h-14 sm:h-16 px-4 border-b border-border shrink-0", collapsed && "justify-center px-0")}>
        <span className="w-9 h-9 rounded-xl digi-gradient grid place-items-center shrink-0">
          <ShieldCheck className="w-5 h-5 text-white" />
        </span>
        {!collapsed && (
          <span className="min-w-0">
            <span className="block font-extrabold text-sm">پنل مدیریت</span>
            <span className="block text-[10px] text-digi font-bold">دیجی‌استور</span>
          </span>
        )}
        {onMobileClose && (
          <button className="ms-auto p-1.5 rounded-lg hover:bg-secondary" onClick={onMobileClose} aria-label="بستن">
            <X className="w-4.5 h-4.5" />
          </button>
        )}
      </div>

      {/* nav */}
      <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5 admin-scroll">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            {!collapsed && (
              <h4 className="text-[10px] font-bold text-muted-foreground px-2.5 mb-2 tracking-wide">{group.title}</h4>
            )}
            <ul className="space-y-1">
              {group.items.map((key) => {
                const m = MODULES[key];
                const active = section === key;
                return (
                  <li key={key}>
                    <button
                      onClick={() => onNavigate(key)}
                      title={collapsed ? m.label : undefined}
                      className={cn(
                        "w-full flex items-center gap-2.5 rounded-lg px-2.5 h-10 text-sm transition-colors",
                        collapsed && "justify-center px-0",
                        active
                          ? "bg-digi text-white font-bold shadow-sm"
                          : "text-foreground hover:bg-secondary"
                      )}
                    >
                      <m.icon className={cn("w-4.5 h-4.5 shrink-0", active ? "text-white" : "text-muted-foreground")} />
                      {!collapsed && <span className="truncate">{m.label}</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* footer */}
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
          {!collapsed && <span>خروج ({adminName.split(" ")[0]})</span>}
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

/* ================= Admin Gate (login) ================= */
function AdminGate() {
  const login = useAuth((s) => s.login);
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const navigate = useApp((s) => s.navigate);
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    // logged-in but not admin → message
    if (user && user.role !== "admin") {
      setError("حساب شما نقش مدیر ندارد. با حساب مدیر وارد شوید.");
    }
  }, [user]);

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
      if (data.user.role !== "admin") {
        throw new Error("این حساب مجوز مدیریت ندارد");
      }
      login(data.user, data.accessToken ? { accessToken: data.accessToken, refreshToken: data.refreshToken, expiresIn: data.expiresIn } : undefined);
      toast.success("خوش آمدید، مدیر دیجی‌استور");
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
            <ShieldCheck className="w-7 h-7 text-white" />
          </span>
          <h1 className="text-xl font-extrabold">پنل مدیریت دیجی‌استور</h1>
          <p className="text-sm text-muted-foreground mt-1">برای ادامه، با حساب مدیر وارد شوید</p>
        </div>

        <form onSubmit={submit} className="rounded-2xl border border-border bg-card p-5 sm:p-6 space-y-4 shadow-sm">
          {error && (
            <p className="text-xs text-digi bg-digi/10 border border-digi/20 rounded-lg px-3 py-2 leading-5">{error}</p>
          )}

          <div className="space-y-1.5">
            <Label>شماره موبایل مدیر</Label>
            <Input
              dir="ltr"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="09xxxxxxxxx"
              className="text-center"
            />
          </div>
          <div className="space-y-1.5">
            <Label>رمز عبور</Label>
            <Input
              dir="ltr"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="text-center"
            />
          </div>

          <Button type="submit" disabled={loading} className="w-full gap-1.5">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
            ورود به پنل مدیریت
          </Button>

          {/* حساب آزمایشی — فقط در Development؛ در Production هرگز نمایش داده نمی‌شود */}
          {process.env.NODE_ENV !== "production" && (
            <div className="rounded-lg bg-digi-light dark:bg-digi/10 border border-digi/15 px-3 py-2.5 text-[11px] leading-5 text-digi-dark dark:text-digi">
              <b>حساب مدیر پیش‌فرضی وجود ندارد.</b>
              <span dir="ltr" className="block font-mono">ADMIN_PHONE / ADMIN_PASSWORD → scripts/seed-admin.ts</span>
            </div>
          )}
        </form>

        <div className="text-center mt-5">
          <button
            onClick={() => navigate({ type: "home" })}
            className="text-sm text-muted-foreground hover:text-digi inline-flex items-center gap-1 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" /> بازگشت به فروشگاه
          </button>
        </div>
      </div>
    </div>
  );
}
