/* ================================================================
   صفحه‌ساز v2 — کتابخانه ویجت‌ها (متادیتا + شِمای تنظیمات)
   این فایل مستقل از کامپوننت‌هاست تا Inspector بدون بارگذاری
   کل ویجت‌ها هم بتواند کتابخانه را رندر کند.
   ================================================================ */
import type { SettingField, WidgetCategory, WidgetMeta } from "./types";
import { DEFAULT_SLIDES } from "@/components/digistore/HeroSlider";

export const CATEGORY_LABELS: Record<WidgetCategory, string> = {
  basic: "پایه",
  shop: "فروشگاهی",
  content: "محتوا",
  layout: "چیدمان",
  dynamic: "هسته صفحات سیستم",
};

const SOURCE_OPTIONS = [
  { value: "bestseller", label: "پرفروش‌ترین‌ها" },
  { value: "mostviewed", label: "محبوب‌ترین‌ها (بازدید)" },
  { value: "newest", label: "جدیدترین‌ها" },
  { value: "amazing", label: "تخفیف‌دارها (شگفت‌انگیز)" },
];

const ICON_OPTIONS = [
  { value: "TrendingUp", label: "روند صعودی ↗" },
  { value: "Eye", label: "چشم 👁" },
  { value: "Clock", label: "ساعت ⏰" },
  { value: "Zap", label: "رعد ⚡" },
  { value: "Flame", label: "شعله 🔥" },
  { value: "Star", label: "ستاره ⭐" },
  { value: "Package2", label: "بسته 📦" },
  { value: "BadgeCheck", label: "تأیید ✓" },
  { value: "CreditCard", label: "کارت 💳" },
  { value: "RotateCcw", label: "چرخش ↺" },
  { value: "Truck", label: "کامیون 🚚" },
];

export const WIDGET_LIBRARY: WidgetMeta[] = [
  /* ---------- پایه ---------- */
  {
    type: "heading", title: "عنوان", icon: "Type", accent: "bg-sky-500/10 text-sky-500", category: "basic",
    description: "تیتر بخش با انتخاب سطح (H1..H4)",
    defaults: { props: { text: "یک عنوان دلخواه", tag: "h2" }, style: { fontSize: "24px", fontWeight: "800" } },
    schema: [
      { key: "text", label: "متن عنوان", type: "text" },
      { key: "tag", label: "سطح تگ", type: "select", options: [
        { value: "h1", label: "H1 (اصلی)" }, { value: "h2", label: "H2" }, { value: "h3", label: "H3" }, { value: "h4", label: "H4" },
      ] },
    ],
  },
  {
    type: "rich-text", title: "متن غنی", icon: "FileText", accent: "bg-sky-500/10 text-sky-500", category: "basic",
    description: "ویرایشگر کامل با تولبار فارسی",
    defaults: { props: { html: "<p>اینجا بنویسید…</p>" }, style: {} },
    schema: [{ key: "html", label: "متن", type: "rich" }],
  },
  {
    type: "image", title: "تصویر", icon: "Image", accent: "bg-sky-500/10 text-sky-500", category: "basic",
    description: "تصویر از کتابخانه رسانه",
    defaults: { props: { src: "", alt: "", width: 800, link: { kind: "none" } }, style: {} },
    schema: [
      { key: "src", label: "تصویر", type: "media" },
      { key: "alt", label: "متن جایگزین (alt)", type: "text" },
      { key: "width", label: "عرض مبنا (پیکسل)", type: "number", hint: "برای کیفیت رتینا" },
      { key: "link", label: "لینک تصویر", type: "link" },
    ],
  },
  {
    type: "button", title: "دکمه", icon: "MousePointerClick", accent: "bg-sky-500/10 text-sky-500", category: "basic",
    description: "دکمه با لینک هوشمند داخلی",
    defaults: { props: { text: "مشاهده بیشتر", size: "lg", variant: "solid", link: { kind: "none" } }, style: {} },
    schema: [
      { key: "text", label: "متن دکمه", type: "text" },
      { key: "link", label: "مقصد", type: "link" },
      { key: "size", label: "اندازه", type: "select", options: [
        { value: "sm", label: "کوچک" }, { value: "md", label: "متوسط" }, { value: "lg", label: "بزرگ" },
      ] },
      { key: "variant", label: "ظاهر", type: "select", options: [
        { value: "solid", label: "توپر (گرادیان)" }, { value: "outline", label: "خط‌دار" }, { value: "soft", label: "ملایم" }, { value: "dark", label: "تیره" },
      ] },
    ],
  },
  {
    type: "video", title: "ویدیو", icon: "PlayCircle", accent: "bg-sky-500/10 text-sky-500", category: "basic",
    description: "یوتیوب / آپارات / فایل mp4",
    defaults: { props: { url: "", poster: "" }, style: {} },
    schema: [
      { key: "url", label: "لینک ویدیو", type: "text", hint: "youtube / aparat / mp4 مستقیم" },
      { key: "poster", label: "تصویر کاور (برای mp4)", type: "media" },
    ],
  },
  {
    type: "feature-box", title: "جعبه ویژگی", icon: "LayoutGrid", accent: "bg-sky-500/10 text-sky-500", category: "basic",
    description: "آیکن + عنوان + توضیح (تکرارشونده)",
    defaults: {
      props: { items: [
        { icon: "BadgeCheck", title: "ضمانت اصالت", text: "همه کالاها اصل و دارای گارانتی معتبر هستند" },
        { icon: "Truck", title: "ارسال سریع", text: "ارسال اکسپرس در تهران و شهرهای بزرگ" },
      ] },
      style: {},
    },
    schema: [{
      key: "items", label: "ویژگی‌ها", type: "repeater", itemLabel: "ویژگی", maxItems: 8,
      addDefaults: { icon: "BadgeCheck", title: "ویژگی جدید", text: "توضیح ویژگی" },
      itemSchema: [
        { key: "icon", label: "آیکن", type: "select", options: ICON_OPTIONS },
        { key: "title", label: "عنوان", type: "text" },
        { key: "text", label: "توضیح", type: "textarea" },
      ],
    }],
  },
  {
    type: "html", title: "کد HTML", icon: "Code2", accent: "bg-sky-500/10 text-sky-500", category: "basic",
    description: "درج کد دلخواه (امبد، نقشه، …)",
    defaults: { props: { html: "" }, style: {} },
    schema: [{ key: "html", label: "کد HTML", type: "textarea", hint: "کد خام درج می‌شود" }],
  },

  /* ---------- هسته‌های صفحات سیستمی ---------- */
  {
    type: "core-product-hero", title: "هسته محصول (گالری+خرید)", icon: "Boxes", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "گالری + اطلاعات + جعبه خرید کالا — فقط در قالب صفحه محصول",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-product-tabs", title: "هسته تب‌های کالا", icon: "SquareStack", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "نقد/مشخصات/دیدگاه/پرسش — فقط در قالب صفحه محصول",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-product-related", title: "هسته کالاهای مشابه", icon: "PackageSearch", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "اسلایدر کالاهای مشابه — فقط در قالب صفحه محصول",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-category-listing", title: "هسته فروشگاه/دسته", icon: "Layers3", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "گرید کالاها + فیلترها — فقط در قالب فروشگاه/دسته",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-blog-listing", title: "هسته مجله", icon: "Newspaper", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "فهرست مطالب مجله — فقط در قالب مجله",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-post-content", title: "هسته بدنه مقاله", icon: "Newspaper", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "متن کامل مقاله — فقط در قالب صفحه مقاله",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-post-comments", title: "هسته دیدگاه مقاله", icon: "MessageSquareText", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "دیدگاه‌های مطلب — فقط در قالب صفحه مقاله",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-post-related", title: "هسته مطالب مرتبط", icon: "SquareStack", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "ستون مطالب مرتبط — فقط در قالب صفحه مقاله",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-seller-profile", title: "هسته بنر فروشنده", icon: "Store", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "بنر + آمار فروشنده — فقط در قالب صفحه فروشنده",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "core-seller-products", title: "هسته کالاهای فروشنده", icon: "Users2", accent: "bg-violet-500/10 text-violet-500", category: "dynamic",
    description: "گرید کالاهای فروشنده — فقط در قالب صفحه فروشنده",
    defaults: { props: {}, style: {} },
    schema: [],
  },

  /* ---------- فروشگاهی ---------- */
  {
    type: "hero-slider", title: "اسلایدر اصلی", icon: "Images", accent: "bg-rose-500/10 text-rose-500", category: "shop",
    description: "اسلایدر تمام‌عرض با انیمیشن و سوایپ",
    defaults: { props: { slides: DEFAULT_SLIDES }, style: {} },
    schema: [{
      key: "slides", label: "اسلایدها", type: "repeater", itemLabel: "اسلاید", maxItems: 6,
      addDefaults: { title: "عنوان اسلاید", subtitle: "توضیح کوتاه", cta: "خرید کن", gradient: "linear-gradient(135deg, #ec4899, #f43f5e)", image: "", categoryId: "amazing" },
      itemSchema: [
        { key: "title", label: "عنوان", type: "text" },
        { key: "subtitle", label: "توضیح", type: "textarea" },
        { key: "cta", label: "متن دکمه", type: "text" },
        { key: "categoryId", label: "مقصد (شناسه دسته)", type: "text", hint: "مثل amazing یا mobile" },
        { key: "gradient", label: "گرادیان پس‌زمینه", type: "select", options: [
          { value: "linear-gradient(135deg, #ec4899, #f43f5e)", label: "صورتی سرخ" },
          { value: "linear-gradient(135deg, #6366f1, #8b5cf6)", label: "بنفش" },
          { value: "linear-gradient(135deg, #06b6d4, #3b82f6)", label: "آبی" },
          { value: "linear-gradient(135deg, #10b981, #14b8a6)", label: "سبز" },
          { value: "linear-gradient(135deg, #f59e0b, #f97316)", label: "نارنجی" },
        ] },
        { key: "image", label: "تصویر", type: "media" },
      ],
    }],
  },
  {
    type: "amazing-offers", title: "پیشنهاد شگفت‌انگیز", icon: "Zap", accent: "bg-red-500/10 text-red-500", category: "shop",
    description: "ردیف محصولات تخفیف‌دار دیجی‌کالایی",
    defaults: { props: {}, style: {} },
    schema: [],
  },
  {
    type: "product-carousel", title: "کاروسل محصولات", icon: "Rows3", accent: "bg-emerald-500/10 text-emerald-500", category: "shop",
    description: "اسلایدر افقی محصولات از ۴ منبع",
    defaults: { props: { title: "پرفروش‌ترین کالاها", source: "bestseller", icon: "TrendingUp" }, style: {} },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "source", label: "منبع محصولات", type: "select", options: SOURCE_OPTIONS },
      { key: "icon", label: "آیکن عنوان", type: "select", options: ICON_OPTIONS },
    ],
  },
  {
    type: "product-grid", title: "شبکه محصولات", icon: "Grid3x3", accent: "bg-emerald-500/10 text-emerald-500", category: "shop",
    description: "گرید محصولات با تعداد و ستون دلخواه",
    defaults: { props: { title: "جدیدترین کالاها", source: "newest", count: 8, columns: 4 }, style: {} },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "source", label: "منبع", type: "select", options: SOURCE_OPTIONS },
      { key: "count", label: "تعداد", type: "number" },
      { key: "columns", label: "ستون (دسکتاپ)", type: "select", options: [
        { value: "2", label: "۲ ستون" }, { value: "3", label: "۳ ستون" }, { value: "4", label: "۴ ستون" }, { value: "5", label: "۵ ستون" },
      ] },
    ],
  },
  {
    type: "category-circles", title: "دایره‌های دسته", icon: "CircleDot", accent: "bg-amber-500/10 text-amber-500", category: "shop",
    description: "دسته‌بندی‌ها به شکل دایره با تصویر",
    defaults: { props: { title: "خرید بر اساس دسته‌بندی" }, style: {} },
    schema: [{ key: "title", label: "عنوان", type: "text" }],
  },
  {
    type: "category-cards", title: "کارت دسته‌ها", icon: "SquareLayoutGrid", accent: "bg-amber-500/10 text-amber-500", category: "shop",
    description: "شبکه کارت دسته‌بندی با شمارش کالا",
    defaults: { props: { title: "دسته‌بندی‌های فروشگاه", count: 6 }, style: {} },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "count", label: "تعداد", type: "number" },
    ],
  },
  {
    type: "banner-duo", title: "بنر دوتایی", icon: "LayoutPanelTop", accent: "bg-fuchsia-500/10 text-fuchsia-500", category: "shop",
    description: "دو بنر تبلیغاتی با افکت شاین",
    defaults: {
      props: { banners: [
        { image: "", badge: "بنر اول", link: { kind: "none" } },
        { image: "", badge: "بنر دوم", link: { kind: "none" } },
      ] },
      style: {},
    },
    schema: [{
      key: "banners", label: "بنرها", type: "repeater", itemLabel: "بنر", maxItems: 2,
      addDefaults: { image: "", badge: "بنر جدید", link: { kind: "none" } },
      itemSchema: [
        { key: "image", label: "تصویر", type: "media" },
        { key: "badge", label: "برچسب", type: "text" },
        { key: "link", label: "لینک", type: "link" },
      ],
    }],
  },
  {
    type: "banner-grid", title: "شبکه بنرها (دیجی‌کالایی)", icon: "LayoutGrid", accent: "bg-fuchsia-500/10 text-fuchsia-500", category: "shop",
    description: "۲ تا ۴ بنر تبلیغاتی گردگوشه مثل صفحه اصلی دیجی‌کالا",
    defaults: {
      props: { banners: [
        { badge: "۲۵٪ تخفیف", title: "جاروبرقی رباتیک", link: { kind: "search", target: "جاروبرقی" } },
        { badge: "۴۰٪ تخفیف", title: "محصولات آرایشی", link: { kind: "search", target: "آرایشی" } },
        { badge: "جدیدترین‌ها", title: "گجت‌های هوشمند", link: { kind: "category", target: "amazing" } },
        { badge: "پیشنهاد ویژه", title: "لوازم خانگی", link: { kind: "search", target: "خانگی" } },
      ] },
      style: {},
    },
    schema: [{
      key: "banners", label: "بنرها", type: "repeater", itemLabel: "بنر", maxItems: 4,
      addDefaults: { badge: "تخفیف ویژه", title: "عنوان بنر", image: "", link: { kind: "none" } },
      itemSchema: [
        { key: "image", label: "تصویر (خالی = گرادیان)", type: "media" },
        { key: "badge", label: "برچسب", type: "text" },
        { key: "title", label: "عنوان روی بنر", type: "text" },
        { key: "link", label: "لینک", type: "link" },
      ],
    }],
  },
  {
    type: "digi-plus", title: "بنر اشتراک ویژه", icon: "Crown", accent: "bg-violet-500/10 text-violet-500", category: "shop",
    description: "بنر عضویت در باشگاه مشتریان (الگوی دیجی‌پلاس)",
    defaults: {
      props: {
        title: "اشتراک ویژه دیجی‌استور",
        subtitle: "با عضویت در باشگاه مشتریان از ارسال رایگان، تخفیف‌های انحصاری و بازگشت وجه لذت ببرید",
        ctaText: "عضویت در باشگاه",
        perks: ["ارسال رایگان سفارش‌ها", "تخفیف‌های اختصاصی", "پرداخت با امتیاز", "پشتیبانی اولویت‌دار"],
        link: { kind: "url", target: "/loyalty" },
      },
      style: {},
    },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
      { key: "ctaText", label: "متن دکمه", type: "text" },
      { key: "link", label: "مقصد دکمه", type: "link" },
    ],
  },
  {
    type: "cta", title: "دعوت به اقدام (CTA)", icon: "MousePointerClick", accent: "bg-rose-500/10 text-rose-500", category: "shop",
    description: "بنر تمام‌عرض گرادیان متحرک",
    defaults: {
      props: { title: "حراج پایان فصل دیجی‌استور", subtitle: "بیش از ۵۰۰ کالا با تخفیف‌های باورنکردنی — فقط تا پایان هفته", ctaText: "مشاهده همه تخفیف‌ها", link: { kind: "search", target: "تخفیف" } },
      style: {},
    },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
      { key: "ctaText", label: "متن دکمه", type: "text" },
      { key: "link", label: "مقصد دکمه", type: "link" },
    ],
  },
  {
    type: "countdown", title: "شمارش معکوس", icon: "Timer", accent: "bg-indigo-500/10 text-indigo-500", category: "shop",
    description: "بنر کمپین با تایمر زنده",
    defaults: {
      props: { title: "پیشنهاد شگفت‌انگیز محدود", subtitle: "تا پایان کمپین فرصت دارید", ctaText: "خرید کن", endsAt: "", link: { kind: "search", target: "تخفیف" } },
      style: {},
    },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
      { key: "ctaText", label: "متن دکمه", type: "text" },
      { key: "link", label: "مقصد", type: "link" },
      { key: "endsAt", label: "زمان پایان (میلادی)", type: "datetime", hint: "خالی = ۲ روز از الان" },
    ],
  },
  {
    type: "brands", title: "برندها", icon: "Award", accent: "bg-emerald-500/10 text-emerald-500", category: "shop",
    description: "برندهای پرفروش فروشگاه (خودکار)",
    defaults: { props: { title: "برندهای محبوب" }, style: {} },
    schema: [{ key: "title", label: "عنوان", type: "text" }],
  },
  {
    type: "game-banner", title: "بنر گیمیفیکیشن", icon: "Gamepad2", accent: "bg-violet-500/10 text-violet-500", category: "shop",
    description: "دعوت به گردونه شانس و ماموریت‌ها",
    defaults: { props: { title: "گردونه شانس دیجی‌استور", subtitle: "ماموریت‌ها را کامل کنید، نشان جمع کنید و برنده شوید" }, style: {} },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
    ],
  },
  {
    type: "services-bar", title: "نوار خدمات", icon: "Truck", accent: "bg-cyan-500/10 text-cyan-500", category: "shop",
    description: "خدمات فروشگاه در یک نوار",
    defaults: { props: { items: [
      { icon: "Package2", text: "امکان تحویل اکسپرس" },
      { icon: "BadgeCheck", text: "۲۴ ساعته، ۷ روز هفته" },
      { icon: "CreditCard", text: "پرداخت در محل" },
      { icon: "RotateCcw", text: "۷ روز ضمانت بازگشت" },
    ] }, style: {} },
    schema: [{
      key: "items", label: "خدمات", type: "repeater", itemLabel: "خدمت", maxItems: 6,
      addDefaults: { icon: "BadgeCheck", text: "خدمت جدید" },
      itemSchema: [
        { key: "icon", label: "آیکن", type: "select", options: ICON_OPTIONS },
        { key: "text", label: "متن", type: "text" },
      ],
    }],
  },

  /* ---------- محتوا ---------- */
  {
    type: "magazine-teaser", title: "تیزر مجله", icon: "Newspaper", accent: "bg-orange-500/10 text-orange-500", category: "content",
    description: "آخرین مقالات بلاگ",
    defaults: { props: { title: "مجله دیجی‌استور", count: 4 }, style: {} },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "count", label: "تعداد مقاله", type: "number" },
    ],
  },
  {
    type: "testimonials", title: "نظرات مشتریان", icon: "Quote", accent: "bg-orange-500/10 text-orange-500", category: "content",
    description: "کارت‌های نقل‌قول با امتیاز",
    defaults: {
      props: { title: "مشتریان درباره ما چه می‌گویند", items: [
        { name: "سارا محمدی", role: "خریدار قدیمی", text: "سرعت ارسال و کیفیت بسته‌بندی عالی بود. حتماً دوباره خرید می‌کنم.", rating: 5 },
        { name: "امیر رضایی", role: "فروشنده", text: "پنل فروشندگی خیلی کامله و تسویه‌ها سر وقت انجام می‌شود.", rating: 5 },
      ] },
      style: {},
    },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "items", label: "نظرات", type: "repeater", itemLabel: "نظر", maxItems: 9,
        addDefaults: { name: "نام مشتری", role: "", text: "متن نظر", rating: 5 },
        itemSchema: [
          { key: "name", label: "نام", type: "text" },
          { key: "role", label: "سمت/توضیح", type: "text" },
          { key: "text", label: "متن نظر", type: "textarea" },
          { key: "rating", label: "امتیاز (۱-۵)", type: "number" },
        ] },
    ],
  },
  {
    type: "faq", title: "سوالات متداول", icon: "HelpCircle", accent: "bg-orange-500/10 text-orange-500", category: "content",
    description: "آکاردئون پرسش و پاسخ",
    defaults: {
      props: { title: "سوالات متداول", items: [
        { q: "ارسال چقدر طول می‌کشد؟", a: "سفارش‌های تهران ۲۴ ساعته و شهرستان‌ها ۲ تا ۴ روز کاری ارسال می‌شوند." },
        { q: "امکان مرجوعی وجود دارد؟", a: "بله، تا ۷ روز پس از تحویل می‌توانید کالا را با ضمانت بازگشت مرجوع کنید." },
      ] },
      style: {},
    },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "items", label: "سوالات", type: "repeater", itemLabel: "سوال", maxItems: 12,
        addDefaults: { q: "سوال جدید؟", a: "پاسخ سوال" },
        itemSchema: [
          { key: "q", label: "سوال", type: "text" },
          { key: "a", label: "پاسخ", type: "textarea" },
        ] },
    ],
  },
  {
    type: "stats", title: "آمار", icon: "BarChart3", accent: "bg-orange-500/10 text-orange-500", category: "content",
    description: "شمارنده‌های متحرک",
    defaults: {
      props: { items: [
        { value: 46000, suffix: "+", label: "کاربر فعال" },
        { value: 1200, suffix: "+", label: "کالای متنوع" },
        { value: 98, suffix: "٪", label: "رضایت خرید" },
        { value: 7, suffix: " روز", label: "ضمانت بازگشت" },
      ] },
      style: {},
    },
    schema: [{
      key: "items", label: "شاخص‌ها", type: "repeater", itemLabel: "شاخص", maxItems: 4,
      addDefaults: { value: 100, suffix: "+", label: "شاخص جدید" },
      itemSchema: [
        { key: "value", label: "عدد", type: "number" },
        { key: "suffix", label: "پیشوند/واحد", type: "text" },
        { key: "label", label: "برچسب", type: "text" },
      ],
    }],
  },
  {
    type: "newsletter", title: "خبرنامه", icon: "Mail", accent: "bg-orange-500/10 text-orange-500", category: "content",
    description: "فرم عضویت ایمیل",
    defaults: { props: { title: "از تخفیف‌ها جا نمانید!", subtitle: "ایمیل خود را وارد کنید و اولین نفری باشید که از پیشنهادهای ویژه باخبر می‌شود" }, style: {} },
    schema: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
    ],
  },

  /* ---------- چیدمان ---------- */
  {
    type: "spacer", title: "فاصله", icon: "MoveVertical", accent: "bg-slate-500/10 text-slate-500", category: "layout",
    description: "فضای خالی عمودی",
    defaults: { props: { height: "48px" }, style: {} },
    schema: [{ key: "height", label: "ارتفاع", type: "text", hint: "مثل 48px" }],
  },
  {
    type: "divider", title: "جداکننده", icon: "Minus", accent: "bg-slate-500/10 text-slate-500", category: "layout",
    description: "خط جداکننده با آیکن وسط",
    defaults: { props: { thickness: "1px", icon: "✦" }, style: {} },
    schema: [
      { key: "thickness", label: "ضخامت", type: "text" },
      { key: "icon", label: "آیکن وسط", type: "text", hint: "متن/ایموجی — «none» یعنی بدون آیکن" },
    ],
  },
];

export const WIDGET_MAP: Record<string, WidgetMeta> = Object.fromEntries(
  WIDGET_LIBRARY.map((w) => [w.type, w]),
);
