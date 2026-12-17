/**
 * به‌روزرسانی قالب صفحه خانه به چیدمان جدید دیجی‌کالایی (dk-*)
 * فقط وقتی جایگزین می‌کند که سند فعلی هنوز پیش‌فرض/مهاجرت‌شده قدیمی باشد
 * (امضای def-* یا s-mig-*) — ویرایش‌های سفارشی ادمین حفظ می‌شوند.
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/* همان چیدمان DEFAULT_HOME_DOC — بدون import از TSX برای اجرای مستقیم bun */
function dkSection(id: string, widgets: { id: string; type: string; props?: Record<string, unknown> }[], first = false) {
  return {
    id,
    columns: [{ id: `${id}-c`, span: 12, widgets: widgets.map((w) => ({ id: w.id, type: w.type, props: w.props || {}, style: {} })), style: {} }],
    style: first ? {} : { margin: "24px 0 0 0" },
    width: "boxed",
    boxedMax: "1320px",
  };
}

const SLIDES = [
  {
    title: "جشنواره فروش ویژه دیجی‌استور",
    subtitle: "تا ۴۰٪ تخفیف روی کالای دیجیتال",
    cta: "مشاهده تخفیف‌ها",
    gradient: "from-[#ef4056] to-[#c92d43]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/6e22c0a25381.jpg",
    categoryId: "amazing",
    badge: "فقط تا آخر هفته",
  },
  {
    title: "پرچمداران با قیمت باورنکردنی",
    subtitle: "آیفون ۱۵ پرو مکس و گلکسی S24 اولترا با هدیه ویژه",
    cta: "خرید موبایل",
    gradient: "from-[#1e1b4b] to-[#312e81]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/df16e5186f91.png",
    categoryId: "mobile",
    badge: "اورجینال و رجیستر شده",
  },
  {
    title: "خانه‌ات را هوشمند کن",
    subtitle: "لوازم خانگی برندهای معتبر با ارسال و نصب رایگان",
    cta: "مشاهده لوازم خانگی",
    gradient: "from-[#064e3b] to-[#047857]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/4d8a2a3474d5.jpg",
    categoryId: "home-appliances",
    badge: "ارسال و نصب رایگان",
  },
  {
    title: "استایل تابستانه‌ات را کامل کن",
    subtitle: "کفش، ساعت و کیف با تخفیف تا ۵۰٪",
    cta: "مد و پوشاک",
    gradient: "from-[#7c2d12] to-[#ea580c]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/98830ecf6d9e.jpg",
    categoryId: "fashion",
    badge: "مرجوعی رایگان ۷ روزه",
  },
];

const NEW_DOC = {
  version: 2,
  sections: [
    dkSection("dk-hero", [{ id: "dk-hero-w", type: "hero-slider", props: { slides: SLIDES } }], true),
    dkSection("dk-services", [{
      id: "dk-services-w", type: "services-bar",
      props: { items: [
        { icon: "Package2", text: "امکان تحویل اکسپرس" },
        { icon: "CreditCard", text: "امکان پرداخت در محل" },
        { icon: "BadgeCheck", text: "۷ روز هفته، ۲۴ ساعته" },
        { icon: "RotateCcw", text: "۷ روز ضمانت بازگشت کالا" },
        { icon: "BadgeCheck", text: "ضمانت اصل بودن کالا" },
      ] },
    }]),
    dkSection("dk-cats", [{ id: "dk-cats-w", type: "category-circles", props: { title: "خرید بر اساس دسته‌بندی" } }]),
    dkSection("dk-amazing", [{ id: "dk-amazing-w", type: "amazing-offers", props: {} }]),
    dkSection("dk-banners", [{
      id: "dk-banners-w", type: "banner-grid",
      props: { banners: [
        { badge: "۲۵٪ تخفیف", title: "جاروبرقی رباتیک", link: { kind: "search", target: "جاروبرقی" } },
        { badge: "۴۰٪ تخفیف", title: "محصولات آرایشی و بهداشتی", link: { kind: "search", target: "آرایشی" } },
        { badge: "پیشنهاد ویژه", title: "گجت‌های هوشمند", link: { kind: "category", target: "amazing" } },
        { badge: "جدیدترین‌ها", title: "لوازم خانگی", link: { kind: "search", target: "خانگی" } },
      ] },
    }]),
    dkSection("dk-best", [{ id: "dk-best-w", type: "product-carousel", props: { title: "پرفروش‌ترین کالاها", source: "bestseller", icon: "TrendingUp" } }]),
    dkSection("dk-plus", [{ id: "dk-plus-w", type: "digi-plus", props: {} }]),
    dkSection("dk-new", [{ id: "dk-new-w", type: "product-carousel", props: { title: "جدیدترین کالاها", source: "newest", icon: "Star" } }]),
    dkSection("dk-brands", [{ id: "dk-brands-w", type: "brands", props: { title: "برندهای محبوب" } }]),
    dkSection("dk-mag", [{ id: "dk-mag-w", type: "magazine-teaser", props: { title: "مجله دیجی‌استور", count: 4 } }]),
  ],
};

async function main() {
  const home = await db.page.findFirst({ where: { slug: "home" } });
  if (!home) {
    console.log("❌ صفحه خانه یافت نشد — ابتدا seed اصلی را اجرا کنید");
    process.exit(1);
  }
  const blocks: unknown = home.blocks ? JSON.parse(home.blocks as string) : null;
  const str = home.blocks || "";

  const isOldDefault =
    !blocks ||
    (Array.isArray(blocks) && str.includes("def-hero")) ||
    (typeof blocks === "object" && str.includes("s-mig-"));

  if (str.includes("dk-hero")) {
    console.log("✅ خانه از قبل چیدمان جدید (dk-*) دارد — کاری لازم نیست");
  } else if (isOldDefault) {
    await db.page.update({
      where: { id: home.id },
      data: { blocks: JSON.stringify(NEW_DOC), status: "published", active: true },
    });
    console.log("✅ قالب خانه به چیدمان جدید دیجی‌کالایی به‌روزرسانی شد (۱۰ سکشن)");
  } else {
    console.log("⚠️ سند خانه سفارشی است — برای حفظ ویرایش ادمین جایگزین نشد");
    console.log("   (برای بازنشانی دستی: PageBuilder → بازنشانی به پیش‌فرض)");
  }
  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
