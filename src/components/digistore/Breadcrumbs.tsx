"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Home } from "lucide-react";
import { useApp } from "@/store/useApp";
import { cn } from "@/lib/utils";

/* ================================================================
   بردکرامب (مسیر راهنما) — در همه نماها به‌جز صفحه اصلی نمایش داده
   می‌شود. ساختار معنایی nav > ol > li با aria برای دسترس‌پذیری و سئو.
   ================================================================ */

interface Crumb {
  /** عنوان نمایشی */
  label: string;
  /** مقصد ناوبری — نبودنش یعنی «صفحه جاری» (غیرکلیک‌شونده) */
  to?: Parameters<ReturnType<typeof useApp.getState>["navigate"]>[0];
}

/** عنوان‌های ثابت هر نما */
const STATIC_TITLES: Record<string, string> = {
  cart: "سبد خرید",
  checkout: "تکمیل خرید",
  "order-success": "ثبت سفارش",
  orders: "سفارش‌های من",
  returns: "مرجوعی‌های من",
  wishlist: "علاقه‌مندی‌ها",
  wallet: "کیف پول من",
  loyalty: "باشگاه مشتریان",
  gamification: "مرکز گیمیفیکیشن",
  compare: "مقایسه محصولات",
  sellers: "فروشندگان دیجی‌استور",
  blog: "مجله دیجی‌استور",
  chat: "پیام‌های من",
  "install-wizard": "نصب و راه‌اندازی CMS",
  profile: "پروفایل من",
};

/** نما‌های حساب کاربری — در بردکرامب زیر «حساب کاربری» قرار می‌گیرند */
const ACCOUNT_VIEWS = new Set(["orders", "returns", "wishlist", "wallet", "profile"]);

export function Breadcrumbs() {
  const view = useApp((s) => s.view);
  const navigate = useApp((s) => s.navigate);
  /* عنوان‌های داینامیک: محصول / پست / فروشنده */
  const [dynamic, setDynamic] = useState<{ parent?: Crumb[]; current?: string }>({});

  /* پارامترهای داینامیک نما */
  const productId = view.type === "product" ? view.productId : undefined;
  const postSlug = view.type === "post" ? view.slug : undefined;
  const sellerSlug = view.type === "seller" ? view.slug : undefined;
  const viewKey = `${productId ?? ""}|${postSlug ?? ""}|${sellerSlug ?? ""}|${view.type}`;

  /* با تعویض نما، عنوان داینامیک در همان رندر ریست می‌شود (الگوی رسمی React — بدون setState داخل effect) */
  const [resetKey, setResetKey] = useState(viewKey);
  if (resetKey !== viewKey) {
    setResetKey(viewKey);
    setDynamic({});
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (productId) {
          const d = await fetch(`/api/products/${productId}`).then((r) => r.json());
          if (cancelled || !d?.product) return;
          setDynamic({
            parent: d.product.category
              ? [{ label: d.product.category.title, to: { type: "category", categoryId: d.product.category.id, title: d.product.category.title } }]
              : [],
            current: d.product.title,
          });
        } else if (postSlug) {
          const d = await fetch(`/api/posts/${encodeURIComponent(postSlug)}`).then((r) => r.json());
          if (cancelled || !d?.post) return;
          setDynamic({
            parent: d.post.category ? [{ label: d.post.category.title, to: { type: "blog" } }] : [],
            current: d.post.title,
          });
        } else if (sellerSlug) {
          const d = await fetch(`/api/sellers?slug=${encodeURIComponent(sellerSlug)}`).then((r) => r.json());
          if (cancelled || !d?.seller) return;
          setDynamic({ current: d.seller.name });
        }
      } catch {
        /* در خطای شبکه، بردکرامب همان عنوان ایستا را نشان می‌دهد */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [productId, postSlug, sellerSlug]);

  if (view.type === "home") return null;

  /* ===== ساخت زنجیره مسیر ===== */
  const crumbs: Crumb[] = [{ label: "خانه", to: { type: "home" } }];

  if (view.type === "category") {
    crumbs.push({ label: view.title || "دسته‌بندی محصولات" });
  } else if (view.type === "search") {
    crumbs.push({ label: `نتایج جستجوی «${view.q}»` });
  } else if (view.type === "product") {
    if (dynamic.parent?.length) crumbs.push(...dynamic.parent);
    crumbs.push({ label: dynamic.current || "جزئیات محصول" });
  } else if (view.type === "post") {
    crumbs.push({ label: "مجله دیجی‌استور", to: { type: "blog" } });
    if (dynamic.parent?.length) crumbs.push(...dynamic.parent);
    crumbs.push({ label: dynamic.current || "مقاله" });
  } else if (view.type === "seller") {
    crumbs.push({ label: "فروشندگان دیجی‌استور", to: { type: "sellers" } });
    crumbs.push({ label: dynamic.current || "فروشگاه" });
  } else if (view.type === "checkout") {
    crumbs.push({ label: "سبد خرید", to: { type: "cart" } });
    crumbs.push({ label: "تکمیل خرید" });
  } else if (view.type === "order-success") {
    crumbs.push({ label: "سبد خرید", to: { type: "cart" } });
    crumbs.push({ label: "ثبت سفارش" });
  } else if (ACCOUNT_VIEWS.has(view.type)) {
    crumbs.push({ label: "حساب کاربری", to: { type: "profile" } });
    if (view.type !== "profile") crumbs.push({ label: STATIC_TITLES[view.type] });
  } else if (view.type === "cart" || view.type === "blog" || STATIC_TITLES[view.type]) {
    crumbs.push({ label: STATIC_TITLES[view.type] });
  }

  const last = crumbs.length - 1;

  return (
    <nav aria-label="مسیر صفحه (بردکرامب)" className="mb-3 sm:mb-4">
      <ol className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs text-muted-foreground min-w-0">
        {crumbs.map((c, i) => (
          <li key={i} className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            {i > 0 && <ChevronLeft className="w-3.5 h-3.5 shrink-0 text-muted-foreground/50" aria-hidden="true" />}
            {i === last ? (
              <span
                aria-current="page"
                title={c.label}
                className="text-foreground font-medium line-clamp-1 min-w-0"
              >
                {c.label}
              </span>
            ) : c.to ? (
              <button
                onClick={() => navigate(c.to!)}
                className={cn(
                  "flex items-center gap-1 hover:text-digi transition-colors min-w-0",
                  i === 0 && "shrink-0"
                )}
              >
                {i === 0 && <Home className="w-3.5 h-3.5" aria-hidden="true" />}
                <span className={cn(i !== 0 && "line-clamp-1 min-w-0 max-w-32 sm:max-w-48")} title={c.label}>
                  {c.label}
                </span>
              </button>
            ) : (
              <span className="line-clamp-1 min-w-0 max-w-32 sm:max-w-48" title={c.label}>
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}
