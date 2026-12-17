import { db } from "@/lib/db";
import { levelOf, LEVEL_TITLES, xpForLevel, maxLevel, type LevelInfo } from "@/lib/levels";

export { levelOf, LEVEL_TITLES, xpForLevel, maxLevel };
export type { LevelInfo };

/* ================================================================
   موتور گیمیفیکیشن دیجی‌استور — سطوح XP، ماموریت‌ها، نشان‌ها،
   چک‌این روزانه، گردونه شانس و سیستم معرفی دوستان
   (متدهای روز دنیا: Missions / Achievements / Streaks / Spin-to-Win)
   ================================================================ */

/* ---------- سطوح XP در src/lib/levels.ts (ماژول خالص مشترک) ---------- */

/* ---------- زمان تهران (برای دوره‌های روزانه/هفتگی و چک‌این) ---------- */
const TEHRAN_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
});

export function tehranDate(d: Date = new Date()): string {
  return TEHRAN_FMT.format(d); // YYYY-MM-DD
}

function isoWeekOf(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

export function periodKeyFor(type: "daily" | "weekly"): string {
  const today = tehranDate();
  return type === "daily" ? `d:${today}` : `w:${isoWeekOf(today)}`;
}

function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/* ---------- جایزه‌های حضور روزانه (چرخه ۷ روزه) ---------- */
export const CHECKIN_REWARDS: { points: number; xp: number; spins?: number }[] = [
  { points: 20, xp: 5 },
  { points: 30, xp: 5 },
  { points: 40, xp: 10 },
  { points: 60, xp: 10 },
  { points: 80, xp: 15 },
  { points: 120, xp: 20 },
  { points: 200, xp: 50, spins: 1 },
];

export function checkInDayOf(streak: number): number {
  return ((streak - 1) % 7) + 1;
}

/* ---------- انواع نتیجه ---------- */
export interface RewardDelta {
  xpGained: number;
  pointsGained: number;
  spinsGained: number;
  levelUp: { from: number; to: number; title: string } | null;
  badgesUnlocked: { key: string; title: string; icon: string; color: string; pointsReward: number; xpReward: number }[];
  missionsCompleted: { key: string; title: string; icon: string; xpReward: number; pointsReward: number; spinReward: number }[];
}

function emptyDelta(): RewardDelta {
  return { xpGained: 0, pointsGained: 0, spinsGained: 0, levelUp: null, badgesUnlocked: [], missionsCompleted: [] };
}

/* ---------- آمار زندگی‌نامه کاربر (counters در Setting) ---------- */
export interface UserStats {
  productViews: number;
  pollVotes: number;
  cartAdds: number;
  compares: number;
}

export async function getUserStats(userId: string): Promise<UserStats> {
  const row = await db.setting.findUnique({ where: { key: `userstats:${userId}` } });
  if (!row) return { productViews: 0, pollVotes: 0, cartAdds: 0, compares: 0 };
  const p = JSON.parse(row.value);
  return {
    productViews: Number(p.productViews) || 0,
    pollVotes: Number(p.pollVotes) || 0,
    cartAdds: Number(p.cartAdds) || 0,
    compares: Number(p.compares) || 0,
  };
}

export async function bumpUserStat(userId: string, key: keyof UserStats, count = 1): Promise<UserStats> {
  const stats = await getUserStats(userId);
  stats[key] += count;
  const value = JSON.stringify(stats);
  await db.setting.upsert({
    where: { key: `userstats:${userId}` },
    update: { value },
    create: { key: `userstats:${userId}`, value },
  });
  return stats;
}

/* ---------- ثبت رویداد → پیشرفت ماموریت‌ها ---------- */
export async function recordEvent(
  userId: string,
  event: string,
  count = 1
): Promise<RewardDelta["missionsCompleted"]> {
  const missions = await db.mission.findMany({
    where: { event, active: true },
  });
  const completed: RewardDelta["missionsCompleted"] = [];
  for (const mission of missions) {
    const periodKey = periodKeyFor(mission.type as "daily" | "weekly");
    const existing = await db.missionProgress.findUnique({
      where: { userId_missionId_periodKey: { userId, missionId: mission.id, periodKey } },
    });
    if (!existing) {
      const created = await db.missionProgress.create({
        data: { userId, missionId: mission.id, periodKey, progress: Math.min(count, mission.goal) },
      });
      if (created.progress >= mission.goal) {
        completed.push(missionSummary(mission));
      }
    } else if (existing.progress < mission.goal && !existing.claimed) {
      const updated = await db.missionProgress.update({
        where: { id: existing.id },
        data: { progress: Math.min(existing.progress + count, mission.goal) },
      });
      if (updated.progress >= mission.goal) {
        completed.push(missionSummary(mission));
      }
    }
  }
  return completed;
}

function missionSummary(m: { key: string; title: string; icon: string; xpReward: number; pointsReward: number; spinReward: number }) {
  return { key: m.key, title: m.title, icon: m.icon, xpReward: m.xpReward, pointsReward: m.pointsReward, spinReward: m.spinReward };
}

/* ---------- اهدای XP + امتیاز باشگاه ---------- */
export async function awardXp(userId: string, amount: number): Promise<RewardDelta["levelUp"]> {
  if (amount <= 0) return null;
  const user = await db.user.findUnique({ where: { id: userId }, select: { xp: true } });
  if (!user) return null;
  const before = levelOf(user.xp);
  const after = levelOf(user.xp + amount);
  await db.user.update({ where: { id: userId }, data: { xp: { increment: amount } } });
  if (after.level > before.level) {
    return { from: before.level, to: after.level, title: after.title };
  }
  return null;
}

export async function awardPoints(userId: string, amount: number, description: string, type = "bonus") {
  if (amount <= 0) return;
  await db.user.update({ where: { id: userId }, data: { loyaltyPoints: { increment: amount } } });
  await db.loyaltyTransaction.create({
    data: { userId, points: amount, type, description },
  });
}

export async function awardSpins(userId: string, amount: number) {
  if (amount <= 0) return;
  await db.user.update({ where: { id: userId }, data: { spins: { increment: amount } } });
}

/* ---------- شرط نشان‌ها ---------- */
type BadgeCtx = {
  orderCount: number;
  commentCount: number;
  questionCount: number;
  spinCount: number;
  referralCount: number;
  streak: number;
  bestStreak: number;
  level: number;
  stats: UserStats;
};

const BADGE_CONDITIONS: Record<string, (c: BadgeCtx) => boolean> = {
  first_order: (c) => c.orderCount >= 1,
  orders_5: (c) => c.orderCount >= 5,
  orders_15: (c) => c.orderCount >= 15,
  reviews_10: (c) => c.commentCount >= 10,
  reviews_25: (c) => c.commentCount >= 25,
  questions_5: (c) => c.questionCount >= 5,
  polls_5: (c) => c.stats.pollVotes >= 5,
  streak_7: (c) => c.bestStreak >= 7,
  streak_30: (c) => c.bestStreak >= 30,
  level_5: (c) => c.level >= 5,
  level_10: (c) => c.level >= 10,
  views_50: (c) => c.stats.productViews >= 50,
  referral_1: (c) => c.referralCount >= 1,
  spin_10: (c) => c.spinCount >= 10,
};

async function badgeContext(userId: string): Promise<BadgeCtx> {
  const [user, stats] = await Promise.all([
    db.user.findUnique({ where: { id: userId } }),
    getUserStats(userId),
  ]);
  const [orderCount, commentCount, questionCount, spinCount, referralCount] = await Promise.all([
    db.order.count({ where: { userId } }),
    db.comment.count({ where: { userId } }),
    db.question.count({ where: { userId } }),
    db.spinLog.count({ where: { userId } }),
    db.referral.count({ where: { referrerId: userId } }),
  ]);
  return {
    orderCount,
    commentCount,
    questionCount,
    spinCount,
    referralCount,
    streak: user?.streak ?? 0,
    bestStreak: user?.bestStreak ?? 0,
    level: levelOf(user?.xp ?? 0).level,
    stats,
  };
}

/** بررسی و باز کردن نشان‌های جدید + پرداخت جایزه آن‌ها */
export async function checkBadges(userId: string): Promise<RewardDelta["badgesUnlocked"]> {
  const [ctx, allBadges, owned] = await Promise.all([
    badgeContext(userId),
    db.badge.findMany(),
    db.userBadge.findMany({ where: { userId }, select: { badgeId: true } }),
  ]);
  const ownedIds = new Set(owned.map((o) => o.badgeId));
  const unlocked: RewardDelta["badgesUnlocked"] = [];
  let xpGained = 0;
  let pointsGained = 0;
  for (const badge of allBadges) {
    if (ownedIds.has(badge.id)) continue;
    const cond = BADGE_CONDITIONS[badge.key];
    if (!cond || !cond(ctx)) continue;
    await db.userBadge.create({ data: { userId, badgeId: badge.id } });
    if (badge.pointsReward > 0) await awardPoints(userId, badge.pointsReward, `جایزه نشان «${badge.title}»`);
    if (badge.xpReward > 0) await awardXp(userId, badge.xpReward);
    xpGained += badge.xpReward;
    pointsGained += badge.pointsReward;
    unlocked.push({
      key: badge.key, title: badge.title, icon: badge.icon, color: badge.color,
      pointsReward: badge.pointsReward, xpReward: badge.xpReward,
    });
  }
  return unlocked;
}

/* ---------- حضور روزانه (Check-in) ---------- */
export async function dailyCheckIn(userId: string): Promise<{
  error?: string;
  delta: RewardDelta;
  streak: number;
  day: number;
  rewards: { points: number; xp: number; spins: number };
}> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) return { error: "کاربر یافت نشد", delta: emptyDelta(), streak: 0, day: 0, rewards: { points: 0, xp: 0, spins: 0 } };

  const today = tehranDate();
  const lastDate = user.lastCheckIn ? tehranDate(user.lastCheckIn) : null;
  if (lastDate === today) {
    return { error: "امروز حضور خود را ثبت کرده‌اید", delta: emptyDelta(), streak: user.streak, day: checkInDayOf(user.streak), rewards: { points: 0, xp: 0, spins: 0 } };
  }

  const streak = lastDate === addDays(today, -1) ? user.streak + 1 : 1;
  const day = checkInDayOf(streak);
  const reward = CHECKIN_REWARDS[day - 1];

  await db.user.update({
    where: { id: userId },
    data: {
      streak,
      bestStreak: Math.max(user.bestStreak, streak),
      lastCheckIn: new Date(),
    },
  });

  const delta = emptyDelta();
  delta.pointsGained += reward.points;
  delta.xpGained += reward.xp;
  delta.spinsGained += reward.spins ?? 0;
  await awardPoints(userId, reward.points, `جایزه حضور روزانه (روز ${day} از چرخه)`);
  delta.levelUp = await awardXp(userId, reward.xp);
  if (reward.spins) await awardSpins(userId, reward.spins);

  delta.missionsCompleted = await recordEvent(userId, "checkin");
  delta.badgesUnlocked = await checkBadges(userId);

  return { delta, streak, day, rewards: { points: reward.points, xp: reward.xp, spins: reward.spins ?? 0 } };
}

/* ---------- گردونه شانس (Spin-to-Win) ---------- */
export async function spinWheel(userId: string): Promise<{
  error?: string;
  delta: RewardDelta;
  prizeIndex: number;
  prize: { id: string; title: string; type: string; value: number; color: string; couponCode: string | null };
}> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) return { error: "کاربر یافت نشد", delta: emptyDelta(), prizeIndex: 0, prize: null as any };
  if (user.spins <= 0) return { error: "شانس چرخاندن ندارید", delta: emptyDelta(), prizeIndex: 0, prize: null as any };

  const prizes = await db.spinPrize.findMany({
    where: { active: true },
    orderBy: { sortOrder: "asc" },
  });
  if (!prizes.length) return { error: "جایزه‌ای تعریف نشده است", delta: emptyDelta(), prizeIndex: 0, prize: null as any };

  const totalWeight = prizes.reduce((s, p) => s + p.weight, 0);
  let roll = Math.random() * totalWeight;
  let idx = 0;
  for (let i = 0; i < prizes.length; i++) {
    roll -= prizes[i].weight;
    if (roll <= 0) { idx = i; break; }
  }
  const prize = prizes[idx];

  await db.user.update({ where: { id: userId }, data: { spins: { decrement: 1 } } });
  await db.spinLog.create({ data: { userId, prizeId: prize.id, label: prize.title } });

  const delta = emptyDelta();
  if (prize.type === "points" && prize.value > 0) {
    delta.pointsGained += prize.value;
    await awardPoints(userId, prize.value, `جایزه گردونه شانس: ${prize.title}`);
  } else if (prize.type === "xp" && prize.value > 0) {
    delta.xpGained += prize.value;
    delta.levelUp = await awardXp(userId, prize.value);
  }
  delta.missionsCompleted = await recordEvent(userId, "spin");
  delta.badgesUnlocked = await checkBadges(userId);

  return {
    delta,
    prizeIndex: idx,
    prize: { id: prize.id, title: prize.title, type: prize.type, value: prize.value, color: prize.color, couponCode: prize.couponCode },
  };
}

/* ---------- کد معرف ---------- */
export function makeReferralCode(name: string | null | undefined): string {
  const base = (name || "USER").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase() || "USER";
  return `DIGI-${base}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

export async function ensureReferralCode(userId: string): Promise<string> {
  const user = await db.user.findUnique({ where: { id: userId }, select: { referralCode: true, name: true } });
  if (!user) return "";
  if (user.referralCode) return user.referralCode;
  let code = makeReferralCode(user.name);
  for (let i = 0; i < 5; i++) {
    const clash = await db.user.findFirst({ where: { referralCode: code } });
    if (!clash) break;
    code = makeReferralCode(user.name);
  }
  await db.user.update({ where: { id: userId }, data: { referralCode: code } });
  return code;
}

/** اعمال کد معرف پس از ثبت‌نام — پاداش دوطرفه */
export async function applyReferral(newUserId: string, code: string): Promise<{ error?: string }> {
  const clean = code.trim().toUpperCase();
  if (!clean) return { error: "کد معرف خالی است" };
  const referrer = await db.user.findUnique({ where: { referralCode: clean } });
  if (!referrer) return { error: "کد معرف معتبر نیست" };
  if (referrer.id === newUserId) return { error: " نمی‌توانید از کد خودتان استفاده کنید" };
  const already = await db.referral.findUnique({ where: { referredId: newUserId } });
  if (already) return { error: "قبلاً با کد معرف ثبت کرده‌اید" };

  await db.referral.create({ data: { referrerId: referrer.id, referredId: newUserId, rewardGiven: true } });

  // پاداش معرف
  await awardPoints(referrer.id, 200, "پاداش معرفی دوست جدید");
  await awardXp(referrer.id, 50);
  await awardSpins(referrer.id, 1);
  await recordEvent(referrer.id, "referral");
  await checkBadges(referrer.id);
  // پاداش معرفی‌شونده
  await awardPoints(newUserId, 100, "هدیه عضویت با کد معرف");
  await awardSpins(newUserId, 1);
  return {};
}

/* ---------- خلاصه پروفایل گیمیفیکیشن ---------- */
export async function gamificationProfile(userId: string) {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) return null;

  const [code, missions, progressRows, badges, ownedBadges, prizeCount, top, myRankRow, referralCount, prizeList, totalUsers] = await Promise.all([
    ensureReferralCode(userId),
    db.mission.findMany({ where: { active: true }, orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }),
    db.missionProgress.findMany({ where: { userId } }),
    db.badge.findMany({ orderBy: { sortOrder: "asc" } }),
    db.userBadge.findMany({ where: { userId }, select: { badgeId: true, unlockedAt: true } }),
    db.spinLog.count({ where: { userId } }),
    db.user.findMany({
      orderBy: { xp: "desc" },
      take: 10,
      select: { id: true, name: true, xp: true, loyaltyPoints: true },
    }),
    db.user.count({ where: { xp: { gt: user.xp } } }),
    db.referral.count({ where: { referrerId: userId } }),
    db.spinPrize.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { title: true, color: true } }),
    db.user.count(),
  ]);

  const dailyKey = periodKeyFor("daily");
  const weeklyKey = periodKeyFor("weekly");
  const progressMap = new Map(progressRows.map((p) => [`${p.missionId}:${p.periodKey}`, p]));

  const missionList = missions.map((m) => {
    const key = m.type === "daily" ? dailyKey : weeklyKey;
    const p = progressMap.get(`${m.id}:${key}`);
    return {
      id: m.id, key: m.key, title: m.title, description: m.description,
      type: m.type, event: m.event, goal: m.goal, icon: m.icon,
      xpReward: m.xpReward, pointsReward: m.pointsReward, spinReward: m.spinReward,
      progress: Math.min(p?.progress ?? 0, m.goal),
      claimed: p?.claimed ?? false,
    };
  });

  const ownedMap = new Map(ownedBadges.map((o) => [o.badgeId, o.unlockedAt.toISOString()]));
  const badgeList = badges.map((b) => ({
    id: b.id, key: b.key, title: b.title, description: b.description,
    icon: b.icon, color: b.color, category: b.category,
    xpReward: b.xpReward, pointsReward: b.pointsReward,
    unlocked: ownedMap.has(b.id),
    unlockedAt: ownedMap.get(b.id) ?? null,
  }));

  const level = levelOf(user.xp);
  const today = tehranDate();
  const lastDate = user.lastCheckIn ? tehranDate(user.lastCheckIn) : null;

  return {
    xp: user.xp,
    level,
    points: user.loyaltyPoints,
    spins: user.spins,
    streak: {
      current: user.streak,
      best: user.bestStreak,
      checkedInToday: lastDate === today,
      day: checkInDayOf(Math.max(user.streak, 1)),
    },
    checkinRewards: CHECKIN_REWARDS,
    missions: missionList,
    badges: badgeList,
    spinCount: prizeCount,
    prizes: prizeList.map((p) => ({ title: p.title, color: p.color })),
    referral: { code, count: referralCount },
    leaderboard: {
      top: top.map((u, i) => ({
        rank: i + 1, id: u.id, name: u.name || "کاربر دیجی‌استور",
        xp: u.xp, level: levelOf(u.xp).level, title: levelOf(u.xp).title,
        isMe: u.id === userId,
      })),
      myRank: myRankRow + 1,
      total: totalUsers,
    },
  };
}
