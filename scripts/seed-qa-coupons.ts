/**
 * Seed: coupons + product questions (Q&A) for the Digistore clone.
 * - 5 discount coupons (percent & amount, limits, expiry)
 * - ~30 questions across popular products (most answered, few pending)
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

const days = (n: number) => new Date(Date.now() + n * 86400000);

async function main() {
  /* ---------------- coupons ---------------- */
  const coupons = [
    { code: "DIGI15", title: "۱۵٪ تخفیف ویژه دیجی‌استور", type: "percent", value: 15, minAmount: 500000, maxDiscount: 800000, usageLimit: 0, active: true, expiresAt: days(30) },
    { code: "WELCOME100", title: "هدیه خوش‌آمدگویی — ۱۰۰ هزار تومان", type: "amount", value: 100000, minAmount: 1000000, maxDiscount: 0, usageLimit: 0, active: true, expiresAt: days(60) },
    { code: "MOBILE500", title: "۵۰۰ هزار تومان تخفیف موبایل", type: "amount", value: 500000, minAmount: 15000000, maxDiscount: 0, usageLimit: 100, active: true, expiresAt: days(14) },
    { code: "DIGI30", title: "۳۰٪ تخفیف جشنواره (سقف ۳۰۰ هزار)", type: "percent", value: 30, minAmount: 300000, maxDiscount: 300000, usageLimit: 50, active: true, expiresAt: days(7) },
    { code: "SUMMER10", title: "۱۰٪ تخفیف تابستانه", type: "percent", value: 10, minAmount: 0, maxDiscount: 200000, usageLimit: 0, active: false, expiresAt: days(-3) },
  ];

  for (const c of coupons) {
    await db.coupon.upsert({
      where: { code: c.code },
      update: { ...c },
      create: { ...c, usedCount: c.code === "DIGI15" ? 12 : c.code === "WELCOME100" ? 34 : c.code === "MOBILE500" ? 5 : 3 },
    });
  }
  console.log(`✓ ${coupons.length} coupons seeded`);

  /* ---------------- questions ---------------- */
  const users = await db.user.findMany({ where: { role: "user" }, take: 3 });
  if (!users.length) throw new Error("no users found — run seed.ts first");
  const products = await db.product.findMany({ orderBy: { viewed: "desc" }, take: 10 });

  const qData: { body: string; answer?: string }[] = [
    { body: "این محصول گارانتی رسمی داره؟ مدت گارانتی چنده؟", answer: "بله، این کالا دارای ۱۸ ماه گارانتی شرکتی معتبر است. کارت گارانتی همراه با جعبه ارسال می‌شود و کد گارانتی قابل استعلام در سایت شرکت است." },
    { body: "رنگ موجودی عکس با کالای اصلی یکسله؟", answer: "بله، تمام تصاویر محصول از کالای اصلی گرفته شده و رنگ‌های نمایش‌داده‌شده دقیقاً مطابق کالای ارسالی هستند." },
    { body: "چند روزه به دستم می‌رسه؟ تهران هستم.", answer: "سفارش‌های تهران معمولاً کمتر از ۲۴ ساعت و در ساعات کاری همان روز ارسال می‌شوند. برای اطمینان بیشتر، ارسال اکسپرس را در سبد خرید انتخاب کنید." },
    { body: "قابلیت مرجوع کردن داره اگه خوشم نیومد؟", answer: "بله، تا ۷ روز پس از دریافت کالا در صورت باز نشدن پلمب و سالم بودن بسته‌بندی، امکان مرجوعی رایگان وجود دارد." },
    { body: "باتری چقدر دووم میاره؟ برای روزمره کافیه؟", answer: "بسته به میزان استفاده، یک روز کامل پشتیبانی می‌کند. با استفاده متعادل تا یک روز و نیم هم می‌رسد." },
    { body: "آیا همراه کالا محافظ صفحه هم ارسال می‌شه؟", answer: "بسته به موجودی انبار، در برخی سفارش‌ها محافظ صفحه هدیه قرار می‌گیرد. برای اطمینان، هنگام ثبت سفارش در یادداشت درخواست کنید." },
    { body: "فروشنده این کالا خود دیجی‌استوره یا فروشنده دیگه‌ای؟" },
    { body: "امکان خرید اقساطی یا اعتباری وجود داره؟", answer: "در حال حاضر خرید اقساطی از طریق کیف پول دیجی‌استور برای کاربران سطح طلایی فعال است. به‌زودی برای همه کاربران فعال می‌شود." },
    { body: "این مدل با مدل قبلی چه فرقی داره؟ ارزش ارتقا داره؟", answer: "بهبودهای نسل جدید شامل پردازنده سریع‌تر، شارژ سریع‌تر و بهبود کیفیت دوربین است. اگر مدل قبلی را دارید و آن را راضی بودید، ارتقا ارزش دارد." },
    { body: "بسته‌بندی برای هدیه مناسب هست؟", answer: "بله، بسته‌بندی اصلی شرکت بسیار شکیل است. در صورت تمایل می‌توانید در بخش یادداشت سفارش، بسته‌بندی هدیه را درخواست کنید." },
    { body: "آیا رنگ دیگه‌ای از این محصول موجود می‌شه؟" },
    { body: "تا چند روز این قیمت رو نگه می‌دارید؟", answer: "قیمت‌ها بر اساس نرخ روز تأمین بروزرسانی می‌شوند و ما تعهدی به حفظ قیمت نداریم، اما تخفیف جشنواره معمولاً تا پایان هفته فعال است." },
    { body: "محصول اورجینال هست؟ چطور مطمئن بشم؟", answer: "دیجی‌استور ضمانت اصل بودن تمام کالاها را ارائه می‌دهد. پس از دریافت، می‌توانید اصالت کالا را از طریق کد رهگیری روی بسته‌بندی استعلام کنید." },
    { body: "برای بازی کردن مناسب نیست؟ گرما نداره؟" },
    { body: "حجم واقعی حافظه چقدر بعد از سیستم عامل می‌مونه؟", answer: "بسته به نسخه سیستم‌عامل، حدود ۱۵٪ از حافظه توسط سیستم اشغال می‌شود که برای این ظرفیت کاملاً طبیعی است." },
  ];

  let count = 0;
  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const perProduct = 3;
    for (let j = 0; j < perProduct; j++) {
      const q = qData[(i * perProduct + j) % qData.length];
      const user = users[(i + j) % users.length];
      const answered = !!q.answer;
      await db.question.create({
        data: {
          userId: user.id,
          productId: p.id,
          body: q.body,
          answer: q.answer || null,
          answeredAt: answered ? new Date(Date.now() - (i + j) * 3600000) : null,
          likes: answered ? ((i * 3 + j) % 9) : 0,
          createdAt: new Date(Date.now() - (i * perProduct + j + 1) * 86400000),
        },
      });
      count++;
    }
  }
  console.log(`✓ ${count} questions seeded across ${products.length} products`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
