/**
 * Add missing beauty/personal-care products — run with: bun run scripts/seed-beauty.ts
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "fs";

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

async function main() {
  const cosmeticsCat = await db.category.findUnique({ where: { slug: "cosmetics" } });
  const personalCat = await db.category.findUnique({ where: { slug: "personal-care" } });
  if (!cosmeticsCat || !personalCat) throw new Error("categories not found");

  const users = await db.user.findMany({ take: 3 });

  const colors = {
    pink: { name: "صورتی", hex: "#ec4899" },
    gold: { name: "طلایی", hex: "#d4af37" },
    black: { name: "مشکی", hex: "#1a1a1a" },
    white: { name: "سفید", hex: "#f5f5f5" },
  };

  const products = [
    {
      title: "ادوپرفیوم زنانه دیور Miss Dior Blooming Bouquet حجم ۱۰۰ میلی‌لیتر",
      titleEn: "Dior Miss Dior Blooming Bouquet EDT 100ml",
      brand: "دیور", price: 8500000, discount: 17, rating: 4.8, reviewCount: 234, sold: 890, viewed: 31200,
      images: [imgs.cosmetics[0], imgs.cosmetics[1]].filter(Boolean),
      colors: [colors.pink],
      isAmazing: true,
      specs: [
        { key: "حجم", value: "۱۰۰ میلی‌لیتر" },
        { key: "غلظت", value: "ادوتویلت (EDT)" },
        { key: "رایحه", value: "گلی - میوه‌ای" },
        { key: "ماندگاری", value: "۶ تا ۸ ساعت" },
        { key: "فصل مناسب", value: "بهار و تابستان" },
        { key: "کشور برند", value: "فرانسه" },
      ],
      desc: "میس دیور بلومینگ بوکه با نت‌های میموزا، گل رز دمشقی و پونی؛ رایحه‌ای رمانتیک و دخترانه برای بانوی شیک‌پوش. اسپری شانه‌ای با ماندگاری ۸ ساعته مناسب مهمانی‌های روز و شب.",
      cat: cosmeticsCat.id,
    },
    {
      title: "ادوپرفیوم مردانه لالیک Encre Noire حجم ۱۰۰ میلی‌لیتر",
      titleEn: "Lalique Encre Noire EDT 100ml",
      brand: "لالیک", price: 4290000, discount: 25, rating: 4.6, reviewCount: 187, sold: 640, viewed: 24800,
      images: [imgs.cosmetics[2], imgs.cosmetics[3]].filter(Boolean),
      colors: [colors.black],
      isAmazing: true,
      specs: [
        { key: "حجم", value: "۱۰۰ میلی‌لیتر" },
        { key: "غلظت", value: "ادوتویلت (EDT)" },
        { key: "رایحه", value: "چوبی - سیدر" },
        { key: "ماندگاری", value: "۸ تا ۱۰ ساعت" },
        { key: "فصل مناسب", value: "پاییز و زمستان" },
        { key: "کشور برند", value: "فرانسه" },
      ],
      desc: "انکر نوآر لالیک با نت سیدر و وتیور، رایحه‌ای تیره و مرموز برای آقایان؛ یکی از بهترین انتخاب‌های اقتصادی در دسته چوبی با ماندگاری عالی و پخش بوی مناسب.",
      cat: cosmeticsCat.id,
    },
    {
      title: "کرم ضدآفتاب SPF50 لافارر مناسب پوست چرب",
      titleEn: "La Farrerr Sunscreen SPF50",
      brand: "لافارر", price: 485000, discount: 30, rating: 4.5, reviewCount: 412, sold: 3200, viewed: 52100,
      images: [imgs.cosmetics[4], imgs.cosmetics[5]].filter(Boolean),
      colors: [],
      isAmazing: true,
      specs: [
        { key: "ضریب حفاظت", value: "SPF50 / PA+++" },
        { key: "نوع پوست", value: "چرب و مختلط" },
        { key: "حجم", value: "۴۰ میلی‌لیتر" },
        { key: "ویژگی", value: "بدون چربی، مات‌کننده" },
        { key: "ساخت", value: "ایران" },
        { key: "نوع", value: "کرم روز" },
      ],
      desc: "ضدآفتاب روزانه لافارر با فیلترهای فیزیکی و شیمیایی؛ سبک، مات و مناسب زیر آرایش. محافظت وسیع در برابر UVA/UVB برای پیشگیری از لک و پیری پوست.",
      cat: cosmeticsCat.id,
    },
    {
      title: "پالت سایه چشم ۱۸ رنگ میبلین The Blushed Nudes",
      titleEn: "Maybelline The Blushed Nudes Palette",
      brand: "میبلین", price: 1290000, discount: 22, rating: 4.4, reviewCount: 298, sold: 1500, viewed: 28900,
      images: [imgs.cosmetics.length > 5 ? imgs.cosmetics[5] : imgs.cosmetics[0]],
      colors: [colors.pink, colors.gold],
      specs: [
        { key: "تعداد رنگ", value: "۱۸ رنگ" },
        { key: "پوشش", value: "مات و براق" },
        { key: "مناسب", value: "آرایش چشم روزانه و مجلسی" },
        { key: "برند", value: "میبلین نیویورک" },
        { key: "ساخت", value: "آمریکا" },
        { key: "ویژگی", value: "پیگمنت بالا" },
      ],
      desc: "پالت بلشد نودز میبلین با ۱۸ سایه رزگلد؛ ترکیبی از رنگ‌های مات و شیمر با پودر فشرده و لطیف. برای آرایش چشم ملایم روزانه تا دودی شبانه.",
      cat: cosmeticsCat.id,
    },
    {
      title: "سشوار حرفه‌ای فیلیپس ۲۳۰۰ وات مدل HP8231",
      titleEn: "Philips Hair Dryer HP8231 2300W",
      brand: "فیلیپس", price: 2850000, discount: 14, rating: 4.6, reviewCount: 176, sold: 780, viewed: 19800,
      images: [imgs.hairdryer[0], imgs.hairdryer[1]].filter(Boolean),
      colors: [colors.black, colors.white],
      freeShipping: true,
      specs: [
        { key: "توان", value: "۲۳۰۰ وات" },
        { key: "یونیزه", value: "دارد (ضد وز مو)" },
        { key: "درجه حرارت", value: "۳ درجه + هوای سرد" },
        { key: "سرعت", value: "۲ سرعت" },
        { key: "لوازم جانبی", value: "دیفیوزر + نازل متمرکز" },
        { key: "گارانتی", value: "۱۲ ماه" },
      ],
      desc: "سشوار فیلیپس HP8231 با موتور ۲۳۰۰ واتی و فناوری یونیزه، موها را سریع خشک می‌کند بدون الکتریسیته ساکن و وز شدن. مناسب انواع مو با دیفیوزر حجم‌دهنده.",
      cat: personalCat.id,
    },
    {
      title: "ریش‌تراش فیلیپس مدل S3232 دارای قابلیت شستشو",
      titleEn: "Philips Shaver S3232",
      brand: "فیلیپس", price: 3890000, discount: 18, rating: 4.5, reviewCount: 143, sold: 520, viewed: 17400,
      images: [imgs.hairdryer[2] || imgs.hairdryer[0]],
      colors: [colors.black],
      specs: [
        { key: "نوع", value: "سه تیغه چرخشی" },
        { key: "قابلیت", value: "شستشو زیر آب" },
        { key: "زمان شارژ", value: "۸ ساعت" },
        { key: "کارکرد", value: "۴۵ دقیقه بی‌سیم" },
        { key: "ویژگی", value: "QuickCharge ۵ دقیقه‌ای" },
        { key: "گارانتی", value: "۱۲ ماه" },
      ],
      desc: "ریش‌تراش فیلیپس S3232 با سیستم تیغه ۳D و سرهای چرخان کاملاً شسته‌شدنی؛ اصلاح نزدیک و بدون تحریک پوست. سیستم QuickCharge برای اصلاح فوری با ۵ دقیقه شارژ.",
      cat: personalCat.id,
    },
  ];

  const commentTemplates = [
    { rating: 5, title: "فوق‌العاده بود", body: "کیفیت واقعاً عالیه، کاملاً اورجینال و بسته‌بندی سالم رسید. خیلی خوشحالم از این خرید.", positives: "کیفیت بالا, بسته‌بندی مناسب", negatives: "", recommends: true },
    { rating: 4, title: "راضی هستم", body: "محصول خوبی است و ارزش خرید دارد. فقط ای کاش تنوع رنگ بیشتری داشت.", positives: "ارزش خرید", negatives: "تنوع محدود", recommends: true },
    { rating: 5, title: "پیشنهاد می‌کنم", body: "بعد از یک ماه استفاده هنوز مثل روز اول کار می‌کنه. از خریدم خیلی راضی هستم.", positives: "ماندگاری, کیفیت ساخت", negatives: "", recommends: true },
  ];

  let ci = 0;
  for (const p of products) {
    const product = await db.product.create({
      data: {
        title: p.title,
        titleEn: p.titleEn,
        brand: p.brand,
        description: p.desc,
        price: p.price,
        discount: p.discount,
        rating: p.rating,
        reviewCount: p.reviewCount,
        stock: 12 + (ci % 8),
        sold: p.sold,
        viewed: p.viewed,
        images: JSON.stringify(p.images),
        colors: p.colors.length ? JSON.stringify(p.colors) : null,
        specs: JSON.stringify(p.specs),
        isAmazing: p.isAmazing ?? false,
        freeShipping: p.freeShipping ?? false,
        categoryId: p.cat,
      },
    });
    for (let i = 0; i < 3; i++) {
      const t = commentTemplates[(ci + i) % commentTemplates.length];
      await db.comment.create({
        data: {
          userId: users[(ci + i) % users.length].id,
          productId: product.id,
          rating: t.rating,
          title: t.title,
          body: t.body,
          positives: t.positives ? JSON.stringify(t.positives.split(", ")) : null,
          negatives: t.negatives ? JSON.stringify(t.negatives.split(", ")) : null,
          recommends: t.recommends,
          likes: (ci + i) * 5 % 30,
          createdAt: new Date(Date.now() - ((ci + i) % 20) * 86400000),
        },
      });
    }
    ci++;
  }

  const total = await db.product.count();
  console.log(`Done! Total products: ${total}`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
