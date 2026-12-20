/**
 * Seed script for Digikala-like store — run with: bun run scripts/seed.ts
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "fs";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient();

/* فایل تصاویر قالب (در محیط اصلی پروژه) — اگر نبود، از placeholder محلی استفاده می‌کنیم
   تا seed در هر محیطی کار کند (CI/بررسی محلی) */
function loadImages(): Record<string, string[]> {
  try {
    return JSON.parse(
      readFileSync("/home/z/my-project/scripts/images/all-images.json", "utf-8")
    ) as Record<string, string[]>;
  } catch {
    const placeholder = ["/placeholder.png"];
    return new Proxy({} as Record<string, string[]>, {
      get: (t, k: string) => (k in t ? t[k] : placeholder),
    });
  }
}
const imgs = loadImages();

const pick = (cat: string, ...idx: number[]) =>
  (imgs[cat] || []).filter((_, i) => idx.includes(i));

const rest = (cat: string, from: number) =>
  (imgs[cat] || []).slice(from);

async function main() {
  console.log("Clearing old data...");
  await db.comment.deleteMany();
  await db.order.deleteMany();
  await db.address.deleteMany();
  await db.product.deleteMany();
  await db.category.deleteMany();
  await db.user.deleteMany();

  console.log("Creating users (رمزها با Argon2id هش می‌شوند)...");
  const demoHash = await hashPassword("demo1234");
  const users = await Promise.all([
    db.user.create({
      data: { phone: "09121234567", name: "علی محمدی", password: demoHash, email: "ali@example.com" },
    }),
    db.user.create({
      data: { phone: "09351112233", name: "سارا احمدی", password: demoHash, email: "sara@example.com" },
    }),
    db.user.create({
      data: { phone: "09195556677", name: "محمد رضایی", password: demoHash, email: "mohammad@example.com" },
    }),
  ]);

  console.log("Creating categories...");
  // Parent categories
  const digital = await db.category.create({
    data: { title: "کالای دیجیتال", slug: "digital", icon: "Smartphone" },
  });
  const home = await db.category.create({
    data: { title: "لوازم خانگی", slug: "home-appliances", icon: "WashingMachine" },
  });
  const fashion = await db.category.create({
    data: { title: "مد و پوشاک", slug: "fashion", icon: "Shirt" },
  });
  const beauty = await db.category.create({
    data: { title: "زیبایی و سلامت", slug: "beauty-health", icon: "HeartPulse" },
  });

  // Child categories
  const mobile = await db.category.create({
    data: { title: "موبایل", slug: "mobile", parentId: digital.id, icon: "Smartphone" },
  });
  const laptopCat = await db.category.create({
    data: { title: "لپ‌تاپ و کامپیوتر", slug: "laptop", parentId: digital.id, icon: "Laptop" },
  });
  const tablet = await db.category.create({
    data: { title: "تبلت", slug: "tablet", parentId: digital.id, icon: "Tablet" },
  });
  const audioCat = await db.category.create({
    data: { title: "هدفون و اسپیکر", slug: "audio", parentId: digital.id, icon: "Headphones" },
  });
  const cameraCat = await db.category.create({
    data: { title: "دوربین", slug: "camera", parentId: digital.id, icon: "Camera" },
  });
  const gamingCat = await db.category.create({
    data: { title: "گیمینگ", slug: "gaming", parentId: digital.id, icon: "Gamepad2" },
  });
  const accessoryCat = await db.category.create({
    data: { title: "لوازم جانبی", slug: "accessories", parentId: digital.id, icon: "Cable" },
  });
  const tvCat = await db.category.create({
    data: { title: "تلویزیون", slug: "tv", parentId: home.id, icon: "Tv" },
  });
  const vacuumCat = await db.category.create({
    data: { title: "جاروبرقی", slug: "vacuum", parentId: home.id, icon: "Wind" },
  });
  const kitchenCat = await db.category.create({
    data: { title: "لوازم آشپزخانه", slug: "kitchen", parentId: home.id, icon: "CookingPot" },
  });
  const shoesCat = await db.category.create({
    data: { title: "کفش ورزشی", slug: "shoes", parentId: fashion.id, icon: "Footprints" },
  });
  const watchCat = await db.category.create({
    data: { title: "ساعت", slug: "watch", parentId: fashion.id, icon: "Watch" },
  });
  const bagCat = await db.category.create({
    data: { title: "کیف و کوله", slug: "bags", parentId: fashion.id, icon: "Briefcase" },
  });
  const cosmeticsCat = await db.category.create({
    data: { title: "لوازم آرایشی", slug: "cosmetics", parentId: beauty.id, icon: "Sparkles" },
  });
  const personalCat = await db.category.create({
    data: { title: "لوازم شخصی برقی", slug: "personal-care", parentId: beauty.id, icon: "Zap" },
  });

  const colors = {
    black: { name: "مشکی", hex: "#1a1a1a" },
    white: { name: "سفید", hex: "#f5f5f5" },
    blue: { name: "آبی", hex: "#2563eb" },
    gold: { name: "طلایی", hex: "#d4af37" },
    silver: { name: "نقره‌ای", hex: "#c0c0c0" },
    red: { name: "قرمز", hex: "#dc2626" },
    green: { name: "سبز", hex: "#16a34a" },
    purple: { name: "بنفش", hex: "#7c3aed" },
    pink: { name: "صورتی", hex: "#ec4899" },
    gray: { name: "خاکستری", hex: "#6b7280" },
  };

  console.log("Creating products...");
  type P = {
    title: string; titleEn?: string; brand: string; price: number; discount?: number;
    rating?: number; reviewCount?: number; stock?: number; sold?: number; viewed?: number;
    images: string[]; colors?: { name: string; hex: string }[]; specs?: { key: string; value: string }[];
    isAmazing?: boolean; freeShipping?: boolean; desc: string; cat: string;
  };

  const products: P[] = [
    // ---------- Mobile ----------
    {
      title: "گوشی موبایل اپل iPhone 15 Pro Max ظرفیت 256 گیگابایت",
      titleEn: "Apple iPhone 15 Pro Max 256GB",
      brand: "اپل", price: 89900000, discount: 8, rating: 4.8, reviewCount: 412, sold: 1850, viewed: 48200,
      images: pick("smartphone", 0, 1), cat: mobile.id,
      colors: [colors.black, colors.gold, colors.silver, colors.blue],
      isAmazing: true, freeShipping: true,
      specs: [
        { key: "اندازه صفحه نمایش", value: "6.7 اینچ" },
        { key: "حافظه داخلی", value: "256 گیگابایت" },
        { key: "رم", value: "8 گیگابایت" },
        { key: "دوربین اصلی", value: "48 مگاپیکسل" },
        { key: "پردازنده", value: "Apple A17 Pro" },
        { key: "باتری", value: "4441 میلی‌آمپرساعت" },
      ],
      desc: "آیفون 15 پرو مکس با بدنه تیتانیومی، تراشه A17 Pro و دوربین 48 مگاپیکسلی، قدرتمندترین گوشی اپل برای عکاسی حرفه‌ای و بازی‌های سنگین. با دوربین زوم اپتیکال ۵ برابر، پرتره‌های نسل جدید و حالت عکاسی spatial video تجربه‌ای بی‌نظیر از فیلم‌برداری را تجربه کنید.",
    },
    {
      title: "گوشی موبایل سامسونگ Galaxy S24 Ultra ظرفیت 512 گیگابایت",
      titleEn: "Samsung Galaxy S24 Ultra 512GB",
      brand: "سامسونگ", price: 74900000, discount: 12, rating: 4.7, reviewCount: 356, sold: 1240, viewed: 39800,
      images: pick("smartphone", 2, 3), cat: mobile.id,
      colors: [colors.black, colors.purple, colors.gray, colors.gold],
      isAmazing: true, freeShipping: true,
      specs: [
        { key: "اندازه صفحه نمایش", value: "6.8 اینچ" },
        { key: "حافظه داخلی", value: "512 گیگابایت" },
        { key: "رم", value: "12 گیگابایت" },
        { key: "دوربین اصلی", value: "200 مگاپیکسل" },
        { key: "پردازنده", value: "Snapdragon 8 Gen 3" },
        { key: "باتری", value: "5000 میلی‌آمپرساعت" },
      ],
      desc: "گلکسی S24 اولترا پرچمدار سامسونگ با قلم S Pen داخلی، دوربین 200 مگاپیکسلی و هوش مصنوعی Galaxy AI. نمایشگر Dynamic AMOLED 2X با روشنایی 2600 نیت و بدنه مقاوم تیتانیومی، استاندارد جدیدی از تجربه موبایل را تعریف می‌کند.",
    },
    {
      title: "گوشی موبایل شیائومی Xiaomi 14 ظرفیت 256 گیگابایت",
      titleEn: "Xiaomi 14 256GB",
      brand: "شیائومی", price: 39900000, discount: 15, rating: 4.6, reviewCount: 189, sold: 2100, viewed: 31500,
      images: pick("smartphone", 4, 5), cat: mobile.id,
      colors: [colors.black, colors.white, colors.green],
      isAmazing: true,
      specs: [
        { key: "اندازه صفحه نمایش", value: "6.36 اینچ" },
        { key: "حافظه داخلی", value: "256 گیگابایت" },
        { key: "رم", value: "12 گیگابایت" },
        { key: "دوربین اصلی", value: "50 مگاپیکسل Leica" },
        { key: "پردازنده", value: "Snapdragon 8 Gen 3" },
        { key: "باتری", value: "4610 میلی‌آمپرساعت" },
      ],
      desc: "شیائومی ۱۴ با لنزهای لایکا، نمایشگر LTPO با روشنایی 3000 نیت و شارژ سریع 90 واتی، انتخابی هوشمند برای عکاسان. طراحی فشرده و خوش‌دست با فریم آلومینیومی و شیشه گوریلا ویکتوس.",
    },
    {
      title: "گوشی موبایل سامسونگ Galaxy A55 ظرفیت 128 گیگابایت",
      titleEn: "Samsung Galaxy A55 128GB",
      brand: "سامسونگ", price: 21490000, discount: 5, rating: 4.4, reviewCount: 267, sold: 3200, viewed: 28400,
      images: pick("smartphone", 6), cat: mobile.id,
      colors: [colors.black, colors.blue, colors.purple],
      specs: [
        { key: "اندازه صفحه نمایش", value: "6.6 اینچ" },
        { key: "حافظه داخلی", value: "128 گیگابایت" },
        { key: "رم", value: "8 گیگابایت" },
        { key: "دوربین اصلی", value: "50 مگاپیکسل" },
        { key: "پردازنده", value: "Exynos 1480" },
        { key: "باتری", value: "5000 میلی‌آمپرساعت" },
      ],
      desc: "گلکسی A55 میان‌رده محبوب سامسونگ با بدنه فلزی، نمایشگر Super AMOLED 120 هرتز و دوربین 50 مگاپیکسلی با لرزشگیر اپتیکال. با ۴ سال به‌روزرسانی اندروید، سرمایه‌گذاری مطمئن برای سال‌های آینده.",
    },
    {
      title: "گوشی موبایل شیائومی Redmi Note 13 Pro ظرفیت 256 گیگابایت",
      titleEn: "Xiaomi Redmi Note 13 Pro 256GB",
      brand: "شیائومی", price: 16750000, discount: 20, rating: 4.5, reviewCount: 498, sold: 5400, viewed: 62100,
      images: pick("smartphone", 7), cat: mobile.id,
      colors: [colors.black, colors.white, colors.purple],
      isAmazing: true,
      specs: [
        { key: "اندازه صفحه نمایش", value: "6.67 اینچ" },
        { key: "حافظه داخلی", value: "256 گیگابایت" },
        { key: "رم", value: "8 گیگابایت" },
        { key: "دوربین اصلی", value: "200 مگاپیکسل" },
        { key: "پردازنده", value: "Snapdragon 7s Gen 2" },
        { key: "باتری", value: "5100 میلی‌آمپرساعت" },
      ],
      desc: "ردمی نوت ۱۳ پرو با دوربین خیره‌کننده ۲۰۰ مگاپیکسلی و شارژ سریع ۶۷ واتی، پرفروش‌ترین گوشی اقتصادی بازار. نمایشگر AMOLED با نرخ نوسازی ۱۲۰ هرتز و گوریلا گلس ویکتوس.",
    },
    // ---------- Laptop ----------
    {
      title: "لپ‌تاپ 14 اینچی اپل MacBook Air M3 ظرفیت 512 گیگابایت",
      titleEn: "Apple MacBook Air M3 512GB",
      brand: "اپل", price: 78900000, discount: 6, rating: 4.9, reviewCount: 234, sold: 890, viewed: 35600,
      images: pick("laptop", 0, 1), cat: laptopCat.id,
      colors: [colors.silver, colors.gold, colors.black],
      freeShipping: true,
      specs: [
        { key: "پردازنده", value: "Apple M3" },
        { key: "رم", value: "16 گیگابایت" },
        { key: "حافظه", value: "512 گیگابایت SSD" },
        { key: "نمایشگر", value: "13.6 اینچ Liquid Retina" },
        { key: "باتری", value: "تا 18 ساعت" },
        { key: "وزن", value: "1.24 کیلوگرم" },
      ],
      desc: "مک‌بوک ایر M3 با تراشه نسل سوم اپل، بدون فن و کاملاً بی‌صدا، عملکردی خیره‌کننده با باتری ۱۸ ساعته ارائه می‌دهد. مناسب برای برنامه‌نویسی، طراحی گرافیک و کارهای روزمره حرفه‌ای.",
    },
    {
      title: "لپ‌تاپ 15.6 اینچی ایسوس ROG Strix G16 مدل G614JV",
      titleEn: "Asus ROG Strix G16 G614JV",
      brand: "ایسوس", price: 92500000, discount: 10, rating: 4.6, reviewCount: 87, sold: 320, viewed: 15800,
      images: pick("laptop", 2, 3), cat: laptopCat.id,
      colors: [colors.black, colors.gray],
      specs: [
        { key: "پردازنده", value: "Core i9-13980HX" },
        { key: "رم", value: "32 گیگابایت DDR5" },
        { key: "حافظه", value: "1 ترابایت SSD" },
        { key: "گرافیک", value: "RTX 4060 8GB" },
        { key: "نمایشگر", value: "16 اینچ QHD 165Hz" },
        { key: "سیستم عامل", value: "بدون سیستم عامل" },
      ],
      desc: "لپ‌تاپ گیمینگ ROG Strix G16 با قدرت پردازش Core i9 نسل ۱۳ و گرافیک RTX 4060، برای اجرای سنگین‌ترین بازی‌ها در تنظیمات بالا. سیستم خنک‌کننده liquid metal و نورپردازی RGB قابل شخصی‌سازی.",
    },
    {
      title: "لپ‌تاپ 14 اینچی لنوو ThinkPad X1 Carbon نسل 12",
      titleEn: "Lenovo ThinkPad X1 Carbon Gen 12",
      brand: "لنوو", price: 68500000, discount: 14, rating: 4.7, reviewCount: 62, sold: 210, viewed: 12900,
      images: pick("laptop", 4), cat: laptopCat.id,
      colors: [colors.black],
      specs: [
        { key: "پردازنده", value: "Core Ultra 7 155H" },
        { key: "رم", value: "32 گیگابایت LPDDR5" },
        { key: "حافظه", value: "1 ترابایت SSD" },
        { key: "نمایشگر", value: "14 اینچ WUXGA" },
        { key: "وزن", value: "1.08 کیلوگرم" },
        { key: "امنیت", value: "شناسنامه‌خوان انگشتی + IR" },
      ],
      desc: "ThinkPad X1 Carbon سادهٔ محبوب مدیران و کسب‌وکارها؛ سبک، مقاوم و با کیبورد بی‌نظیر لنوو. با استاندارد نظامی MIL-STD 810H و باتری تمام‌روز کاری.",
    },
    {
      title: "لپ‌تاپ 15.6 اینچی اچ‌پی Pavilion x360 قابل تبدیل",
      titleEn: "HP Pavilion x360 15",
      brand: "اچ‌پی", price: 38900000, discount: 18, rating: 4.3, reviewCount: 143, sold: 560, viewed: 18700,
      images: pick("laptop", 5), cat: laptopCat.id,
      colors: [colors.silver, colors.gold],
      isAmazing: true,
      specs: [
        { key: "پردازنده", value: "Core i5-1335U" },
        { key: "رم", value: "16 گیگابایت" },
        { key: "حافظه", value: "512 گیگابایت SSD" },
        { key: "نمایشگر", value: "15.6 اینچ لمسی Full HD" },
        { key: "گرافیک", value: "Iris Xe" },
        { key: "قابلیت", value: "چرخش 360 درجه" },
      ],
      desc: "اچ‌پی پیویلیون x360 با صفحه لمسی چرخان ۳۶۰ درجه، هم لپ‌تاپ است هم تبلت. مناسب دانشجویان و کاربرانی که به دنبال انعطاف‌پذیری با بودجه معقول هستند.",
    },
    // ---------- Tablet ----------
    {
      title: "تبلت اپل iPad Pro 12.9 اینچی M2 ظرفیت 256 گیگابایت",
      titleEn: "Apple iPad Pro 12.9 M2 256GB",
      brand: "اپل", price: 94900000, discount: 5, rating: 4.8, reviewCount: 156, sold: 430, viewed: 21300,
      images: pick("tablet", 0, 1), cat: tablet.id,
      colors: [colors.silver, colors.black],
      freeShipping: true,
      specs: [
        { key: "نمایشگر", value: "12.9 اینچ Liquid Retina XDR" },
        { key: "پردازنده", value: "Apple M2" },
        { key: "حافظه", value: "256 گیگابایت" },
        { key: "دوربین", value: "12 مگاپیکسل + LiDAR" },
        { key: "پشتیبانی", value: "Apple Pencil 2" },
        { key: "اتصال", value: "Wi-Fi + 5G" },
      ],
      desc: "آی‌پد پرو با نمایشگر mini-LED و تراشه M2، قدرت یک لپ‌تاپ را در قالبی نازک و سبک ارائه می‌دهد. انتخاب اول تصویرگران و طراحان حرفه‌ای با پشتیبانی از Apple Pencil نسل دوم.",
    },
    {
      title: "تبلت سامسونگ Galaxy Tab S9 FE ظرفیت 128 گیگابایت",
      titleEn: "Samsung Galaxy Tab S9 FE",
      brand: "سامسونگ", price: 28900000, discount: 22, rating: 4.5, reviewCount: 98, sold: 670, viewed: 16900,
      images: pick("tablet", 2), cat: tablet.id,
      colors: [colors.gray, colors.green, colors.pink],
      isAmazing: true,
      specs: [
        { key: "نمایشگر", value: "10.9 اینچ LCD" },
        { key: "پردازنده", value: "Exynos 1380" },
        { key: "حافظه", value: "128 گیگابایت" },
        { key: "رم", value: "6 گیگابایت" },
        { key: "قلم", value: "S Pen همراه" },
        { key: "مقاومت", value: "IP68" },
      ],
      desc: "تبلت گلکسی تب S9 FE با قلم S Pen در جعبه، مقاوم در برابر آب و گرد و غبار. نمایشگر ۹۰ هرتز و باتری ۸۰۰۰ میلی‌آمپری برای سرگرمی و یادگیری.",
    },
    {
      title: "تبلت شیائومی Pad 6 ظرفیت 256 گیگابایت",
      titleEn: "Xiaomi Pad 6 256GB",
      brand: "شیائومی", price: 18900000, discount: 10, rating: 4.4, reviewCount: 210, sold: 1100, viewed: 22400,
      images: pick("tablet", 3), cat: tablet.id,
      colors: [colors.black, colors.gold],
      specs: [
        { key: "نمایشگر", value: "11 اینچ 144Hz" },
        { key: "پردازنده", value: "Snapdragon 870" },
        { key: "حافظه", value: "256 گیگابایت" },
        { key: "رم", value: "8 گیگابایت" },
        { key: "دوربین", value: "13 مگاپیکسل" },
        { key: "باتری", value: "8840 میلی‌آمپرساعت" },
      ],
      desc: "شیائومی پد ۶ با نمایشگر ۱۴۴ هرتز مناسب گیمینگ و تماشای فیلم، بهترین ارزش خرید در میان تبلت‌های میان‌رده. با پشتیبانی از قلم Smart Pen و کیبورد.",
    },
    // ---------- Audio ----------
    {
      title: "هدفون بی‌سیم اپل AirPods Pro 2 با درگاه USB-C",
      titleEn: "Apple AirPods Pro 2 USB-C",
      brand: "اپل", price: 9450000, discount: 15, rating: 4.7, reviewCount: 523, sold: 4200, viewed: 58900,
      images: pick("headphones", 0, 1), cat: audioCat.id,
      colors: [colors.white],
      isAmazing: true, freeShipping: true,
      specs: [
        { key: "نوع", value: "دو گوشی TWS" },
        { key: "نویز کنسلینگ", value: "فعال ANC نسل 2" },
        { key: "باتری", value: "تا 30 ساعت با کیس" },
        { key: "تراشه", value: "Apple H2" },
        { key: "مقاومت", value: "IP54" },
        { key: "ویژگی", value: "حالت شفافیت تطبیقی" },
      ],
      desc: "ایرپاد پرو ۲ با بهترین نویز کنسلینگ بازار، صدای فضایی شخصی‌سازی‌شده و کیس شارژ با درگاه USB-C. تجربه صوتی بی‌نظیر برای کاربران اپل با کنترل لمسی هوشمند.",
    },
    {
      title: "هدفون بی‌سیم سونی WH-1000XM5",
      titleEn: "Sony WH-1000XM5",
      brand: "سونی", price: 15900000, discount: 20, rating: 4.8, reviewCount: 312, sold: 1560, viewed: 34500,
      images: pick("headphones", 2, 3), cat: audioCat.id,
      colors: [colors.black, colors.silver],
      isAmazing: true,
      specs: [
        { key: "نوع", value: "روگوشی (Over-ear)" },
        { key: "نویز کنسلینگ", value: "QN1 + V1" },
        { key: "باتری", value: "30 ساعت پخش" },
        { key: "شارژ سریع", value: "3 دقیقه = 3 ساعت" },
        { key: "کدک", value: "LDAC / AAC" },
        { key: "وزن", value: "250 گرم" },
      ],
      desc: "سونی WH-1000XM5 بی‌رقیب‌ترین هدفون نویزگیر بازار با ۸ میکروفون و پردازنده دوگانه. کیفیت صدای بی‌نقص LDAC و ۳۰ ساعت باتری برای سفرهای طولانی.",
    },
    {
      title: "ایرباد شیائومی Redmi Buds 5",
      titleEn: "Xiaomi Redmi Buds 5",
      brand: "شیائومی", price: 1490000, discount: 25, rating: 4.3, reviewCount: 687, sold: 8900, viewed: 71200,
      images: pick("headphones", 4), cat: audioCat.id,
      colors: [colors.white, colors.black, colors.blue],
      isAmazing: true,
      specs: [
        { key: "نوع", value: "دو گوشی TWS" },
        { key: "نویز کنسلینگ", value: "46dB ANC" },
        { key: "باتری", value: "تا 40 ساعت" },
        { key: "بلوتوث", value: "5.3" },
        { key: "مقاومت", value: "IP44" },
        { key: "درایور", value: "12.4 میلی‌متری" },
      ],
      desc: "ردمی بادز ۵ با نویز کنسلینگ ۴۶ دسی‌بلی و باتری ۴۰ ساعته، مقرون‌به‌صرفه‌ترین ایرباد بازار. مناسب استفاده روزمره و ورزش با اتصال بلوتوث 5.3.",
    },
    {
      title: "هدست گیمینگ ریزر BlackShark V2 X",
      titleEn: "Razer BlackShark V2 X",
      brand: "ریزر", price: 2890000, discount: 12, rating: 4.5, reviewCount: 176, sold: 980, viewed: 15600,
      images: pick("headphones", 5), cat: gamingCat.id,
      colors: [colors.black, colors.green],
      specs: [
        { key: "نوع", value: "روگوشی گیمینگ" },
        { key: "درایور", value: "50 میلی‌متری TriForce" },
        { key: "میکروفون", value: "کاردیوئید جداشدنی" },
        { key: "اتصال", value: "3.5mm" },
        { key: "وزن", value: "240 گرم" },
        { key: "ویژگی", value: "کنترل روی کابل" },
      ],
      desc: "هدست ریزر بلک‌شارک V2 X مورد اعتماد گیمرهای حرفه‌ای؛ سبک، راحت برای بازی‌های طولانی با صدای فضایی دقیق و میکروفون شفاف.",
    },
    // ---------- Camera ----------
    {
      title: "دوربین بدون آینه سونی Alpha 7 IV بدنه",
      titleEn: "Sony Alpha A7 IV Body",
      brand: "سونی", price: 135000000, discount: 7, rating: 4.9, reviewCount: 89, sold: 150, viewed: 18900,
      images: pick("camera", 0, 1), cat: cameraCat.id,
      colors: [colors.black],
      freeShipping: true,
      specs: [
        { key: "سنسور", value: "33 مگاپیکسل Full Frame" },
        { key: "فوکوس", value: "759 نقطه فاز AF" },
        { key: "فیلم‌برداری", value: "4K 60fps 10bit" },
        { key: "ثبت عکس", value: "10 فریم بر ثانیه" },
        { key: "لرزشگیر", value: "5 محور IBIS" },
        { key: "نمایشگر", value: "لمسی چرخان 3 اینچ" },
      ],
      desc: "سونی آلفا ۷ مارک ۴ استاندارد جدید دوربین‌های هیبریدی؛ هم برای عکاسی حرفه‌ای هم تولید محتوای ویدیویی. سنسور ۳۳ مگاپیکسلی فول‌فریم با فوکوس هوشمند روی چشم انسان و حیوان.",
    },
    {
      title: "دوربین کانن EOS R50 با لنز 18-45 میلی‌متر",
      titleEn: "Canon EOS R50 Kit 18-45mm",
      brand: "کانن", price: 48900000, discount: 13, rating: 4.6, reviewCount: 124, sold: 380, viewed: 19800,
      images: pick("camera", 2), cat: cameraCat.id,
      colors: [colors.black, colors.white],
      isAmazing: true,
      specs: [
        { key: "سنسور", value: "24.2 مگاپیکسل APS-C" },
        { key: "فیلم‌برداری", value: "4K 30fps" },
        { key: "ثبت عکس", value: "15 فریم بر ثانیه" },
        { key: "فوکوس", value: "Dual Pixel CMOS AF II" },
        { key: "لنز همراه", value: "18-45mm IS" },
        { key: "اتصال", value: "Wi-Fi + بلوتوث" },
      ],
      desc: "کانن R50 سبک و جمع‌وجور، بهترین گزینه شروع عکاسی جدی؛ با فوکوس فوق سریع، صفحه چرخان سلفی و قابلیت انتقال بی‌سیم تصاویر به موبایل.",
    },
    // ---------- Gaming ----------
    {
      title: "کنسول بازی سونی PlayStation 5 Slim ظرفیت 1 ترابایت",
      titleEn: "Sony PlayStation 5 Slim 1TB",
      brand: "سونی", price: 43500000, discount: 9, rating: 4.8, reviewCount: 445, sold: 2300, viewed: 67800,
      images: pick("gaming", 0, 1), cat: gamingCat.id,
      colors: [colors.white],
      isAmazing: true, freeShipping: true,
      specs: [
        { key: "حافظه", value: "1 ترابایت SSD" },
        { key: "پردازنده", value: "AMD Zen 2 هشت‌هسته‌ای" },
        { key: "گرافیک", value: "RDNA 2 با Ray Tracing" },
        { key: "خروجی", value: "4K 120Hz HDMI 2.1" },
        { key: "دریو", value: "Ultra HD Blu-ray" },
        { key: "دسته همراه", value: "DualSense" },
      ],
      desc: "پلی‌استیشن ۵ اسلیم با طراحی جمع‌وجورتر و SSD یک ترابایتی، دروازه ورود به دنیای بازی‌های نسل جدید. دسته DualSense با بازخورد لمسی و ماشه تطبیقی، بازی را زنده‌تر از همیشه تجربه کنید.",
    },
    {
      title: "دسته بازی بی‌سیم مایکروسافت Xbox Wireless Controller",
      titleEn: "Xbox Wireless Controller",
      brand: "مایکروسافت", price: 3290000, discount: 18, rating: 4.6, reviewCount: 289, sold: 1750, viewed: 28900,
      images: pick("gaming", 2), cat: gamingCat.id,
      colors: [colors.black, colors.white, colors.red],
      specs: [
        { key: "اتصال", value: "بلوتوث + بی‌سیم" },
        { key: "سازگاری", value: "PC / Xbox / موبایل" },
        { key: "باتری", value: "AA یا باتری پک" },
        { key: "ویژگی", value: "گریپ بافت‌دار" },
        { key: "دکمه SHARE", value: "دارد" },
        { key: "پروفایل", value: "قابل تنظیم" },
      ],
      desc: "دسته بی‌سیم ایکس‌باکس با ارگونومی بی‌نظیر و دقت بالا؛ سازگار با ویندوز، ایکس‌باکس و موبایل. طراحی جدید با دکمه Share و بالشتک گریپ بهتر.",
    },
    // ---------- Accessories ----------
    {
      title: "پاوربانک انکر 20000 میلی‌آمپر PowerCore 20K",
      titleEn: "Anker PowerCore 20000mAh",
      brand: "انکر", price: 2390000, discount: 30, rating: 4.7, reviewCount: 534, sold: 3900, viewed: 45600,
      images: pick("powerbank", 0), cat: accessoryCat.id,
      colors: [colors.black, colors.white],
      isAmazing: true,
      specs: [
        { key: "ظرفیت", value: "20000 میلی‌آمپرساعت" },
        { key: "توان شارژ", value: "22.5 وات PD" },
        { key: "پورت‌ها", value: "USB-C + 2×USB-A" },
        { key: "قابلیت", value: "شارژ همزمان ۳ دستگاه" },
        { key: "وزن", value: "345 گرم" },
        { key: "گارانتی", value: "18 ماه" },
      ],
      desc: "پاوربانک انکر با ظرفیت ۲۰۰۰۰ میلی‌آمپر، سه بار شارژ کامل گوشی را ممکن می‌کند. شارژ سریع PD 22.5 واتی برای گوشی و تبلت. کیفیت ساخت انکر با گارانتی ۱۸ ماهه.",
    },
    {
      title: "ماوس بی‌سیم لاجیتک MX Master 3S",
      titleEn: "Logitech MX Master 3S",
      brand: "لاجیتک", price: 4590000, discount: 14, rating: 4.8, reviewCount: 198, sold: 890, viewed: 23500,
      images: pick("mouse", 0, 1), cat: accessoryCat.id,
      colors: [colors.gray, colors.black, colors.white],
      specs: [
        { key: "حسگر", value: "8000 DPI" },
        { key: "کلیدها", value: "7 عدد قابل تنظیم" },
        { key: "اسکرول", value: "MagSpeed الکترومغناطیسی" },
        { key: "اتصال", value: "بلوتوث + Bolt" },
        { key: "باتری", value: "تا 70 روز" },
        { key: "قابلیت", value: "کنترل ۳ دستگاه" },
      ],
      desc: "ماوس افسانه‌ای MX Master 3S برای حرفه‌ای‌ها؛ اسکرول فوق سریع MagSpeed، دقت ۸۰۰۰ DPI و سوییچ بی‌صدا. روی هر سطح حتی شیشه کار می‌کند.",
    },
    // ---------- TV ----------
    {
      title: "تلویزیون QLED سامسونگ 55 اینچ Q80C",
      titleEn: "Samsung QLED 55 Q80C",
      brand: "سامسونگ", price: 38900000, discount: 25, rating: 4.7, reviewCount: 167, sold: 540, viewed: 42300,
      images: pick("tv", 0, 1), cat: tvCat.id,
      colors: [colors.black],
      isAmazing: true, freeShipping: true,
      specs: [
        { key: "اندازه", value: "55 اینچ" },
        { key: "تکنولوژی", value: "QLED با Quantum HDR+" },
        { key: "رزولوشن", value: "4K UHD" },
        { key: "نرخ نوسازی", value: "120Hz" },
        { key: "سیستم عامل", value: "Tizen" },
        { key: "ورودی‌ها", value: "4×HDMI 2.1" },
      ],
      desc: "تلویزیون QLED سامسونگ Q80C با نور مستقیم کامل و پردازنده Neural Quantum 4K؛ تصویری بی‌نظیر در هر زاویه دید. مناسب گیمینگ با Game Motion Plus و ALLM.",
    },
    {
      title: "تلویزیون OLED ال‌جی 65 اینچ C4",
      titleEn: "LG OLED 65 C4",
      brand: "ال‌جی", price: 89500000, discount: 12, rating: 4.9, reviewCount: 98, sold: 210, viewed: 35800,
      images: pick("tv", 2), cat: tvCat.id,
      colors: [colors.black],
      freeShipping: true,
      specs: [
        { key: "اندازه", value: "65 اینچ" },
        { key: "تکنولوژی", value: "OLED evo" },
        { key: "رزولوشن", value: "4K UHD" },
        { key: "نرخ نوسازی", value: "144Hz" },
        { key: "سیستم عامل", value: "webOS 24" },
        { key: "صدا", value: "Dolby Atmos 40W" },
      ],
      desc: "ال‌جی C4 با پنل OLED evo، سیاه مطلق و کنتراست بی‌نهایت؛ انتخاب اول سینماداران و گیمرها با نرخ نوسازی ۱۴۴ هرتز و زمان پاسخ 0.1 میلی‌ثانیه.",
    },
    // ---------- Vacuum / Appliance ----------
    {
      title: "جاروبرقی بدون کیسه فیلیپس FC9350",
      titleEn: "Philips FC9350",
      brand: "فیلیپس", price: 11500000, discount: 28, rating: 4.4, reviewCount: 234, sold: 780, viewed: 29800,
      images: pick("appliance", 0, 1), cat: vacuumCat.id,
      colors: [colors.blue, colors.gray],
      isAmazing: true,
      specs: [
        { key: "نوع", value: "بدون کیسه" },
        { key: "قدرت مکش", value: "410 وات" },
        { key: "فیلتر", value: "Allergy H13" },
        { key: "ظرفیت", value: "1.5 لیتر" },
        { key: "قدرت مصرفی", value: "1900 وات" },
        { key: "طول کابل", value: "7 متر" },
      ],
      desc: "جاروبرقی فیلیپس با فیلتر هپا H13 و مکش قدرتمند سیکلونی، ۹۹.۹٪ ذرات معلق را جذب می‌کند. مناسب households حساس به آلرژی با کابل بلند ۷ متری.",
    },
    {
      title: "جاروبرقی رباتیک شیائومی Robot Vacuum S20",
      titleEn: "Xiaomi Robot Vacuum S20",
      brand: "شیائومی", price: 14500000, discount: 16, rating: 4.5, reviewCount: 145, sold: 430, viewed: 21400,
      images: pick("appliance", 2), cat: vacuumCat.id,
      colors: [colors.white, colors.black],
      specs: [
        { key: "نوع", value: "رباتیک هوشمند" },
        { key: "قدرت مکش", value: "6000 پاسکال" },
        { key: "ناوبری", value: "لیزر LDS" },
        { key: "باتری", value: "5200 میلی‌آمپرساعت" },
        { key: "کنترل", value: "اپلیکیشن Mi Home" },
        { key: "قابلیت", value: "تطهیر 180 دقیقه" },
      ],
      desc: "جارو رباتیک شیائومی S20 با نقشه‌برداری لیزری و مکش ۶۰۰۰ پاسکال؛ طبقات و فرش‌ها را خودکار تمیز می‌کند. برنامه‌ریزی از طریق اپ و پشتیبانی از دستیار صوتی.",
    },
    // ---------- Kitchen ----------
    {
      title: "قهوه‌ساز اسپرسو ساز دلونگی Dedica EC685",
      titleEn: "Delonghi Dedica EC685",
      brand: "دلونگی", price: 18900000, discount: 19, rating: 4.6, reviewCount: 187, sold: 520, viewed: 31200,
      images: pick("kitchen", 0, 1), cat: kitchenCat.id,
      colors: [colors.black, colors.red, colors.silver],
      isAmazing: true, freeShipping: true,
      specs: [
        { key: "نوع", value: "اسپرسو ساز پمپی" },
        { key: "فشار", value: "15 بار" },
        { key: "مخزن", value: "1.1 لیتر" },
        { key: "قابلیت", value: "کاپوچینو ساز" },
        { key: "گنجایش", value: "پد + پودر قهوه" },
        { key: "ابعاد", value: "15×33×30 سانتی‌متر" },
      ],
      desc: "اسپرسو ساز جمع‌وجور دلونگی ددیکا با بدنه استیل، در ۳۵ ثانیه به دمای ایده‌آل می‌رسد. بخارده قوی برای کاپوچینو و لاته آرت حرفه‌ای در خانه.",
    },
    {
      title: "سرخ‌کن بدون روغن فیلیپس Airfryer XL",
      titleEn: "Philips Airfryer XL HD9270",
      brand: "فیلیپس", price: 13200000, discount: 22, rating: 4.7, reviewCount: 312, sold: 890, viewed: 38700,
      images: pick("airfryer", 0, 1), cat: kitchenCat.id,
      colors: [colors.black],
      isAmazing: true,
      specs: [
        { key: "ظرفیت", value: "6.2 لیتر / 1.2 کیلوگرم" },
        { key: "توان", value: "1900 وات" },
        { key: "تکنولوژی", value: "Rapid Air" },
        { key: "کنترل", value: "دیجیتال لمسی" },
        { key: "برنامه‌ها", value: "7 حالت پخت" },
        { key: "قابلیت", value: "شستشو در ماشین" },
      ],
      desc: "ایرفرایر فیلیپس با فناوری Rapid Air تا ۹۰٪ چربی کمتر؛ سیب‌زمینی سرخ‌کرده ترد و مرغ سوخاری سالم بدون روغن اضافه. سبد بزرگ برای خانواده‌های ۵ نفره.",
    },
    {
      title: "غذاکوب و مخلوط‌کن فیلیپس HR7320",
      titleEn: "Philips Blender HR7320",
      brand: "فیلیپس", price: 4250000, discount: 24, rating: 4.3, reviewCount: 265, sold: 1100, viewed: 26300,
      images: pick("blender", 0), cat: kitchenCat.id,
      colors: [colors.white, colors.green],
      specs: [
        { key: "توان", value: "500 وات" },
        { key: "ظرفیت", value: "1.5 لیتر" },
        { key: "پردازنده", value: "4 تیغه استیل" },
        { key: "سرعت", value: "2 سرعت + پالس" },
        { key: "بدنه", value: "شیشه‌ای" },
        { key: "گارانتی", value: "12 ماه" },
      ],
      desc: "مخلوط‌کن فیلیپس با مخزن شیشه‌ای مقاوم و ۴ تیغه استیل؛ اسموتی، سوپ و شیک‌های سالم را در چند ثانیه آماده کنید.",
    },
    // ---------- Sneakers ----------
    {
      title: "کفش ورزشی مردانه نایک Air Zoom Pegasus 41",
      titleEn: "Nike Air Zoom Pegasus 41",
      brand: "نایک", price: 4890000, discount: 33, rating: 4.6, reviewCount: 289, sold: 1600, viewed: 44100,
      images: pick("sneakers", 0, 1), cat: shoesCat.id,
      colors: [colors.white, colors.black, colors.blue],
      isAmazing: true,
      specs: [
        { key: "جنس رویه", value: "مش مهارتی" },
        { key: "زیره", value: "فوم ReactX" },
        { key: "کاربری", value: "دویدن جاده" },
        { key: "نوع بند", value: "بندکشی" },
        { key: "کشور برند", value: "آمریکا" },
        { key: "ویژگی", value: "کفی Air Zoom" },
      ],
      desc: "نایک پیگاسوس ۴۱ محبوب‌ترین کفش دویدن جهان؛ فوم ReactX سبک با بازگشت انرژی بالا و دو واحد Air Zoom برای دوی نرم و پرانرژی. مناسب دوی روزانه و نیمه‌ماراتن.",
    },
    {
      title: "کفش ورزشی زنانه آدیداس Ultraboost Light",
      titleEn: "Adidas Ultraboost Light",
      brand: "آدیداس", price: 5490000, discount: 26, rating: 4.7, reviewCount: 176, sold: 980, viewed: 33400,
      images: pick("sneakers", 2), cat: shoesCat.id,
      colors: [colors.white, colors.pink, colors.black],
      isAmazing: true,
      specs: [
        { key: "جنس رویه", value: "Primeknit+" },
        { key: "زیره", value: "Boost Light" },
        { key: "کاربری", value: "دویدن / روزمره" },
        { key: "نوع بند", value: "بندکشی" },
        { key: "کشور برند", value: "آلمان" },
        { key: "ویژگی", value: "قابلیت شستشو" },
      ],
      desc: "آدیداس اولترابوست لایت سبک‌ترین نسخه بوست تاریخ؛ رویه بافت Primeknit نوازشگر پا و میان‌کف با هزاران کپسول انرژی. راحتی کفش راحتی با عملکرد کفش دویدن.",
    },
    {
      title: "کتانی روزمره مردانه ونس Old Skool",
      titleEn: "Vans Old Skool",
      brand: "ونس", price: 2990000, discount: 15, rating: 4.5, reviewCount: 134, sold: 720, viewed: 19800,
      images: pick("sneakers", 3), cat: shoesCat.id,
      colors: [colors.black, colors.white, colors.red],
      specs: [
        { key: "جنس رویه", value: "چرم و کنواس" },
        { key: "زیره", value: "لاستیک waffle" },
        { key: "کاربری", value: "روزمره / اسکیت" },
        { key: "سبک", value: "کلاسیک" },
        { key: "کشور برند", value: "آمریکا" },
        { key: "ویژگی", value: "نوار جانبی معروف" },
      ],
      desc: "ونس اولد اسکول آیکون سبک اسکیت‌بوردینگ از ۱۹۷۷؛ با نوار جانبی معروف و زیره وافل، با هر استایلی ست می‌شود.",
    },
    // ---------- Watch ----------
    {
      title: "ساعت هوشمند اپل Watch Series 9 سایز 45 میلی‌متری",
      titleEn: "Apple Watch Series 9 45mm",
      brand: "اپل", price: 24900000, discount: 11, rating: 4.8, reviewCount: 267, sold: 1300, viewed: 51200,
      images: pick("smartwatch", 0, 1), cat: watchCat.id,
      colors: [colors.black, colors.silver, colors.pink],
      isAmazing: true, freeShipping: true,
      specs: [
        { key: "نمایشگر", value: "1.9 اینچ Retina" },
        { key: "روشنایی", value: "2000 نیت" },
        { key: "تراشه", value: "S9 SiP" },
        { key: "سنسورها", value: "ECG + SpO2 + دما" },
        { key: "مقاومت", value: "50 متر ضدآب" },
        { key: "باتری", value: "تا 36 ساعت" },
      ],
      desc: "اپل واچ سری ۹ با نمایشگر روشن‌تر و حرکت Double Tap جدید؛ سلامت قلب، اکسیژن خون و دمای بدن را در لحظه پایش کنید. دقیق‌ترین ساعت هوشمند بازار.",
    },
    {
      title: "ساعت مچی عقربه‌ای کاسیو Edifice EFR-552",
      titleEn: "Casio Edifice EFR-552",
      brand: "کاسیو", price: 6890000, discount: 20, rating: 4.6, reviewCount: 98, sold: 340, viewed: 17600,
      images: pick("watch", 0, 1), cat: watchCat.id,
      colors: [colors.silver, colors.black, colors.gold],
      specs: [
        { key: "نوع", value: "آنالوگ کرونوگراف" },
        { key: "بند", value: "استیل ضدزنگ" },
        { key: "موتور", value: "کوارتز ژاپنی" },
        { key: "ضدآب", value: "10 ATM" },
        { key: "شیشه", value: "کریستال مینرال" },
        { key: "گارانتی", value: "24 ماه" },
      ],
      desc: "کاسیو ادیفایس با طراحی اسپرت-کلاسیک و کرونوگراف دقیق؛ استیل ضدزنگ با پوشش IP ضدخش. انتخابی شیک برای جلسات کاری و مهمانی.",
    },
    {
      title: "مچ‌بند هوشمند شیائومی Smart Band 8 Pro",
      titleEn: "Xiaomi Smart Band 8 Pro",
      brand: "شیائومی", price: 2990000, discount: 27, rating: 4.5, reviewCount: 412, sold: 2800, viewed: 49800,
      images: pick("smartwatch", 2), cat: watchCat.id,
      colors: [colors.black, colors.gray],
      isAmazing: true,
      specs: [
        { key: "نمایشگر", value: "1.74 اینچ AMOLED" },
        { key: "GPS", value: "داخلی" },
        { key: "حالت ورزشی", value: "150+" },
        { key: "باتری", value: "تا 14 روز" },
        { key: "مقاومت", value: "5ATM" },
        { key: "سنسور", value: "ضربان + SpO2" },
      ],
      desc: "می‌بند ۸ پرو با نمایشگر بزرگ ۱.۷۴ اینچی و GPS داخلی؛ ۱۵۰ حالت ورزشی و ۱۴ روز باتری. صیقل ساعت هوشمند با قیمت مچ‌بند.",
    },
    // ---------- Bags ----------
    {
      title: "کوله پشتی لپ‌تاپ سامسونیت Xenon 3.0",
      titleEn: "Samsonite Xenon 3.0 Backpack",
      brand: "سامسونیت", price: 3890000, discount: 21, rating: 4.6, reviewCount: 156, sold: 640, viewed: 22800,
      images: pick("bag", 0, 1), cat: bagCat.id,
      colors: [colors.black, colors.gray],
      specs: [
        { key: "گنجایش لپ‌تاپ", value: "تا 15.6 اینچ" },
        { key: "حجم", value: "26 لیتر" },
        { key: "جنس", value: "پلی‌استر ضدآب" },
        { key: "محفظه‌ها", value: "3 اصلی + سازماندهی" },
        { key: "قابلیت", value: "عبور از تسمه چمدان" },
        { key: "گارانتی", value: "10 سال" },
      ],
      desc: "کوله سامسونیت زنون برای مسافرت‌های کاری؛ محفظه لپ‌تاپ ضربه‌گیر، پارچه ضدآب و تسمه ارگونومیک. گارانتی بین‌المللی ۱۰ ساله سامسونیت.",
    },
    {
      title: "کیف دوشی چرم مصنوعی زنانه مدل N900",
      brand: "چرم مشهد", price: 1250000, discount: 40, rating: 4.2, reviewCount: 89, sold: 450, viewed: 16700,
      images: pick("bag", 2), cat: bagCat.id,
      colors: [colors.black, colors.red, colors.pink],
      isAmazing: true,
      specs: [
        { key: "جنس", value: "چرم مصنوعی درجه یک" },
        { key: "نوع", value: "دوشی / شانه‌ای" },
        { key: "ابعاد", value: "25×18×8 سانتی‌متر" },
        { key: "بند", value: "قابل تنظیم و جدا شدن" },
        { key: "محفظه", value: "3 عدد" },
        { key: "سبک", value: "رسمی و مجلسی" },
      ],
      desc: "کیف دوشی شیک با دوخت تمیز و یراق‌آلات فلزی مات؛ هم برای مهمانی هم استفاده روزمره. بند بلند قابل تنظیم برای حمل مورب.",
    },
    // ---------- Furniture ----------
    {
      title: "صندلی اداری ارگونومیک ایکیا MARKUS",
      titleEn: "IKEA MARKUS Office Chair",
      brand: "ایکیا", price: 18900000, discount: 8, rating: 4.5, reviewCount: 76, sold: 190, viewed: 14500,
      images: pick("furniture", 0, 1), cat: "furniture-main",
      colors: [colors.black, colors.gray],
      freeShipping: true,
      specs: [
        { key: "نوع", value: "اداری گیمینگ" },
        { key: "پشتی", value: "مش تنفسی بلند" },
        { key: "تنظیمات", value: "ارتفاع + تیلت" },
        { key: "تودرتو", value: "فوم سرد" },
        { key: "پایه", value: "آلومینیوم براق" },
        { key: "گارانتی", value: "10 سال" },
      ],
      desc: "صندلی مارکوس ایکیا با پشتی مش بلند و حمایت کامل کمر؛ برای ساعات طولانی کار پشت میز. فوم پلی‌یورتان با گارانتی ۱۰ ساله.",
    } as P & { cat: string },
  ];

  // map furniture to a real category (use kitchen? no - create under home)
  // Fix: furniture products → assign to vacuum? Better: create them under home parent later. We'll map to kitchen for now? No.
  // Instead, we create a "furniture" child under home parent here:
  const furnitureCat = await db.category.create({
    data: { title: "مبلمان اداری", slug: "furniture", parentId: home.id, icon: "Armchair" },
  });

  const created: { id: string; cat: string }[] = [];
  for (const p of products) {
    const catId = p.cat === "furniture-main" ? furnitureCat.id : p.cat;
    const rating = p.rating ?? 4.3;
    const product = await db.product.create({
      data: {
        title: p.title,
        titleEn: p.titleEn,
        brand: p.brand,
        description: p.desc,
        price: p.price,
        discount: p.discount ?? 0,
        rating,
        reviewCount: p.reviewCount ?? 0,
        stock: p.stock ?? 15,
        sold: p.sold ?? 0,
        viewed: p.viewed ?? 0,
        images: JSON.stringify(p.images),
        colors: p.colors ? JSON.stringify(p.colors) : null,
        specs: p.specs ? JSON.stringify(p.specs) : null,
        isAmazing: p.isAmazing ?? false,
        freeShipping: p.freeShipping ?? false,
        categoryId: catId,
      },
    });
    created.push({ id: product.id, cat: catId });
  }

  console.log(`Created ${created.length} products`);

  console.log("Creating comments...");
  const commentTemplates = [
    { rating: 5, title: "کیفیت عالی", body: "بعد از دو ماه استفاده کاملاً راضی هستم. کیفیت ساخت و بسته‌بندی خیلی خوب بود. ارسال دیجی‌استور هم مثل همیشه سریع و حرفه‌ای بود.", positives: "کیفیت ساخت بالا, ارزش خرید خوب", negatives: "", recommends: true },
    { rating: 4, title: "خوب بود ولی...", body: "در کل از خرید راضی هستم، ولی قیمتش می‌تونست کمی مناسب‌تر باشه. عملکرد کلی محصول مطابق توضیحات صفحه محصول بود.", positives: "عملکرد مناسب", negatives: "قیمت بالا", recommends: true },
    { rating: 5, title: "پیشنهاد می‌کنم", body: "خیلی وقتی بود دنبال این محصول بودم. عالی جواب داد. بسته‌بندی خیلی مرتب بود و جنس کاملاً اورجینال و با گارانتی معتبر بود.", positives: "اورجینال بودن, گارانتی معتبر, ارسال سریع", negatives: "", recommends: true },
    { rating: 3, title: "متوسط", body: "برای قیمتش انتظار بیشتری داشتم. محصول خوبیه ولی ویژگی‌هایی که تبلیغ شده رو کامل نداره. پشتیبانی اما پاسخگو بود.", positives: "پشتیبانی خوب", negatives: "نسبت به قیمت ضعیف", recommends: false },
    { rating: 5, title: "بی‌نقص", body: "از لحظه خرید تا تحویل همه‌چیز حرفه‌ای. خود محصول هم فراتر از انتظارم بود. حتماً بازم از این فروشگاه خرید می‌کنم.", positives: "کیفیت بی‌نظیر, ارسال سریع, قیمت مناسب", negatives: "", recommends: true },
    { rating: 4, title: "ارزش خرید داره", body: "جنس با کیفیت و مطابق عکس‌های سایت. فقط حمل و نقل یکم طول کشید که به‌خاطر تعطیلات بود و از قبل اطلاع‌رسانی شده بود.", positives: "مطابق توضیحات", negatives: "تاخیر ارسال", recommends: true },
  ];

  let ci = 0;
  for (const p of created) {
    // Add 2-4 comments per product
    const n = 2 + (ci % 3);
    for (let i = 0; i < n; i++) {
      const t = commentTemplates[(ci + i) % commentTemplates.length];
      await db.comment.create({
        data: {
          userId: users[(ci + i) % users.length].id,
          productId: p.id,
          rating: t.rating,
          title: t.title,
          body: t.body,
          positives: t.positives ? JSON.stringify(t.positives.split(", ")) : null,
          negatives: t.negatives ? JSON.stringify(t.negatives.split(", ")) : null,
          recommends: t.recommends,
          likes: (ci * 3 + i * 7) % 45,
          createdAt: new Date(Date.now() - ((ci + i) % 30) * 86400000),
        },
      });
    }
    ci++;
  }
  const commentCount = await db.comment.count();
  console.log(`Created ${commentCount} comments`);

  console.log("Seed complete!");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
