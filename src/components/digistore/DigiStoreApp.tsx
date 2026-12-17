"use client";

import { useEffect, useState } from "react";
import { useApp } from "@/store/useApp";
import { urlToView } from "@/lib/routes";
import type { Category, Product } from "@/lib/types";
import { Header } from "@/components/digistore/Header";
import { Breadcrumbs } from "@/components/digistore/Breadcrumbs";
import { SeoHead } from "@/components/digistore/SeoHead";
import { ProfileView } from "@/components/digistore/ProfileView";
import { HomeView } from "@/components/digistore/HomeView";
import { CategoryView } from "@/components/digistore/CategoryView";
import { ProductView } from "@/components/digistore/ProductView";
import { CartView } from "@/components/digistore/CartView";
import { CheckoutView, OrderSuccessView } from "@/components/digistore/CheckoutView";
import { OrdersView, WishlistView } from "@/components/digistore/UserViews";
import { ReturnsView } from "@/components/digistore/ReturnsView";
import { SellersView, SellerView } from "@/components/digistore/SellersView";
import { BlogView } from "@/components/digistore/BlogView";
import { PostView } from "@/components/digistore/PostView";
import { InstallWizard } from "@/components/digistore/InstallWizard";
import { ChatView } from "@/components/digistore/ChatView";
import { WalletView } from "@/components/digistore/WalletView";
import { LoyaltyView } from "@/components/digistore/LoyaltyView";
import { GamificationHub } from "@/components/digistore/GamificationHub";
import { GamifyToasts } from "@/components/digistore/GamifyToasts";
import { CompareView } from "@/components/digistore/CompareView";
import { CartDrawer } from "@/components/digistore/CartDrawer";
import { AuthDialog } from "@/components/digistore/AuthDialog";
import { Footer } from "@/components/digistore/Footer";
import { AdminApp } from "@/components/admin/AdminApp";
import { SellerPanelApp } from "@/components/seller/SellerPanelApp";
import { PageView } from "@/components/digistore/PageView";
import { useAuth } from "@/store/useApp";
import { useRealtime } from "@/store/useRealtime";

/* Phase 7.2 — گارد سمت کلاینت ویزارد نصب:
   در بیلد production پیش‌فرض بسته است (INSTALL_ENABLED=true یا
   NEXT_PUBLIC_INSTALL_ENABLED=true برای باز کردن صریح).
   گارد اصلی سمت سرور است (404)؛ این فقط ناوبری نرم SPA را می‌بندد. */
function InstallWizardGate() {
  const enabled =
    process.env.NEXT_PUBLIC_INSTALL_ENABLED === "true" ||
    process.env.NODE_ENV !== "production";
  if (!enabled) {
    return (
      <div className="container mx-auto px-4 py-24 text-center">
        <h1 className="text-2xl font-bold">۴۰۴ — صفحه پیدا نشد</h1>
        <p className="mt-3 text-muted-foreground">این صفحه در این محیط فعال نیست.</p>
      </div>
    );
  }
  return <InstallWizard />;
}

export default function DigiStoreApp() {
  const view = useApp((s) => s.view);
  const setSpaActive = useApp((s) => s.setSpaActive);
  const [categories, setCategories] = useState<Category[]>([]);
  const [homeData, setHomeData] = useState<{
    amazing: Product[];
    bestSellers: Product[];
    mostViewed: Product[];
    newest: Product[];
    all: Product[];
  }>({ amazing: [], bestSellers: [], mostViewed: [], newest: [], all: [] });
  /* چیدمان خانه از صفحه‌ساز (سند v2 یا آرایه v1 — مهاجرت خودکار) */
  const [homeBlocks, setHomeBlocks] = useState<unknown>(null);

  /* ===== Phase 5 — این کامپوننت یعنی SPA فعال است =====
     navigate() در این حالت با pushState کار می‌کند؛ در صفحات سروری
     (بدون DigiStoreApp) ناوبری کامل انجام می‌شود. */
  useEffect(() => {
    setSpaActive(true);
    return () => setSpaActive(false);
  }, [setSpaActive]);

  /* ===== بارگذاری مستقیم URL عمیق (deep-link) — بعد از mount تا hydration بشکند نشود ===== */
  useEffect(() => {
    const v = urlToView(window.location.pathname, window.location.search);
    if (v && v.type !== "home") {
      useApp.setState({ view: v });
    }
  }, []);

  /* اتصال Realtime (WebSocket با JWT) — هر زمان کاربر وارد باشد، در همه نماها فعال */
  const authUser = useAuth((s) => s.user);
  useEffect(() => {
    if (authUser) {
      useRealtime.getState().connect();
    } else {
      useRealtime.getState().disconnect();
    }
  }, [authUser?.id]);

  useEffect(() => {
    if (view.type === "admin" || view.type === "seller-panel") return; // پنل‌ها خط لوله داده خودشان را دارند
    fetch("/api/categories")
      .then((r) => r.json())
      .then(setCategories)
      .catch(() => setCategories([]));

    /* چیدمان خانه از صفحه‌ساز (پلاگین) */
    fetch("/api/pages/home")
      .then((r) => r.json())
      .then((d) => setHomeBlocks(d.page?.blocks ?? null))
      .catch(() => setHomeBlocks(null));

    const fetchProducts = (params: string) =>
      fetch(`/api/products?${params}`)
        .then((r) => r.json())
        .then((d) => d.products || [])
        .catch(() => []);

    Promise.all([
      fetchProducts("amazing=true&perPage=12"),
      fetchProducts("sort=bestselling&perPage=12"),
      fetchProducts("sort=viewed&perPage=12"),
      fetchProducts("sort=newest&perPage=12"),
      fetchProducts("perPage=48"),
    ]).then(([amazing, best, viewed, newest, all]) => {
      setHomeData({ amazing, bestSellers: best, mostViewed: viewed, newest, all });
    });
  }, [view.type]);

  // Admin panel renders as a standalone full-screen workspace
  if (view.type === "admin") return <AdminApp />;

  // پنل فروشندگی — فضای کاری مستقل فروشنده
  if (view.type === "seller-panel") return <SellerPanelApp />;

  return (
    <div className="min-h-screen flex flex-col bg-neutral-body dark:bg-background">
      <SeoHead />
      <Header categories={categories} />
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-2.5 sm:px-4 py-4 sm:py-5">
        {/* h1 معنایی صفحه اصلی — در بقیه نماها h1 خود همان صفحه است */}
        {view.type === "home" && (
          <h1 className="sr-only">دیجی‌استور — فروشگاه اینترنتی خرید آنلاین کالای اصل</h1>
        )}
        <Breadcrumbs />
        {view.type === "home" && (
          <HomeView
            categories={categories}
            amazingProducts={homeData.amazing}
            bestSellers={homeData.bestSellers}
            mostViewed={homeData.mostViewed}
            newest={homeData.newest}
            allProducts={homeData.all}
            blocks={homeBlocks}
          />
        )}
        {view.type === "category" && (
          <CategoryView categoryId={view.categoryId} title={view.title} />
        )}
        {view.type === "search" && (
          <CategoryView categoryId="" search={view.q} />
        )}
        {view.type === "product" && <ProductView productId={view.productId} />}
        {view.type === "cart" && <CartView />}
        {view.type === "checkout" && <CheckoutView />}
        {view.type === "order-success" && <OrderSuccessView orderId={view.orderId} />}
        {view.type === "orders" && <OrdersView />}
        {view.type === "returns" && <ReturnsView />}
        {view.type === "wishlist" && <WishlistView />}
        {view.type === "wallet" && <WalletView />}
        {view.type === "loyalty" && <LoyaltyView />}
        {view.type === "gamification" && <GamificationHub />}
        {view.type === "compare" && <CompareView />}
        {view.type === "sellers" && <SellersView />}
        {view.type === "seller" && <SellerView slug={view.slug} />}
        {view.type === "profile" && <ProfileView />}
        {view.type === "blog" && <BlogView />}
        {view.type === "post" && <PostView slug={view.slug} />}
        {/* Phase 7.2 — ویزارد نصب در production به‌صورت پیش‌فرض بسته است
            (server-side 404؛ این گارد مسیر ناوبری نرم SPA را می‌بندد) */}
        {view.type === "install-wizard" && <InstallWizardGate />}
        {view.type === "chat" && <ChatView />}
        {view.type === "page" && <PageView key={view.slug} slug={view.slug} />}
      </main>
      <Footer />
      <CartDrawer />
      <AuthDialog />
      <GamifyToasts />
    </div>
  );
}
