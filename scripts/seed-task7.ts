/* ================================================================
   Seed تسک ۷:
   ۱) کتابخانه تصاویر (MediaAsset) از عکس محصولات و دسته‌ها
   ۲) منوهای داینامیک پیش‌فرض (هدر + فوتر + موبایل)
   ۳) حساب کاربری مالک فروشندگان + اتصال ownerId
   ۴) تسویه حساب‌های دمو برای فروشندگان مارکت‌پلیس
   ۵) گفتگوهای دمو خریدار ↔ فروشنده
   اجرا: bunx tsx scripts/seed-task7.ts
   ================================================================ */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";

const db = new PrismaClient();

function daysAgo(days: number): Date {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d;
}

async function main() {
  console.log("🌱 شروع seed تسک ۷…");

  /* ================= ۱) کتابخانه تصاویر ================= */
  const existingMedia = await db.mediaAsset.count();
  if (existingMedia === 0) {
    const products = await db.product.findMany({ select: { images: true, title: true } });
    const categories = await db.category.findMany({ select: { image: true, title: true } });

    const seen = new Set<string>();
    let count = 0;

    for (const p of products) {
      let imgs: string[] = [];
      try { imgs = JSON.parse(p.images || "[]"); } catch { imgs = []; }
      for (const url of imgs) {
        if (!url || seen.has(url)) continue;
        seen.add(url);
        await db.mediaAsset.create({
          data: {
            url,
            title: p.title.slice(0, 60),
            folder: "products",
            size: 0,
          },
        });
        count++;
      }
    }

    for (const c of categories) {
      if (!c.image || seen.has(c.image)) continue;
      seen.add(c.image);
      await db.mediaAsset.create({
        data: { url: c.image, title: `دسته ${c.title}`, folder: "categories", size: 0 },
      });
      count++;
    }
    console.log(`✅ ${count} تصویر به کتابخانه اضافه شد`);
  } else {
    console.log(`⏭️ کتابخانه از قبل ${existingMedia} تصویر دارد`);
  }

  /* ================= ۲) منوهای داینامیک پیش‌فرض ================= */
  const menuCount = await db.menu.count();
  if (menuCount === 0) {
    const menus: { label: string; url: string; icon: string | null; location: string; sortOrder: number }[] = [
      // نوار دسترسی سریع هدر (زیر منوی دسته‌ها)
      { label: "پیشنهاد شگفت‌انگیز", url: "amazing", icon: "🔥", location: "header", sortOrder: 1 },
      { label: "پرفروش‌ترین‌ها", url: "best", icon: "🏆", location: "header", sortOrder: 2 },
      { label: "مارکت‌پلیس", url: "sellers", icon: "🏬", location: "header", sortOrder: 3 },
      { label: "باشگاه مشتریان", url: "loyalty", icon: "👑", location: "header", sortOrder: 4 },
      { label: "گردونه شانس", url: "gamification", icon: "🎰", location: "header", sortOrder: 5 },
      { label: "پیگیری سفارش", url: "orders", icon: "📦", location: "header", sortOrder: 6 },

      // فوتر — ستون «با دیجی‌استور»
      { label: "اتاق خبر دیجی‌استور", url: "home", icon: null, location: "footer-corp", sortOrder: 1 },
      { label: "فروش در دیجی‌استور مارکت", url: "sellers", icon: null, location: "footer-corp", sortOrder: 2 },
      { label: "فرصت‌های شغلی", url: "home", icon: null, location: "footer-corp", sortOrder: 3 },
      { label: "تماس با دیجی‌استور", url: "home", icon: null, location: "footer-corp", sortOrder: 4 },
      { label: "درباره دیجی‌استور", url: "home", icon: null, location: "footer-corp", sortOrder: 5 },

      // فوتر — ستون «خدمات مشتریان»
      { label: "پاسخ به پرسش‌های متداول", url: "home", icon: null, location: "footer-help", sortOrder: 1 },
      { label: "رویه‌های بازگرداندن کالا", url: "returns", icon: null, location: "footer-help", sortOrder: 2 },
      { label: "شرایط استفاده", url: "home", icon: null, location: "footer-help", sortOrder: 3 },
      { label: "حریم خصوصی", url: "home", icon: null, location: "footer-help", sortOrder: 4 },
      { label: "گزارش باگ", url: "home", icon: null, location: "footer-help", sortOrder: 5 },

      // فوتر — ستون «راهنمای خرید»
      { label: "نحوه ثبت سفارش", url: "home", icon: null, location: "footer-guide", sortOrder: 1 },
      { label: "رویه ارسال سفارش", url: "orders", icon: null, location: "footer-guide", sortOrder: 2 },
      { label: "شیوه‌های پرداخت", url: "home", icon: null, location: "footer-guide", sortOrder: 3 },
      { label: "پیگیری سفارش", url: "orders", icon: null, location: "footer-guide", sortOrder: 4 },
      { label: "فروشندگان مارکت‌پلیس", url: "sellers", icon: null, location: "footer-guide", sortOrder: 5 },

      // منوی کشویی موبایل
      { label: "پیشنهاد شگفت‌انگیز", url: "amazing", icon: "🔥", location: "mobile", sortOrder: 1 },
      { label: "مارکت‌پلیس", url: "sellers", icon: "🏬", location: "mobile", sortOrder: 2 },
      { label: "باشگاه مشتریان", url: "loyalty", icon: "👑", location: "mobile", sortOrder: 3 },
      { label: "پیگیری سفارش", url: "orders", icon: "📦", location: "mobile", sortOrder: 4 },
      { label: "پیام‌های من", url: "chat", icon: "💬", location: "mobile", sortOrder: 5 },
    ];
    for (const m of menus) {
      await db.menu.create({ data: m });
    }
    console.log(`✅ ${menus.length} آیتم منو ساخته شد`);
  } else {
    console.log(`⏭️ منوها از قبل وجود دارند (${menuCount})`);
  }

  /* ================= ۳) حساب مالک فروشندگان ================= */
  // کاربر دمو فروشنده: مالک «گجت پرو» — رمز با Argon2id هش می‌شود
  const vendorUser = await db.user.upsert({
    where: { phone: "09121112222" },
    update: {},
    create: {
      phone: "09121112222",
      name: "رضا فروشنده",
      password: await hashPassword("vendor1234"),
      email: "vendor@digistore.ir",
      role: "user",
      walletBalance: 2_500_000,
    },
  });

  const gadgetPro = await db.seller.findUnique({ where: { slug: "gadget-pro" } });
  if (gadgetPro) {
    await db.seller.update({
      where: { id: gadgetPro.id },
      data: {
        ownerId: vendorUser.id,
        phone: "09121112222",
        email: "seller@gadgetpro.ir",
        city: "تهران",
        bankAccount: "IR820540102670020811909002",
        note: "فروشنده برتر لوازم جانبی — تسویه دوهفتگی",
      },
    });
    console.log("✅ مالکیت «گجت پرو» به رضا فروشنده متصل شد (09121112222/vendor1234)");
  }

  // سارا (کاربر دمو اصلی) مالک «موبایل لند»
  const sara = await db.user.findUnique({ where: { phone: "09121234567" } });
  const mobileLand = await db.seller.findUnique({ where: { slug: "mobile-land" } });
  if (sara && mobileLand && !mobileLand.ownerId) {
    await db.seller.update({
      where: { id: mobileLand.id },
      data: {
        ownerId: sara.id,
        phone: sara.phone,
        email: "mobileland@digistore.ir",
        city: "تهران",
        bankAccount: "IR120570028180010301114001",
        note: "تخصصی موبایل و تبلت",
      },
    });
    console.log("✅ مالکیت «موبایل لند» به سارا متصل شد");
  }

  // اطلاعات تماس سایر فروشندگان (جزئیات بالا در پنل ادمین)
  const contactInfo: Record<string, { phone: string; email: string; city: string; bankAccount: string }> = {
    "rafah-home": { phone: "02133445566", email: "info@rafah-home.ir", city: "تهران", bankAccount: "IR450170000000123456789001" },
    "style-plus": { phone: "02144556677", email: "sales@styleplus.ir", city: "اصفهان", bankAccount: "IR330620000000198765432001" },
    "asil-goods": { phone: "05133445566", email: "tools@asilgoods.ir", city: "مشهد", bankAccount: "IR760120000000456789123001" },
  };
  for (const [slug, info] of Object.entries(contactInfo)) {
    await db.seller.update({ where: { slug }, data: info });
  }
  console.log("✅ اطلاعات تماس/بانکی فروشندگان تکمیل شد");

  /* ================= ۴) تسویه حساب‌های دمو ================= */
  const settleCount = await db.sellerSettlement.count();
  if (settleCount === 0) {
    const mkSellers = await db.seller.findMany({ where: { isMarketplace: true } });
    const orders = await db.order.findMany({
      where: { status: { not: "cancelled" } },
      orderBy: { createdAt: "asc" },
    });

    // فروش هر فروشنده از آیتم‌های سفارش
    interface Item { sellerId?: string | null; qty?: number; price?: number; discount?: number }
    const perSeller = new Map<string, { orders: Set<string>; gross: number }>();
    for (const o of orders) {
      let items: Item[] = [];
      try { items = JSON.parse(o.items || "[]"); } catch { items = []; }
      for (const it of items) {
        if (!it.sellerId) continue;
        const qty = Math.max(1, Number(it.qty) || 1);
        const unit = Math.round((Number(it.price) || 0) * (1 - (Number(it.discount) || 0) / 100));
        const cur = perSeller.get(it.sellerId) || { orders: new Set<string>(), gross: 0 };
        cur.orders.add(o.id);
        cur.gross += unit * qty;
        perSeller.set(it.sellerId, cur);
      }
    }

    let idx = 0;
    for (const s of mkSellers) {
      const data = perSeller.get(s.id);
      if (!data || data.gross < 1_000_000) continue;
      const gross = data.gross;
      const commission = Math.round((gross * s.commission) / 100);
      const statuses = ["paid", "paid", "pending", "approved"];
      const status = statuses[idx % statuses.length];
      const periodTo = daysAgo(5 + idx * 3);
      const periodFrom = new Date(periodTo);
      periodFrom.setDate(periodFrom.getDate() - 14);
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
          paidAt: status === "paid" ? daysAgo(2 + idx) : null,
          breakdown: JSON.stringify(
            Array.from(data.orders).slice(0, 20).map((oid) => ({
              orderId: oid,
              date: daysAgo(6 + idx).toISOString(),
              itemsCount: 2,
              gross: Math.round(gross / Math.max(1, data.orders.size)),
              commission: Math.round(commission / Math.max(1, data.orders.size)),
              net: Math.round((gross - commission) / Math.max(1, data.orders.size)),
            }))
          ),
          note: status === "paid" ? "واریز به شماره شبا ثبت‌شده انجام شد" : null,
        },
      });
      idx++;
    }
    console.log(`✅ ${idx} تسویه حساب دمو ساخته شد`);
  } else {
    console.log(`⏭️ تسویه‌ها از قبل وجود دارند (${settleCount})`);
  }

  /* ================= ۵) گفتگوهای دمو خریدار ↔ فروشنده ================= */
  const chatCount = await db.chatConversation.count();
  if (chatCount === 0 && gadgetPro && mobileLand) {
    // گفتگو ۱: سارا (خریدار) ↔ گجت پرو درباره یک محصول
    const gProduct = await db.product.findFirst({ where: { sellerId: gadgetPro.id } });
    const conv1 = await db.chatConversation.create({
      data: {
        buyerId: sara!.id,
        sellerId: gadgetPro.id,
        productId: gProduct?.id || null,
        productTitle: gProduct?.title || null,
        lastMessage: "بله حتماً، امروز ارسال می‌کنم 🙏",
        lastMessageAt: daysAgo(0),
        unreadForBuyer: 1,
        unreadForSeller: 0,
      },
    });
    const msgs1 = [
      { senderId: sara!.id, senderType: "buyer", body: "سلام، وقت بخیر 🌸 این هدفون اورجینال هست؟", at: daysAgo(0) },
      { senderId: vendorUser.id, senderType: "seller", body: "سلام، وقت شما هم بخیر. بله کاملاً اورجینال با ۱۸ ماه گارانتی شرکتی است.", at: daysAgo(0) },
      { senderId: sara!.id, senderType: "buyer", body: "عالیه! امکان ارسال امروز هست؟", at: daysAgo(0) },
      { senderId: vendorUser.id, senderType: "seller", body: "بله حتماً، امروز ارسال می‌کنم 🙏", at: daysAgo(0) },
    ];
    for (let i = 0; i < msgs1.length; i++) {
      await db.chatMessage.create({
        data: {
          conversationId: conv1.id,
          senderId: msgs1[i].senderId,
          senderType: msgs1[i].senderType,
          body: msgs1[i].body,
          createdAt: msgs1[i].at,
        },
      });
    }

    // گفتگو ۲: کاربر دمو ↔ موبایل لند (خوانده‌شده)
    const demo = await db.user.findFirst({ where: { phone: "09120001111" } });
    const mProduct = await db.product.findFirst({ where: { sellerId: mobileLand.id } });
    if (demo) {
      const conv2 = await db.chatConversation.create({
        data: {
          buyerId: demo.id,
          sellerId: mobileLand.id,
          productId: mProduct?.id || null,
          productTitle: mProduct?.title || null,
          lastMessage: "ممنون از پیگیری‌تون 🌹",
          lastMessageAt: daysAgo(1),
          unreadForBuyer: 0,
          unreadForSeller: 0,
        },
      });
      const msgs2 = [
        { senderId: demo.id, senderType: "buyer", body: "سلام، رنگ آبی این گوشی موجوده؟", at: daysAgo(1) },
        { senderId: sara!.id, senderType: "seller", body: "سلام، بله موجود است. تا پایان امروز ثبت کنید فردا می‌رسد.", at: daysAgo(1) },
        { senderId: demo.id, senderType: "buyer", body: "ممنون از پیگیری‌تون 🌹", at: daysAgo(1) },
      ];
      for (const m of msgs2) {
        await db.chatMessage.create({
          data: { conversationId: conv2.id, senderId: m.senderId, senderType: m.senderType, body: m.body, createdAt: m.at },
        });
      }
    }
    console.log("✅ ۲ گفتگوی دمو ساخته شد");
  } else {
    console.log(`⏭️ گفتگوها از قبل وجود دارند (${chatCount})`);
  }

  console.log("🎉 seed تسک ۷ کامل شد!");
}

main()
  .catch((e) => {
    console.error("❌ خطا در seed تسک ۷:", e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
