/* ================================================================
   Seed تکمیلی تسک ۷-ب:
   ۱) سفارش‌های مارکت‌پلیس دمو (آیتم‌های دارای فروشنده)
   ۲) تسویه حساب‌های واقعی بر اساس همین سفارش‌ها
   ۳) اصلاح گفتگوهای دمو با کاربران موجود
   اجرا: bunx tsx scripts/seed-task7-orders.ts
   ================================================================ */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function daysAgo(days: number, hour = 12): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hour, (days * 17) % 60, 0, 0);
  return d;
}

async function main() {
  console.log("🌱 شروع seed تسک ۷-ب…");

  const users = await db.user.findMany({ where: { role: "user" } });
  const byPhone = new Map(users.map((u) => [u.phone, u]));
  const ali = byPhone.get("09121234567")!; // علی محمدی — مالک موبایل لند
  const sara = byPhone.get("09351112233")!; // سارا احمدی
  const mohammad = byPhone.get("09195556677")!; // محمد رضایی
  const reza = byPhone.get("09121112222")!; // رضا فروشنده — مالک گجت پرو

  /* ================= ۱) سفارش‌های مارکت‌پلیس دمو ================= */
  const sellers = await db.seller.findMany({ where: { isMarketplace: true, active: true } });
  const sellerProducts = new Map<string, { id: string; title: string; image: string; price: number; discount: number; brand: string; stock: number; preparationDays: number }[]>();
  for (const s of sellers) {
    const ps = await db.product.findMany({ where: { sellerId: s.id }, take: 8 });
    sellerProducts.set(
      s.id,
      ps.map((p) => ({
        id: p.id, title: p.title,
        image: (JSON.parse(p.images || "[]")[0] as string) || "",
        price: p.price, discount: p.discount, brand: p.brand,
        stock: p.stock, preparationDays: p.preparationDays,
      }))
    );
  }

  const statuses = ["delivered", "delivered", "delivered", "delivered", "shipped", "paid", "processing", "delivered", "delivered", "cancelled", "delivered", "shipped"];
  const buyers = [ali, sara, mohammad, ali, sara, mohammad, sara, mohammad, ali, sara, mohammad, ali];
  const address = (u: typeof ali) => ({
    title: "خانه", receiver: u.name || "خریدار", phone: u.phone,
    province: "تهران", city: "تهران", address: "خیابان ولیعصر، کوچه بهار، پلاک ۱۲", postal: "1234567890",
  });

  let created = 0;
  for (let i = 0; i < statuses.length; i++) {
    const seller = sellers[i % sellers.length];
    const products = sellerProducts.get(seller.id) || [];
    if (products.length === 0) continue;

    // ۱ تا ۳ قلم از همین فروشنده
    const nItems = 1 + (i % 3);
    const items: any[] = [];
    let total = 0;
    for (let j = 0; j < nItems; j++) {
      const p = products[(i + j * 3) % products.length];
      const qty = 1 + ((i + j) % 2);
      items.push({
        productId: p.id, title: p.title, image: p.image, brand: p.brand,
        price: p.price, discount: p.discount, qty,
        stock: p.stock, freeShipping: false,
        sellerId: seller.id, sellerName: seller.name, preparationDays: p.preparationDays,
      });
      total += Math.round(p.price * (1 - p.discount / 100)) * qty;
    }

    const shippingCost = total >= 5_000_000 ? 0 : 49_000;
    const buyer = buyers[i];
    await db.order.create({
      data: {
        userId: buyer.id,
        items: JSON.stringify(items),
        total,
        discountTotal: 0,
        payable: total + shippingCost,
        status: statuses[i],
        paymentMethod: i % 3 === 0 ? "online" : "cod",
        gateway: i % 3 === 0 ? "saderat" : null,
        paymentRef: i % 3 === 0 ? `PAY-${100000 + i}` : null,
        address: JSON.stringify(address(buyer)),
        shippingMethod: "standard",
        shippingCost,
        createdAt: daysAgo(2 + i * 2),
      },
    });
    created++;
  }
  console.log(`✅ ${created} سفارش مارکت‌پلیس دمو ساخته شد`);

  /* ================= ۲) تسویه حساب‌ها ================= */
  await db.sellerSettlement.deleteMany({}); // پاک‌سازی تسویه‌های قبلی (این اسکریپت یک‌بار مصرف است)

  const mkSellers = await db.seller.findMany({ where: { isMarketplace: true } });
  const orders = await db.order.findMany({
    where: { status: { not: "cancelled" } },
    orderBy: { createdAt: "asc" },
  });

  interface Item { sellerId?: string | null; qty?: number; price?: number; discount?: number }
  const perSeller = new Map<string, { orders: Map<string, { date: Date; gross: number; items: number }> }>();
  for (const o of orders) {
    let items: Item[] = [];
    try { items = JSON.parse(o.items || "[]"); } catch { items = []; }
    for (const it of items) {
      if (!it.sellerId) continue;
      const qty = Math.max(1, Number(it.qty) || 1);
      const unit = Math.round((Number(it.price) || 0) * (1 - (Number(it.discount) || 0) / 100));
      const bucket = perSeller.get(it.sellerId) || { orders: new Map() };
      const cur = bucket.orders.get(o.id) || { date: o.createdAt, gross: 0, items: 0 };
      cur.gross += unit * qty;
      cur.items += qty;
      bucket.orders.set(o.id, cur);
      perSeller.set(it.sellerId, bucket);
    }
  }

  let idx = 0;
  for (const s of mkSellers) {
    const data = perSeller.get(s.id);
    if (!data || data.orders.size === 0) continue;
    const gross = Array.from(data.orders.values()).reduce((a, b) => a + b.gross, 0);
    const commission = Math.round((gross * s.commission) / 100);
    const statuses2 = ["paid", "approved", "pending"];
    const status = statuses2[idx % statuses2.length];
    const periodTo = daysAgo(3);
    const periodFrom = daysAgo(30);
    await db.sellerSettlement.create({
      data: {
        sellerId: s.id,
        invoiceNo: `ST-2609-${String(idx + 1).padStart(3, "0")}`,
        periodFrom,
        periodTo,
        orderCount: data.orders.size,
        grossSales: gross,
        commissionAmount: commission,
        refundAmount: 0,
        netPayout: gross - commission,
        status,
        paidAt: status === "paid" ? daysAgo(1) : null,
        breakdown: JSON.stringify(
          Array.from(data.orders.entries()).map(([oid, v]) => ({
            orderId: oid,
            date: v.date.toISOString(),
            itemsCount: v.items,
            gross: v.gross,
            commission: Math.round((v.gross * s.commission) / 100),
            net: v.gross - Math.round((v.gross * s.commission) / 100),
          }))
        ),
        note: status === "paid" ? "واریز به شماره شبا ثبت‌شده انجام شد" : null,
      },
    });
    idx++;
  }
  console.log(`✅ ${idx} تسویه حساب بر اساس سفارش‌های واقعی ساخته شد`);

  /* ================= ۳) اصلاح گفتگوهای دمو ================= */
  await db.chatMessage.deleteMany({});
  await db.chatConversation.deleteMany({});

  const gadgetPro = await db.seller.findUnique({ where: { slug: "gadget-pro" } });
  const mobileLand = await db.seller.findUnique({ where: { slug: "mobile-land" } });

  if (gadgetPro) {
    const gProduct = await db.product.findFirst({ where: { sellerId: gadgetPro.id } });
    const conv1 = await db.chatConversation.create({
      data: {
        buyerId: sara.id,
        sellerId: gadgetPro.id,
        productId: gProduct?.id || null,
        productTitle: gProduct?.title || null,
        lastMessage: "بله حتماً، امروز ارسال می‌کنم 🙏",
        lastMessageAt: daysAgo(0, 10),
        unreadForBuyer: 1,
        unreadForSeller: 0,
      },
    });
    const msgs1 = [
      { senderId: sara.id, senderType: "buyer", body: "سلام، وقت بخیر 🌸 این کالا اورجینال هست؟", at: daysAgo(0, 9) },
      { senderId: reza.id, senderType: "seller", body: "سلام، وقت شما هم بخیر. بله کاملاً اورجینال با ۱۸ ماه گارانتی شرکتی است.", at: daysAgo(0, 10) },
      { senderId: sara.id, senderType: "buyer", body: "عالیه! امکان ارسال امروز هست؟", at: daysAgo(0, 10) },
      { senderId: reza.id, senderType: "seller", body: "بله حتماً، امروز ارسال می‌کنم 🙏", at: daysAgo(0, 10) },
    ];
    for (const m of msgs1) {
      await db.chatMessage.create({
        data: { conversationId: conv1.id, senderId: m.senderId, senderType: m.senderType, body: m.body, createdAt: m.at },
      });
    }
  }

  if (mobileLand) {
    const mProduct = await db.product.findFirst({ where: { sellerId: mobileLand.id } });
    const conv2 = await db.chatConversation.create({
      data: {
        buyerId: mohammad.id,
        sellerId: mobileLand.id,
        productId: mProduct?.id || null,
        productTitle: mProduct?.title || null,
        lastMessage: "سفارش‌تون ثبت شد، فردا ارسال می‌شه ✅",
        lastMessageAt: daysAgo(1, 14),
        unreadForBuyer: 0,
        unreadForSeller: 1,
      },
    });
    const msgs2 = [
      { senderId: mohammad.id, senderType: "buyer", body: "سلام، رنگ آبی این مدل موجوده؟", at: daysAgo(1, 13) },
      { senderId: ali.id, senderType: "seller", body: "سلام، بله موجود است. تا پایان امروز ثبت کنید فردا می‌رسد.", at: daysAgo(1, 14) },
      { senderId: mohammad.id, senderType: "buyer", body: "ثبت کردم، ممنون از پیگیری‌تون 🌹", at: daysAgo(1, 14) },
      { senderId: ali.id, senderType: "seller", body: "سفارش‌تون ثبت شد، فردا ارسال می‌شه ✅", at: daysAgo(1, 14) },
    ];
    for (const m of msgs2) {
      await db.chatMessage.create({
        data: { conversationId: conv2.id, senderId: m.senderId, senderType: m.senderType, body: m.body, createdAt: m.at },
      });
    }
  }
  console.log("✅ ۲ گفتگوی دمو اصلاح شد");

  console.log("🎉 seed ۷-ب کامل شد!");
}

main()
  .catch((e) => {
    console.error("❌ خطا:", e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
