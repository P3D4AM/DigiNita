import { db } from "../src/lib/db";
import { levelOf, checkBadges, ensureReferralCode, periodKeyFor } from "../src/lib/gamify";

/* ================================================================
   Seed گیمیفیکیشن: ماموریت‌ها، نشان‌ها، جوایز گردونه،
   XP/استریک کاربران و پیشرفت نمونه
   ================================================================ */

const MISSIONS = [
  // ===== روزانه =====
  { key: "daily_checkin", title: "حضور روزانه", description: "هر روز سر بزنید و جایزه بگیرید", type: "daily", event: "checkin", goal: 1, xpReward: 10, pointsReward: 10, spinReward: 0, icon: "🔥", sortOrder: 1 },
  { key: "daily_view", title: "کاوشگر امروز", description: "۳ محصول را مشاهده کنید", type: "daily", event: "product_view", goal: 3, xpReward: 15, pointsReward: 15, spinReward: 0, icon: "🧭", sortOrder: 2 },
  { key: "daily_cart", title: "آماده خرید", description: "یک کالا به سبد خرید اضافه کنید", type: "daily", event: "add_to_cart", goal: 1, xpReward: 10, pointsReward: 10, spinReward: 0, icon: "🛒", sortOrder: 3 },
  { key: "daily_review", title: "نظر امروز", description: "برای یک کالا دیدگاه ثبت کنید", type: "daily", event: "review", goal: 1, xpReward: 30, pointsReward: 30, spinReward: 0, icon: "⭐", sortOrder: 4 },
  // ===== هفتگی =====
  { key: "weekly_orders", title: "خریدار هفته", description: "این هفته ۲ سفارش ثبت کنید", type: "weekly", event: "order", goal: 2, xpReward: 80, pointsReward: 100, spinReward: 1, icon: "📦", sortOrder: 5 },
  { key: "weekly_reviews", title: "منتقد هفته", description: "این هفته ۳ دیدگاه ثبت کنید", type: "weekly", event: "review", goal: 3, xpReward: 60, pointsReward: 60, spinReward: 0, icon: "📝", sortOrder: 6 },
  { key: "weekly_spin", title: "شانس‌آزمایی", description: "گردونه شانس را بچرخانید", type: "weekly", event: "spin", goal: 1, xpReward: 15, pointsReward: 10, spinReward: 0, icon: "🎡", sortOrder: 7 },
  { key: "weekly_compare", title: "مقایسه‌گر حرفه‌ای", description: "این هفته ۲ محصول را مقایسه کنید", type: "weekly", event: "compare", goal: 2, xpReward: 20, pointsReward: 15, spinReward: 0, icon: "⚖️", sortOrder: 8 },
  { key: "weekly_poll", title: "نظرسنج هفته", description: "در ۲ نظرسنجی شرکت کنید", type: "weekly", event: "poll_vote", goal: 2, xpReward: 25, pointsReward: 20, spinReward: 0, icon: "🗳", sortOrder: 9 },
  { key: "weekly_question", title: "پرسشگر هفته", description: "این هفته ۲ پرسش ثبت کنید", type: "weekly", event: "question", goal: 2, xpReward: 30, pointsReward: 25, spinReward: 0, icon: "❓", sortOrder: 10 },
];

const BADGES = [
  { key: "first_order", title: "اولین قدم", description: "اولین خرید خود را انجام دهید", icon: "🛍️", color: "#ef4056", category: "shopping", xpReward: 20, pointsReward: 50, sortOrder: 1 },
  { key: "orders_5", title: "خریدار فعال", description: "۵ سفارش ثبت کنید", icon: "📦", color: "#f59e0b", category: "shopping", xpReward: 50, pointsReward: 150, sortOrder: 2 },
  { key: "orders_15", title: "خریدار حرفه‌ای", description: "۱۵ سفارش ثبت کنید", icon: "🚀", color: "#10b981", category: "shopping", xpReward: 150, pointsReward: 500, sortOrder: 3 },
  { key: "reviews_10", title: "منتظر طلایی", description: "۱۰ دیدگاه ثبت کنید", icon: "⭐", color: "#d97706", category: "social", xpReward: 60, pointsReward: 200, sortOrder: 4 },
  { key: "reviews_25", title: "نویسنده برتر", description: "۲۵ دیدگاه ثبت کنید", icon: "📝", color: "#8b5cf6", category: "social", xpReward: 150, pointsReward: 500, sortOrder: 5 },
  { key: "questions_5", title: "پرسشگر کنجکاو", description: "۵ پرسش درباره کالاها ثبت کنید", icon: "❓", color: "#06b6d4", category: "social", xpReward: 50, pointsReward: 150, sortOrder: 6 },
  { key: "polls_5", title: "نظرسنج خبره", description: "در ۵ نظرسنجی شرکت کنید", icon: "🗳", color: "#ec4899", category: "engagement", xpReward: 40, pointsReward: 150, sortOrder: 7 },
  { key: "views_50", title: "کاوشگر دیجی‌استور", description: "۵۰ محصول را مشاهده کنید", icon: "🧭", color: "#0d9488", category: "engagement", xpReward: 30, pointsReward: 100, sortOrder: 8 },
  { key: "spin_10", title: "بازیگردان", description: "۱۰ بار گردونه شانس را بچرخانید", icon: "🎡", color: "#f43f5e", category: "engagement", xpReward: 60, pointsReward: 200, sortOrder: 9 },
  { key: "streak_7", title: "هفته کامل", description: "۷ روز پیوسته حضور داشته باشید", icon: "🔥", color: "#ea580c", category: "special", xpReward: 80, pointsReward: 200, sortOrder: 10 },
  { key: "streak_30", title: "ماه کامل", description: "۳۰ روز پیوسته حضور داشته باشید", icon: "🌟", color: "#eab308", category: "special", xpReward: 300, pointsReward: 1000, sortOrder: 11 },
  { key: "level_5", title: "در حال رشد", description: "به سطح ۵ برسید", icon: "📈", color: "#3b82f6", category: "special", xpReward: 0, pointsReward: 100, sortOrder: 12 },
  { key: "level_10", title: "استاد خرید", description: "به سطح ۱۰ برسید", icon: "👑", color: "#a855f7", category: "special", xpReward: 0, pointsReward: 500, sortOrder: 13 },
  { key: "referral_1", title: "معرف برتر", description: "اولین دوست خود را معرفی کنید", icon: "🤝", color: "#22c55e", category: "special", xpReward: 100, pointsReward: 300, sortOrder: 14 },
];

const PRIZES = [
  { title: "۵۰ امتیاز باشگاه", type: "points", value: 50, couponCode: null, color: "#ef4056", weight: 25, sortOrder: 1 },
  { title: "۱۰۰ امتیاز باشگاه", type: "points", value: 100, couponCode: null, color: "#f59e0b", weight: 20, sortOrder: 2 },
  { title: "۲۰۰ امتیاز باشگاه", type: "points", value: 200, couponCode: null, color: "#10b981", weight: 12, sortOrder: 3 },
  { title: "۵۰۰ امتیاز باشگاه", type: "points", value: 500, couponCode: null, color: "#8b5cf6", weight: 4, sortOrder: 4 },
  { title: "۲۰ XP", type: "xp", value: 20, couponCode: null, color: "#06b6d4", weight: 15, sortOrder: 5 },
  { title: "۵۰ XP", type: "xp", value: 50, couponCode: null, color: "#ec4899", weight: 10, sortOrder: 6 },
  { title: "کد تخفیف ۱۰۰ هزار تومانی", type: "coupon", value: 100000, couponCode: "WELCOME100", color: "#0d9488", weight: 9, sortOrder: 7 },
  { title: "شانس بعدی!", type: "none", value: 0, couponCode: null, color: "#94a3b8", weight: 5, sortOrder: 8 },
];

async function main() {
  /* ===== ماموریت‌ها ===== */
  for (const m of MISSIONS) {
    await db.mission.upsert({ where: { key: m.key }, update: {}, create: m });
  }
  console.log(`✓ ${MISSIONS.length} ماموریت`);

  /* ===== نشان‌ها ===== */
  for (const b of BADGES) {
    await db.badge.upsert({ where: { key: b.key }, update: {}, create: b });
  }
  console.log(`✓ ${BADGES.length} نشان`);

  /* ===== جوایز گردونه ===== */
  const existingPrizes = await db.spinPrize.count();
  if (existingPrizes === 0) {
    for (const p of PRIZES) await db.spinPrize.create({ data: p });
    console.log(`✓ ${PRIZES.length} جایزه گردونه`);
  } else {
    console.log(`• ${existingPrizes} جایزه موجود — رد شد`);
  }

  /* ===== کاربران: کد معرف + XP + استریک ===== */
  const users = await db.user.findMany({ orderBy: { createdAt: "asc" } });
  const demo = users.find((u) => u.phone === "09121234567");
  // XP ساختگی برای جدول قهرمانان (به‌جز دمو که بر اساس فعالیت واقعی محاسبه می‌شود)
  const fakeXp = [3200, 2400, 1850, 1400, 980, 720, 540, 380, 260, 180, 110, 70];
  let i = 0;
  for (const u of users) {
    await ensureReferralCode(u.id);
    if (u.id === demo?.id) continue;
    const xp = fakeXp[i % fakeXp.length];
    i++;
    await db.user.update({ where: { id: u.id }, data: { xp } });
  }

  if (demo) {
    // دمو: XP بر اساس فعالیت واقعی + کمی سابقه
    const [orders, comments, questions] = await Promise.all([
      db.order.count({ where: { userId: demo.id } }),
      db.comment.count({ where: { userId: demo.id } }),
      db.question.count({ where: { userId: demo.id } }),
    ]);
    const realXp = orders * 60 + comments * 30 + questions * 15 + 400;
    await db.user.update({
      where: { id: demo.id },
      data: {
        xp: realXp,
        streak: 3,
        bestStreak: 5,
        lastCheckIn: new Date(Date.now() - 26 * 3600 * 1000), // دیروز → امروز می‌تواند چک‌این کند
        spins: 3,
      },
    });
    console.log(`✓ کاربر دمو: ${orders} سفارش، ${comments} دیدگاه، XP=${realXp} (سطح ${levelOf(realXp).level})`);

    // پیشرفت نمونه ماموریت‌های امروز
    const dailyKey = periodKeyFor("daily");
    const viewMission = await db.mission.findUnique({ where: { key: "daily_view" } });
    const cartMission = await db.mission.findUnique({ where: { key: "daily_cart" } });
    if (viewMission) {
      await db.missionProgress.upsert({
        where: { userId_missionId_periodKey: { userId: demo.id, missionId: viewMission.id, periodKey: dailyKey } },
        update: { progress: 2 },
        create: { userId: demo.id, missionId: viewMission.id, periodKey: dailyKey, progress: 2 },
      });
    }
    if (cartMission) {
      await db.missionProgress.upsert({
        where: { userId_missionId_periodKey: { userId: demo.id, missionId: cartMission.id, periodKey: dailyKey } },
        update: { progress: 1 },
        create: { userId: demo.id, missionId: cartMission.id, periodKey: dailyKey, progress: 1 },
      });
    }
    console.log("✓ پیشرفت نمونه ماموریت‌های امروز (۲/۳ مشاهده، ۱/۱ سبد خرید)");
  }

  /* ===== باز کردن خودکار نشان‌های واجد شرایط برای همه ===== */
  for (const u of users) {
    const unlocked = await checkBadges(u.id);
    if (unlocked.length) console.log(`  ← ${u.name || u.phone}: ${unlocked.length} نشان باز شد`);
  }

  console.log("\n🎉 Seed گیمیفیکیشن کامل شد");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
