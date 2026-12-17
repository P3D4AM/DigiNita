/* ================================================================
   Seed تسک ۶: مارکت‌پلیس + حمل‌ونقل + مرجوعی + اعلان‌های دمو
   اجرا: bunx tsx scripts/seed-task6.ts
   ================================================================ */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function faDateDaysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

function pick<T>(arr: T[], seed: number): T {
  return arr[seed % arr.length];
}

async function main() {
  console.log("🌱 شروع seed تسک ۶…");

  /* ================= ۱) فروشندگان ================= */
  const digistore = await db.seller.upsert({
    where: { slug: "digistore" },
    update: {},
    create: {
      name: "دیجی‌استور",
      slug: "digistore",
      logo: "🏬",
      color: "#ef4056",
      description: "فروشگاه رسمی دیجی‌استور با بیش از یک میلیون کالا و ارسال سریع از انبار مرکزی",
      rating: 96,
      shipOnTime: 97,
      responseHours: 2,
      isMarketplace: false,
      commission: 0,
    },
  });

  const marketplaceSellers = [
    { name: "موبایل لند", slug: "mobile-land", logo: "📱", color: "#0ea5e9", description: "تخصصی فروش انواع گوشی موبایل و تبلت با ضمانت اصالت کالا", rating: 93, shipOnTime: 92, responseHours: 3, commission: 6 },
    { name: "گجت پرو", slug: "gadget-pro", logo: "🎧", color: "#8b5cf6", description: "لوازم جانبی هوشمند، هدفون و ساعت هوشمند با بهترین قیمت بازار", rating: 91, shipOnTime: 89, responseHours: 4, commission: 8 },
    { name: "خانه و آشپزخانه رفاه", slug: "rafah-home", logo: "🏠", color: "#16a34a", description: "لوازم خانگی برندهای معتبر با گارانتی رسمی و نصب رایگان در تهران", rating: 95, shipOnTime: 94, responseHours: 6, commission: 10 },
    { name: "استایل پلاس", slug: "style-plus", logo: "👕", color: "#ec4899", description: "پوشاک ترند فصل با امکان تعویض سایز رایگان", rating: 88, shipOnTime: 90, responseHours: 5, commission: 12 },
    { name: "کالای اصیل", slug: "asil-goods", logo: "🛠️", color: "#f59e0b", description: "ابزار و لوازم فنی با ۱۵ سال سابقه در بازار ایران", rating: 90, shipOnTime: 87, responseHours: 8, commission: 9 },
  ];

  const sellers = [digistore];
  for (const s of marketplaceSellers) {
    sellers.push(
      await db.seller.upsert({ where: { slug: s.slug }, update: {}, create: s })
    );
  }
  console.log(`✅ ${sellers.length} فروشنده آماده شد`);

  /* ================= ۲) تخصیص فروشنده + زمان آماده‌سازی به محصولات ================= */
  const products = await db.product.findMany();
  let i = 0;
  let marketplaceCount = 0;
  for (const p of products) {
    // ~۶۰٪ محصولات به فروشندگان مارکت‌پلیس، بقیه دیجی‌استور رسمی
    const useMarketplace = i % 5 < 3;
    if (useMarketplace) {
      const seller = pick(sellers.slice(1), i);
      await db.product.update({
        where: { id: p.id },
        data: { sellerId: seller.id, preparationDays: (i % 4) as number }, // ۰ تا ۳ روز
      });
      marketplaceCount++;
    } else {
      await db.product.update({
        where: { id: p.id },
        data: { sellerId: null, preparationDays: (i % 3) as number },
      });
    }
    i++;
  }
  console.log(`✅ ${marketplaceCount} از ${products.length} محصول به مارکت‌پلیس اختصاص یافت + preparationDays`);

  /* ================= ۳) درخواست‌های فروشندگی ================= */
  const users = await db.user.findMany({ where: { role: "user" } });
  const demoUser = users.find((u) => u.phone === "09121234567") || users[0];

  await db.sellerRequest.deleteMany({});
  const requests = [
    { userId: demoUser.id, storeName: "دیجی‌ گیم", phone: "09121234567", email: "info@digigame.ir", categories: "کنسول بازی، گیمینگ، لوازم جانبی", description: "واردات رسمی کنسول و لوازم گیمینگ با ۸ سال سابقه", status: "pending" },
    { userId: users[1]?.id || demoUser.id, storeName: "کالای دیجیتال پارس", phone: "09351112233", email: "sales@parsdigital.ir", categories: "لپ‌تاپ، کامپیوتر، قطعات", description: "نمایندگی رسمی چند برند لپ‌تاپ در بازار تهران", status: "pending" },
    { userId: users[2]?.id || demoUser.id, storeName: "آرایشی بیوتی", phone: "09195556677", categories: "آرایشی، بهداشتی، مراقبت پوست", description: "فروش آنلاین محصولات آرایشی اورجینال", status: "pending" },
    { userId: users[1]?.id || demoUser.id, storeName: "اسپرت شاپ", phone: "09121110000", categories: "ورزشی، پوشاک", description: "لوازم ورزشی و باشگاهی", status: "rejected", adminNote: "مدارک کسب‌وکار کامل نیست؛ پس از تکمیل مجدد ارسال کنید." },
  ];
  for (const r of requests) {
    await db.sellerRequest.create({ data: r });
  }
  console.log(`✅ ${requests.length} درخواست فروشندگی ثبت شد (۳ در انتظار)`);

  /* ================= ۴) مرسوله‌ها برای سفارش‌های موجود ================= */
  const carriers = ["post_express", "tipax", "chapar", "post", "peyk"];
  const shippableOrders = await db.order.findMany({
    where: { status: { in: ["paid", "shipped", "delivered"] } },
    orderBy: { createdAt: "desc" },
    take: 14,
  });

  await db.shipment.deleteMany({});
  let shipmentCount = 0;
  for (let j = 0; j < shippableOrders.length; j++) {
    const o = shippableOrders[j];
    const carrierId = pick(carriers, j + 3);
    // وضعیت مرسوله هماهنگ با وضعیت سفارش
    const status =
      o.status === "delivered" ? pick(["delivered", "delivered", "out_for_delivery"], j)
      : o.status === "shipped" ? pick(["in_transit", "picked_up"], j)
      : pick(["registered", "packed"], j);

    const events: { status: string; label: string; at: string; note?: string }[] = [];
    const flow = ["registered", "packed", "picked_up", "in_transit", "out_for_delivery", "delivered"];
    const labels: Record<string, string> = {
      registered: "ثبت مرسوله", packed: "بسته‌بندی شد", picked_up: "تحویل به پیک/پست",
      in_transit: "در مسیر", out_for_delivery: "تحویل به پیک محلی", delivered: "تحویل شد",
    };
    const upTo = flow.indexOf(status);
    for (let k = 0; k <= upTo; k++) {
      events.push({
        status: flow[k],
        label: labels[flow[k]],
        at: faDateDaysAgo(6 - k).toISOString(),
        note: k === 0 ? "مرسوله در سامانه حمل ثبت شد" : undefined,
      });
    }

    const from = new Date(); from.setDate(from.getDate() + 1);
    const to = new Date(); to.setDate(to.getDate() + 3);

    await db.shipment.create({
      data: {
        orderId: o.id,
        userId: o.userId,
        carrierId,
        trackingCode: `${pick(["TP", "CH", "DS", "PJ"], j)}${(Date.now() + j * 137).toString().slice(-9)}`,
        status,
        events: JSON.stringify(events),
        cost: pick([29000, 49000, 79000, 0], j),
        estimatedFrom: from,
        estimatedTo: to,
      },
    });
    shipmentCount++;
  }
  console.log(`✅ ${shipmentCount} مرسوله با تایم‌لاین ایجاد شد`);

  /* ================= ۵) درخواست‌های مرجوعی ================= */
  await db.returnRequest.deleteMany({});
  const deliveredOrders = await db.order.findMany({
    where: { status: "delivered" },
    orderBy: { createdAt: "desc" },
    take: 5,
  });

  if (deliveredOrders.length >= 4) {
    const mkReturn = async (
      idx: number,
      status: string,
      reason: string,
      refundMethod: string,
      adminNote?: string
    ) => {
      const o = deliveredOrders[idx];
      const items = (JSON.parse(o.items) as any[]).slice(0, 1).map((it) => ({
        productId: it.productId,
        title: it.title,
        image: it.image,
        qty: 1,
        price: it.discount ? Math.round((it.price * (100 - it.discount)) / 100 / 1000) * 1000 : it.price,
      }));
      const amount = items.reduce((s, it) => s + it.price * it.qty, 0);
      await db.returnRequest.create({
        data: {
          userId: o.userId,
          orderId: o.id,
          items: JSON.stringify(items),
          reason,
          description: "کالا دقیقاً مطابق توضیحات ارسال نشده بود.",
          refundMethod,
          status,
          refundAmount: amount,
          adminNote,
          createdAt: faDateDaysAgo(idx + 1),
        },
      });
      // بازپرداخت واقعی به کیف پول
      if (status === "refunded") {
        await db.user.update({ where: { id: o.userId }, data: { walletBalance: { increment: amount } } });
        await db.walletTransaction.create({
          data: {
            userId: o.userId,
            amount,
            type: "refund",
            description: `بازپرداخت مرجوعی سفارش ${o.id.slice(-8)} (seed)`,
            orderId: o.id,
          },
        });
      }
    };

    await mkReturn(0, "pending", "changed_mind", "wallet");
    await mkReturn(1, "approved", "damaged", "wallet", "کالا دریافت شد و در حال بررسی کارشناسان است.");
    await mkReturn(2, "refunded", "defective", "wallet", "بررسی شد؛ ایراد فنی تأیید و مبلغ واریز گردید.");
    await mkReturn(3, "rejected", "not_as_described", "card", "مغایرتی مشاهده نشد؛ کالا مطابق توضیحات سایت ارسال شده بود.");
    console.log("✅ ۴ درخواست مرجوعی (در انتظار/تأیید/بازپرداخت‌شده/ردشده) + واریز کیف پول");
  }

  /* ================= ۶) اعلان‌های دمو برای کاربر اصلی ================= */
  await db.notification.deleteMany({});
  const notifications = [
    { type: "order", title: "سفارش شما با موفقیت ثبت شد", body: `سفارش ${deliveredOrders[0]?.id.slice(-8) || "12345678"} ثبت شد و در حال آماده‌سازی است.`, icon: "package", link: "orders", read: false, daysAgo: 0.02 },
    { type: "shipping", title: "وضعیت مرسوله سفارش شما", body: "مرسوله شما بسته‌بندی شد | حمل با پست پیشتاز | کد رهگیری: PJ123456789", icon: "truck", link: "orders", read: false, daysAgo: 0.04 },
    { type: "return", title: "درخواست مرجوعی شما ثبت شد", body: "درخواست مرجوعی شما ثبت شد و تا ۲۴ ساعت بررسی می‌شود.", icon: "rotate-ccw", link: "returns", read: false, daysAgo: 0.1 },
    { type: "wallet", title: "کیف پول شما شارژ شد", body: "مبلغ ۲٬۰۰۰٬۰۰۰ تومان به کیف پول شما افزوده شد.", icon: "wallet", link: "wallet", read: true, daysAgo: 1 },
    { type: "loyalty", title: "۱۸۶ امتیاز باشگاه مشتریان دریافت کردید", body: "موجودی امتیاز شما: ۲٬۱۸۶ — امتیازها را در پرداخت بعدی استفاده کنید.", icon: "award", link: "loyalty", read: true, daysAgo: 2 },
    { type: "seller", title: "درخواست فروشندگی ثبت شد", body: "درخواست شما برای فروشگاه «دیجی‌ گیم» ثبت شد و تا ۴۸ ساعت بررسی می‌شود.", icon: "store", link: "sellers", read: true, daysAgo: 3 },
    { type: "system", title: "به دیجی‌استور خوش آمدید! 🎉", body: "با کد تخفیف WELCOME100 اولین خرید خود را با ۱۰۰ هزار تومان تخفیف انجام دهید.", icon: "bell", link: undefined, read: true, daysAgo: 5 },
  ];
  for (const n of notifications) {
    const d = new Date();
    d.setHours(d.getHours() - Math.round(n.daysAgo * 24));
    await db.notification.create({
      data: {
        userId: demoUser.id,
        type: n.type,
        title: n.title,
        body: n.body,
        icon: n.icon,
        link: n.link || null,
        read: n.read,
        createdAt: d,
      },
    });
  }
  console.log(`✅ ${notifications.length} اعلان برای ${demoUser.name || demoUser.phone} ثبت شد (۳ خوانده‌نشده)`);

  console.log("\n🎉 seed تسک ۶ کامل شد!");
  console.log("دمو: کاربر 09121234567 / demo1234 — مدیر با ADMIN_PHONE/ADMIN_PASSWORD و scripts/seed-admin.ts ساخته می‌شود");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
