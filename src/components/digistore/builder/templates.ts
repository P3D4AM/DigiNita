/* ================================================================
   صفحه‌ساز v2 — قالب‌های آماده سکشن (۹ قالب استاندارد لندینگ)
   هر قالب: ساخت SectionNode آماده که ادمین با یک کلیک درج می‌کند
   ================================================================ */
import type { SectionNode } from "./types";
import { makeColumn, makeSection, makeWidget } from "./types";

export interface SectionTemplate {
  id: string;
  title: string;
  description: string;
  build: () => SectionNode;
}

export const SECTION_TEMPLATES: SectionTemplate[] = [
  {
    id: "hero-digital",
    title: "هیرو دیجیتال",
    description: "اسلایدر بزرگ + نوار خدمات زیر آن",
    build: () =>
      makeSection([
        makeColumn(12, [
          makeWidget("hero-slider", { slides: [
            { title: "جدیدترین اسمارت‌فون‌ها", subtitle: "با تخفیف ویژه پایان فصل", cta: "خرید کن", gradient: "linear-gradient(135deg, #ec4899, #f43f5e)", image: "", categoryId: "amazing" },
            { title: "گجت‌های هوشمند", subtitle: "ساعت، مچ‌بند و هدفون", cta: "مشاهده", gradient: "linear-gradient(135deg, #6366f1, #8b5cf6)", image: "", categoryId: "amazing" },
          ] }),
          makeWidget("services-bar", { items: [
            { icon: "Package2", text: "تحویل اکسپرس" },
            { icon: "CreditCard", text: "پرداخت در محل" },
            { icon: "RotateCcw", text: "۷ روز ضمانت بازگشت" },
          ] }),
        ]),
      ]),
  },
  {
    id: "features",
    title: "ویژگی‌های کلیدی",
    description: "۴ جعبه آیکن‌دار در یک ردیف",
    build: () =>
      makeSection([
        makeColumn(12, [
          makeWidget("heading", { text: "چرا دیجی‌استور؟", tag: "h2" }, { fontSize: "26px", fontWeight: "900", textAlign: "center" }),
          makeWidget("feature-box", { items: [
            { icon: "BadgeCheck", title: "ضمانت اصالت کالا", text: "همه کالاها اصل و دارای گارانتی معتبر" },
            { icon: "Truck", title: "ارسال سریع", text: "تحویل اکسپرس در ۲۴ ساعت" },
            { icon: "CreditCard", title: "پرداخت امن", text: "درگاه‌های معتبر بانکی" },
            { icon: "RotateCcw", title: "بازگشت آسان", text: "۷ روز ضمانت بازگشت کالا" },
          ] }),
        ]),
      ]),
  },
  {
    id: "timed-campaign",
    title: "کمپین زمان‌دار",
    description: "شمارش معکوس + پیشنهاد شگفت‌انگیز",
    build: () =>
      makeSection([
        makeColumn(12, [
          makeWidget("countdown", {
            title: "پیشنهاد شگفت‌انگیز محدود", subtitle: "تا پایان کمپین فرصت دارید — بعد از آن قیمت‌ها عادی می‌شوند",
            ctaText: "خرید کن", endsAt: "", link: { kind: "search", target: "تخفیف" },
          }),
          makeWidget("amazing-offers", {}),
        ]),
      ]),
  },
  {
    id: "banner-cta",
    title: "بنر + دعوت به اقدام",
    description: "بنر دوتایی و CTA گرادیانی",
    build: () =>
      makeSection([
        makeColumn(12, [
          makeWidget("banner-duo", { banners: [
            { image: "", badge: "تخفیف ویژه", link: { kind: "search", target: "تخفیف" } },
            { image: "", badge: "جدیدترین‌ها", link: { kind: "category", target: "newest" } },
          ] }),
          makeWidget("cta", {
            title: "حراج پایان فصل", subtitle: "بیش از ۵۰۰ کالا با تخفیف‌های باورنکردنی",
            ctaText: "مشاهده همه", link: { kind: "search", target: "تخفیف" },
          }),
        ]),
      ]),
  },
  {
    id: "trust",
    title: "اعتماد مشتریان",
    description: "نظرات + آمار فروشگاه",
    build: () =>
      makeSection([
        makeColumn(12, [
          makeWidget("testimonials", { title: "مشتریان درباره ما چه می‌گویند", items: [
            { name: "سارا محمدی", role: "خریدار", text: "سرعت ارسال عالی بود", rating: 5 },
            { name: "امیر رضایی", role: "فروشنده", text: "تسویه‌ها سر وقت", rating: 5 },
            { name: "نگار کریمی", role: "خریدار", text: "پشتیبانی پاسخگو", rating: 4 },
          ] }),
          makeWidget("stats", { items: [
            { value: 46000, suffix: "+", label: "کاربر فعال" },
            { value: 1200, suffix: "+", label: "کالا" },
            { value: 98, suffix: "٪", label: "رضایت" },
          ] }),
        ]),
      ]),
  },
  {
    id: "faq-newsletter",
    title: "سوالات + خبرنامه",
    description: "آکاردئون پرسش‌ها و فرم ایمیل",
    build: () =>
      makeSection([
        makeColumn(7, [
          makeWidget("faq", { title: "سوالات متداول", items: [
            { q: "ارسال چقدر طول می‌کشد؟", a: "تهران ۲۴ ساعته، شهرستان ۲-۴ روز کاری" },
            { q: "مرجوعی دارید؟", a: "بله تا ۷ روز با ضمانت بازگشت" },
          ] }),
        ]),
        makeColumn(5, [
          makeWidget("newsletter", { title: "از تخفیف‌ها جا نمانید!", subtitle: "ایمیل خود را وارد کنید" }),
        ]),
      ]),
  },
  {
    id: "showcase",
    title: "ویترین محصولات",
    description: "کاروسل + شبکه محصولات",
    build: () =>
      makeSection([
        makeColumn(12, [
          makeWidget("product-carousel", { title: "پرفروش‌ترین‌ها", source: "bestseller", icon: "TrendingUp" }),
          makeWidget("product-grid", { title: "جدیدترین کالاها", source: "newest", count: 8, columns: 4 }),
          makeWidget("category-circles", { title: "خرید بر اساس دسته‌بندی" }),
        ]),
      ]),
  },
  {
    id: "about-us",
    title: "درباره ما (دوستونه)",
    description: "متن + آمار کنار هم",
    build: () =>
      makeSection([
        makeColumn(7, [
          makeWidget("heading", { text: "درباره دیجی‌استور", tag: "h2" }, { fontSize: "24px", fontWeight: "900" }),
          makeWidget("rich-text", { html: "<p>دیجی‌استور از سال ۱۴۰۰ با هدف ارائه کالای اصل و تجربه خرید آسان آغاز به کار کرد. امروز با هزاران کالای متنوع، صدها فروشنده معتبر و پشتیبانی ۲۴ ساعته در کنار شماستیم.</p><p>مأموریت ما این است که خرید آنلاین به ساده‌ترین و مطمئن‌ترین تجربه روزمره شما تبدیل شود.</p>" }),
          makeWidget("button", { text: "آشنایی بیشتر", size: "md", variant: "solid", link: { kind: "page", target: "" } }),
        ]),
        makeColumn(5, [
          makeWidget("stats", { items: [
            { value: 46000, suffix: "+", label: "کاربر فعال" },
            { value: 7, suffix: " سال", label: "سابقه" },
          ] }),
        ]),
      ]),
  },
  {
    id: "contact-us",
    title: "تماس با ما",
    description: "اطلاعات تماس + فرم‌های راهنما",
    build: () =>
      makeSection([
        makeColumn(6, [
          makeWidget("heading", { text: "با ما در تماس باشید", tag: "h2" }, { fontSize: "22px", fontWeight: "900" }),
          makeWidget("rich-text", { html: "<p>پاسخگوی شما هستیم:</p><ul><li>پشتیبانی ۲۴ ساعته: ۰۲۱-۹۱۰۰۰۰۰۰</li><li>ایمیل: support@digistore.ir</li><li>نشانی: تهران، خیابان ولیعصر</li></ul>" }),
        ]),
        makeColumn(6, [
          makeWidget("services-bar", { items: [
            { icon: "BadgeCheck", text: "پاسخ در کمتر از ۱ ساعت" },
            { icon: "Clock", text: "۷ روز هفته" },
          ] }),
          makeWidget("faq", { title: "پرسش‌های پرتکرار", items: [
            { q: "چطور سفارشم را پیگیری کنم؟", a: "از بخش «سفارش‌های من» وضعیت لحظه‌ای سفارش را می‌بینید." },
          ] }),
        ]),
      ]),
  },
];
