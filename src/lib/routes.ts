/* ================================================================
   نگاشت URL ↔ نما (View) — قلب سئوی دیجی‌استور
   هر نمای SPA یک URL واقعی دارد تا:
   • موتورهای جستجو هر صفحه را ایندکس کنند
   • لینک‌دهی و اشتراک‌گذاری عمیق کار کند
   • canonical و sitemap معنا پیدا کنند
   ================================================================ */

export type View =
  | { type: "home" }
  | { type: "category"; categoryId: string; title?: string }
  | { type: "search"; q: string }
  | { type: "product"; productId: string }
  | { type: "cart" }
  | { type: "checkout" }
  | { type: "order-success"; orderId: string }
  | { type: "orders" }
  | { type: "returns" }
  | { type: "wishlist" }
  | { type: "compare" }
  | { type: "wallet" }
  | { type: "loyalty" }
  | { type: "gamification" }
  | { type: "sellers" }
  | { type: "seller"; slug: string }
  | { type: "profile" }
  | { type: "blog" }
  | { type: "post"; slug: string }
  | { type: "install-wizard" }
  | { type: "chat" }
  | { type: "page"; slug: string }
  | { type: "seller-panel" }
  | { type: "admin" };

/** نمای هر مسیر → URL (relative) */
export function viewToUrl(v: View): string {
  switch (v.type) {
    case "home": return "/";
    case "category": return `/category/${encodeURIComponent(v.categoryId)}`;
    case "search": return `/search?q=${encodeURIComponent(v.q)}`;
    case "product": return `/product/${encodeURIComponent(v.productId)}`;
    case "cart": return "/cart";
    case "checkout": return "/checkout";
    case "order-success": return `/order-success/${encodeURIComponent(v.orderId)}`;
    case "orders": return "/orders";
    case "returns": return "/returns";
    case "wishlist": return "/wishlist";
    case "compare": return "/compare";
    case "wallet": return "/wallet";
    case "loyalty": return "/loyalty";
    case "gamification": return "/gamification";
    case "sellers": return "/sellers";
    case "seller": return `/seller/${encodeURIComponent(v.slug)}`;
    case "profile": return "/profile";
    case "blog": return "/blog";
    case "post": return `/post/${encodeURIComponent(v.slug)}`;
    case "install-wizard": return "/install";
    case "chat": return "/chat";
    case "page": return `/p/${encodeURIComponent(v.slug)}`;
    case "seller-panel": return "/seller-panel";
    case "admin": return "/admin";
    default: return "/";
  }
}

/** URL جاری → نمای معادل (null یعنی مسیر ناشناخته → خانه) */
export function urlToView(pathname: string, search: string): View | null {
  const q = new URLSearchParams(search);
  const parts = decodeURI(pathname).split("/").filter(Boolean);
  if (parts.length === 0) return { type: "home" };
  const [head, second] = parts;
  switch (head) {
    case "category": return second ? { type: "category", categoryId: second } : null;
    case "search": return { type: "search", q: q.get("q") || "" };
    case "product": return second ? { type: "product", productId: second } : null;
    case "cart": return parts.length === 1 ? { type: "cart" } : null;
    case "checkout": return parts.length === 1 ? { type: "checkout" } : null;
    case "order-success": return second ? { type: "order-success", orderId: second } : null;
    case "orders": return parts.length === 1 ? { type: "orders" } : null;
    case "returns": return parts.length === 1 ? { type: "returns" } : null;
    case "wishlist": return parts.length === 1 ? { type: "wishlist" } : null;
    case "compare": return parts.length === 1 ? { type: "compare" } : null;
    case "wallet": return parts.length === 1 ? { type: "wallet" } : null;
    case "loyalty": return parts.length === 1 ? { type: "loyalty" } : null;
    case "gamification": return parts.length === 1 ? { type: "gamification" } : null;
    case "sellers": return parts.length === 1 ? { type: "sellers" } : null;
    case "seller": return second ? { type: "seller", slug: second } : null;
    case "profile": return parts.length === 1 ? { type: "profile" } : null;
    case "blog": return parts.length === 1 ? { type: "blog" } : null;
    case "post": return second ? { type: "post", slug: second } : null;
    case "install": return parts.length === 1 ? { type: "install-wizard" } : null;
    case "chat": return parts.length === 1 ? { type: "chat" } : null;
    case "p": return second ? { type: "page", slug: second } : null;
    case "seller-panel": return parts.length === 1 ? { type: "seller-panel" } : null;
    case "admin": return parts.length === 1 ? { type: "admin" } : null;
    default: return null;
  }
}

/** نما‌های خصوصی — نباید ایندکس شوند (noindex) */
export const PRIVATE_VIEWS = new Set([
  "admin", "seller-panel", "chat", "checkout", "cart", "profile",
  "order-success", "install-wizard", "wallet",
]);

/* ================================================================
   نما‌های سمت سرور (Phase 5) — این صفحات به‌صورت Server Component
   با داده Prisma رندر می‌شوند و مسیر اختصاصی app/ دارند:
   page.tsx, product/[id], category/[id], seller/[slug], blog, post/[slug]
   ناوبری به این نماها همیشه «کامل» است (سند جدید → HTML سروری).
   ================================================================ */
export const SERVER_VIEWS = new Set([
  "home", "product", "category", "seller", "blog", "post",
]);

/** URL ساخت صفحات سروری از دید <a> — برای لینک‌های خزشی */
export function serverViewHref(v: View): string | null {
  if (!SERVER_VIEWS.has(v.type)) return null;
  return viewToUrl(v);
}

/** آدرس پایه سایت — برای canonical و sitemap */
export function siteUrl(): string {
  if (typeof window !== "undefined") {
    return window.location.origin;
  }
  return process.env.NEXT_PUBLIC_SITE_URL || "https://digistore.example.com";
}

/** عنوان و توضیح پیش‌فرض هر نما برای متادیتا (نسخه استاتیک) */
export const STATIC_VIEW_TITLES: Record<string, { title: string; desc: string }> = {
  home: { title: "دیجی‌استور | فروشگاه اینترنتی خرید آنلاین کالای اصل", desc: "فروشگاه اینترنتی دیجی‌استور — خرید آنلاین کالای اصل با ارسال سریع، پرداخت در محل، ۷ روز ضمانت بازگشت کالا و پشتیبانی ۲۴ ساعته." },
  cart: { title: "سبد خرید | دیجی‌استور", desc: "سبد خرید شما در فروشگاه اینترنتی دیجی‌استور" },
  checkout: { title: "تکمیل خرید | دیجی‌استور", desc: "تکمیل اطلاعات و پرداخت سفارش در دیجی‌استور" },
  orders: { title: "سفارش‌های من | دیجی‌استور", desc: "پیگیری سفارش‌های شما در دیجی‌استور" },
  returns: { title: "مرجوعی‌های من | دیجی‌استور", desc: "مدیریت درخواست‌های مرجوعی کالا در دیجی‌استور" },
  wishlist: { title: "علاقه‌مندی‌ها | دیجی‌استور", desc: "لیست کالاهای مورد علاقه شما در دیجی‌استور" },
  wallet: { title: "کیف پول من | دیجی‌استور", desc: "مدیریت کیف پول و تراکنش‌ها در دیجی‌استور" },
  loyalty: { title: "باشگاه مشتریان دیجی‌استور | امتیاز و جایزه", desc: "با خرید امتیاز جمع کنید و در باشگاه مشتریان دیجی‌استور از جوایز ویژه بهره‌مند شوید." },
  gamification: { title: "مرکز گیمیفیکیشن دیجی‌استور | ماموریت و گردونه شانس", desc: "ماموریت‌ها را کامل کنید، نشان جمع کنید و با گردونه شانس دیجی‌استور برنده شوید." },
  compare: { title: "مقایسه محصولات | دیجی‌استور", desc: "مقایسه مشخصات و قیمت کالاها در دیجی‌استور" },
  sellers: { title: "فروشندگان دیجی‌استور", desc: "فهرست فروشندگان و فروشگاه‌های معتبر دیجی‌استور" },
  blog: { title: "مجله فناوری و بازی دیجی‌استور | خبر و بررسی", desc: "آخرین اخبار فناوری، بررسی تخصصی گجت‌ها، راهنمای خرید و دنیای بازی در مجله دیجی‌استور." },
  profile: { title: "پروفایل من | دیجی‌استور", desc: "حساب کاربری شما در دیجی‌استور" },
  chat: { title: "پیام‌های من | دیجی‌استور", desc: "گفتگو با فروشندگان در دیجی‌استور" },
  "install-wizard": { title: "نصب و راه‌اندازی CMS دیجی‌استور", desc: "ویزارد تعاملی نصب دیجی‌استور روی سرور (لینوکس/ویندوز) و راه‌اندازی لوکال" },
  admin: { title: "پنل مدیریت", desc: "پنل مدیریت دیجی‌استور" },
  "seller-panel": { title: "پنل فروشندگی", desc: "پنل فروشندگی دیجی‌استور" },
  "order-success": { title: "ثبت سفارش موفق", desc: "سفارش شما با موفقیت ثبت شد" },
  search: { title: "جستجو در محصولات", desc: "جستجوی محصولات در فروشگاه اینترنتی دیجی‌استور" },
};
