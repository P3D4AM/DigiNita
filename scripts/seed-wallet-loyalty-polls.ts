/**
 * Seed: کیف پول کاربران + باشگاه مشتریان + نظرسنجی‌ها + تنظیمات پیامک/ایمیل + لاگ‌های نمونه
 * Run: bunx tsx scripts/seed-wallet-loyalty-polls.ts  (یا bun scripts/seed-wallet-loyalty-polls.ts)
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

/** RNG قطعی برای داده‌های پایدار */
let seedState = 42;
function rng() {
  seedState = (seedState * 1103515245 + 12345) % 2147483648;
  return seedState / 2147483648;
}
function pick<T>(arr: T[]): T {
  return arr[Math.floor(rng() * arr.length)];
}
function int(min: number, max: number) {
  return Math.floor(rng() * (max - min + 1)) + min;
}
function daysAgo(days: number, hourOffset = 0) {
  return new Date(Date.now() - days * 86400000 - hourOffset * 3600000);
}

async function main() {
  console.log("🌱 شروع seed کیف پول / باشگاه مشتریان / نظرسنجی‌ها…");

  /* ---------- کاربران: موجودی و امتیاز ---------- */
  const users = await db.user.findMany({ where: { role: "user" } });
  console.log(`   ${users.length} کاربر عادی یافت شد`);

  // کاربر دموی اصلی (اگر هست) موجودی خوب می‌گیرد
  const demo = users.find((u) => u.phone === "09121112233") || users[0];

  for (let i = 0; i < users.length; i++) {
    const u = users[i];
    const balance = u.id === demo?.id ? 2450000 : int(0, 12) * 250000;
    const points = u.id === demo?.id ? 3450 : int(0, 60) * 100;
    await db.user.update({
      where: { id: u.id },
      data: { walletBalance: balance, loyaltyPoints: points },
    });
  }

  // پاکسازی تراکنش‌های قبلی seed
  await db.walletTransaction.deleteMany({});
  await db.loyaltyTransaction.deleteMany({});

  /* ---------- تراکنش‌های کیف پول ---------- */
  const walletTxs: { userId: string; amount: number; type: string; description: string; createdAt: Date }[] = [];
  for (const u of users) {
    // ۲-۵ تراکنش برای هر کاربر
    const count = int(2, 5);
    for (let i = 0; i < count; i++) {
      const type = pick(["topup", "topup", "purchase", "refund", "gift"]);
      if (type === "topup") {
        walletTxs.push({
          userId: u.id,
          amount: pick([200000, 500000, 1000000, 2000000]),
          type,
          description: `شارژ کیف پول از طریق درگاه ${pick(["سداد (صادرات)", "آقای پرداخت", "به‌پرداخت ملت"])}`,
          createdAt: daysAgo(int(1, 45), int(0, 23)),
        });
      } else if (type === "purchase") {
        walletTxs.push({
          userId: u.id,
          amount: -int(1, 8) * 250000,
          type,
          description: `پرداخت سفارش ${int(10000000, 99999999)}`,
          createdAt: daysAgo(int(1, 45), int(0, 23)),
        });
      } else if (type === "refund") {
        walletTxs.push({
          userId: u.id,
          amount: int(1, 3) * 150000,
          type,
          description: "بازگشت وجه سفارش لغوشده",
          createdAt: daysAgo(int(1, 45), int(0, 23)),
        });
      } else {
        walletTxs.push({
          userId: u.id,
          amount: 50000,
          type,
          description: pick([
            "هدیه اولین خرید از اپلیکیشن",
            "هدیه جشنواره یلدا دیجی‌استور",
            "کیف پول هدیه نوروزی",
          ]),
          createdAt: daysAgo(int(1, 60), int(0, 23)),
        });
      }
    }
  }
  if (demo) {
    walletTxs.push(
      { userId: demo.id, amount: 3000000, type: "topup", description: "شارژ کیف پول از طریق درگاه به‌پرداخت ملت", createdAt: daysAgo(2, 3) },
      { userId: demo.id, amount: 500000, type: "topup", description: "شارژ کیف پول از طریق درگاه سداد (صادرات)", createdAt: daysAgo(9, 5) },
      { userId: demo.id, amount: -850000, type: "purchase", description: "پرداخت سفارش 58392014", createdAt: daysAgo(6, 2) }
    );
  }
  await db.walletTransaction.createMany({ data: walletTxs });
  console.log(`   ${walletTxs.length} تراکنش کیف پول ایجاد شد`);

  /* ---------- تراکنش‌های امتیاز ---------- */
  const loyaltyTxs: { userId: string; points: number; type: string; description: string; createdAt: Date }[] = [];
  for (const u of users) {
    const count = int(1, 4);
    for (let i = 0; i < count; i++) {
      const type = pick(["earn", "earn", "redeem", "bonus"]);
      if (type === "earn") {
        loyaltyTxs.push({
          userId: u.id,
          points: int(5, 60) * 10,
          type,
          description: `کسب امتیاز از سفارش ${int(10000000, 99999999)}`,
          createdAt: daysAgo(int(1, 50), int(0, 23)),
        });
      } else if (type === "redeem") {
        loyaltyTxs.push({
          userId: u.id,
          points: -int(2, 15) * 50,
          type,
          description: "استفاده از امتیاز در پرداخت سفارش",
          createdAt: daysAgo(int(1, 50), int(0, 23)),
        });
      } else {
        loyaltyTxs.push({
          userId: u.id,
          points: pick([100, 150, 200]),
          type,
          description: pick([
            "هدیه تولد مشترکان باشگاه مشتریان",
            "امتیاز نظررسانی درباره محصولات",
            "پاداش تکمیل پروفایل",
          ]),
          createdAt: daysAgo(int(1, 60), int(0, 23)),
        });
      }
    }
  }
  await db.loyaltyTransaction.createMany({ data: loyaltyTxs });
  console.log(`   ${loyaltyTxs.length} تراکنش امتیاز ایجاد شد`);

  /* ---------- نظرسنجی‌ها ---------- */
  await db.poll.deleteMany({});
  const topProducts = await db.product.findMany({
    orderBy: { viewed: "desc" },
    take: 10,
    select: { id: true, title: true },
  });

  const pollDefs: { question: string; options: string[] }[] = [
    { question: "میزان رضایت شما از این محصول چقدر است؟", options: ["خیلی راضی", "راضی", "معمولی", "ناراضی"] },
    { question: "کدام ویژگی این محصول برای شما مهم‌تر است؟", options: ["کیفیت ساخت", "قیمت مناسب", "طراحی و ظاهر", "گارانتی و خدمات"] },
    { question: "آیا این محصول را به دیگران پیشنهاد می‌کنید؟", options: ["حتماً پیشنهاد می‌کنم", "بله، با کمی تردید", "خیر"] },
    { question: "سفارش شما در چه بازه قیمتی مناسب بوده است؟", options: ["بسیار مناسب", "مناسب", "کمی گران", "گران"] },
  ];

  const pollsToCreate = topProducts.slice(0, 8).map((p, idx) => {
    const def = pollDefs[idx % pollDefs.length];
    const options = def.options.map((text, i) => ({ id: `o${i + 1}`, text }));
    // رأی‌های واقع‌نما
    const votes: Record<string, number> = {};
    let total = 0;
    options.forEach((o, i) => {
      const v = i === 0 ? int(40, 120) : int(5, 60);
      votes[o.id] = v;
      total += v;
    });
    return {
      productId: p.id,
      question: def.question,
      options: JSON.stringify(options),
      votes: JSON.stringify(votes),
      totalVotes: total,
      active: true,
      createdAt: daysAgo(int(3, 30)),
    };
  });
  await db.poll.createMany({ data: pollsToCreate });
  console.log(`   ${pollsToCreate.length} نظرسنجی روی محصولات پربازدید ایجاد شد`);

  /* ---------- تنظیمات پیامک و ایمیل ---------- */
  await db.setting.upsert({
    where: { key: "sms" },
    update: {},
    create: {
      key: "sms",
      value: JSON.stringify({
        provider: "parsgreen",
        simulation: true,
        enabled: true,
        configs: {
          parsgreen: { apiKey: "", from: "50004000" },
          kavenegar: { apiKey: "", from: "10004346" },
          melipayamak: { username: "", password: "", from: "50004000" },
          smsir: { apiKey: "", from: "30007457" },
          ghasedak: { apiKey: "", from: "10008566" },
        },
      }),
    },
  });
  await db.setting.upsert({
    where: { key: "email" },
    update: {},
    create: {
      key: "email",
      value: JSON.stringify({
        simulation: true,
        enabled: true,
        host: "smtp.digistore.ir",
        port: 587,
        secure: false,
        username: "noreply@digistore.ir",
        password: "",
        from: "noreply@digistore.ir",
        fromName: "دیجی‌استور",
        relayUrl: "",
      }),
    },
  });
  console.log("   تنظیمات پیش‌فرض پیامک (پارس‌گرین) و ایمیل ذخیره شد");

  /* ---------- لاگ‌های نمونه پیامک و ایمیل ---------- */
  await db.smsLog.deleteMany({});
  await db.emailLog.deleteMany({});

  const smsSamples: { provider: string; to: string; message: string; template: string; status: string; response: string; createdAt: Date }[] = [];
  const providers = ["parsgreen", "parsgreen", "kavenegar", "melipayamak", "smsir", "ghasedak"];
  const templates: { text: string; template: string }[] = [
    { text: "دیجی‌استور\nمشتری گرامی، سفارش ۵۸۳۹۲۰۱۴ به مبلغ ۲,۴۵۰,۰۰۰ تومان با موفقیت ثبت شد.", template: "order-placed" },
    { text: "دیجی‌استور\nکیف پول شما به مبلغ ۱,۰۰۰,۰۰۰ تومان شارژ شد.", template: "wallet-topup" },
    { text: "دیجی‌استور\n۲۵۰ امتیاز باشگاه مشتریان به حساب شما اضافه شد!", template: "loyalty-earned" },
    { text: "دیجی‌استور\nوضعیت سفارش ۵۸۳۹۲۰۱۴ به «ارسال شده» تغییر کرد.", template: "order-status" },
    { text: "این یک پیامک آزمایشی از دیجی‌استور است ✅", template: "test" },
  ];
  for (let i = 0; i < 14; i++) {
    const t = pick(templates);
    smsSamples.push({
      provider: pick(providers),
      to: `0912${int(1000000, 9999999)}`,
      message: t.text,
      template: t.template,
      status: pick(["simulated", "simulated", "sent", "failed"]),
      response: "نمونه لاگ seed — نمایش تاریخچه سامانه اطلاع‌رسانی",
      createdAt: daysAgo(int(0, 20), int(0, 23)),
    });
  }
  await db.smsLog.createMany({ data: smsSamples });

  const emailSamples: { to: string; toName: string; subject: string; body: string; template: string; status: string; response: string; createdAt: Date }[] = [];
  const emailDefs = [
    { subject: "سفارش ۵۸۳۹۲۰۱۴ با موفقیت ثبت شد", template: "order-placed", body: "<p>سفارش شما با مبلغ <b>۲,۴۵۰,۰۰۰ تومان</b> ثبت شد.</p>" },
    { subject: "کیف پول شما شارژ شد", template: "wallet-topup", body: "<p>مبلغ <b>۱,۰۰۰,۰۰۰ تومان</b> به کیف پول شما افزوده شد.</p>" },
    { subject: "۲۵۰ امتیاز به حساب شما اضافه شد 🎁", template: "loyalty-earned", body: "<p>به مناسبت خرید اخیر، <b>۲۵۰ امتیاز</b> به حساب شما اضافه شد.</p>" },
    { subject: "کد تأیید ورود به دیجی‌استور: ۸۴۵۲۹۱", template: "otp", body: "<p>کد تأیید شما: <b>۸۴۵۲۹۱</b></p>" },
  ];
  const names = ["علی محمدی", "سارا احمدی", "رضا کریمی", "مریم حسینی", "حسین رضایی"];
  for (let i = 0; i < 10; i++) {
    const d = pick(emailDefs);
    emailSamples.push({
      to: `user${int(1, 20)}@example.com`,
      toName: pick(names),
      subject: d.subject,
      body: d.body,
      template: d.template,
      status: pick(["simulated", "simulated", "sent"]),
      response: "نمونه لاگ seed",
      createdAt: daysAgo(int(0, 20), int(0, 23)),
    });
  }
  await db.emailLog.createMany({ data: emailSamples });
  console.log(`   ${smsSamples.length} لاگ پیامک و ${emailSamples.length} لاگ ایمیل نمونه ایجاد شد`);

  /* ---------- خلاصه ---------- */
  const withBalance = await db.user.count({ where: { walletBalance: { gt: 0 } } });
  const withPoints = await db.user.count({ where: { loyaltyPoints: { gt: 0 } } });
  console.log(`\n✅ seed کامل شد:`);
  console.log(`   • ${withBalance} کاربر دارای موجودی کیف پول`);
  console.log(`   • ${withPoints} کاربر دارای امتیاز باشگاه مشتریان`);
  console.log(`   • ${pollsToCreate.length} نظرسنجی فعال`);
  console.log(`   • تنظیمات پیامک: پارس‌گرین (حالت آزمایشی)`);
  console.log(`   • تنظیمات ایمیل: SMTP داخلی (حالت آزمایشی)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
