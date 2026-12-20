import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import {
  gamificationProfile, dailyCheckIn, spinWheel, recordEvent,
  awardXp, awardPoints, awardSpins, checkBadges, bumpUserStat,
  periodKeyFor,
  type RewardDelta,
} from "@/lib/gamify";
import { logRouteError } from "@/lib/logger";

/* ===== موتور گیمیفیکیشن فروشگاه — هویت فقط از JWT (Phase 1.6)
   GET  /api/gamification      → پروفایل کامل (سطح، استریک، ماموریت‌ها، نشان‌ها، گردونه، جدول قهرمانان)
   POST /api/gamification { action, ... }
        action=checkin  → ثبت حضور روزانه
        action=spin     → چرخاندن گردونه شانس
        action=claim    → دریافت جایزه ماموریت { missionId }
        action=event    → ثبت رویداد سمت کلاینت { event, count }
*/

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;

    const mismatch = identityMismatch(auth.user, req.nextUrl.searchParams.get("userId"));
    if (mismatch) return mismatch;

    const profile = await gamificationProfile(auth.user.id);
    if (!profile) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    return NextResponse.json(profile);
  } catch (e) {
    logRouteError("/api/gamification", e);
    return NextResponse.json({ error: "خطا در دریافت پروفایل گیمیفیکیشن" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const { userId: clientUserId, action, missionId, event, count } = await req.json();
    const mismatch = identityMismatch(auth.user, clientUserId);
    if (mismatch) return mismatch;

    if (!action) return NextResponse.json({ error: "پارامترهای ناقص" }, { status: 400 });

    /* ---------- حضور روزانه ---------- */
    if (action === "checkin") {
      const result = await dailyCheckIn(userId);
      if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({
        ok: true,
        streak: result.streak,
        day: result.day,
        rewards: result.rewards,
        delta: result.delta,
      });
    }

    /* ---------- گردونه شانس ---------- */
    if (action === "spin") {
      const result = await spinWheel(userId);
      if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true, prizeIndex: result.prizeIndex, prize: result.prize, delta: result.delta });
    }

    /* ---------- دریافت جایزه ماموریت ---------- */
    if (action === "claim") {
      const mission = await db.mission.findUnique({ where: { id: missionId } });
      if (!mission || !mission.active) return NextResponse.json({ error: "ماموریت یافت نشد" }, { status: 404 });
      const periodKey = periodKeyFor(mission.type as "daily" | "weekly");
      const progress = await db.missionProgress.findUnique({
        where: { userId_missionId_periodKey: { userId, missionId, periodKey } },
      });
      if (!progress || progress.progress < mission.goal) {
        return NextResponse.json({ error: "ماموریت هنوز کامل نشده است" }, { status: 400 });
      }
      if (progress.claimed) {
        return NextResponse.json({ error: "جایزه این ماموریت قبلاً دریافت شده است" }, { status: 400 });
      }

      await db.missionProgress.update({ where: { id: progress.id }, data: { claimed: true } });

      const delta = {
        xpGained: mission.xpReward,
        pointsGained: mission.pointsReward,
        spinsGained: mission.spinReward,
        levelUp: null as { from: number; to: number; title: string } | null,
        badgesUnlocked: [] as RewardDelta["badgesUnlocked"],
        missionsCompleted: [],
      };
      await awardPoints(userId, mission.pointsReward, `جایزه ماموریت «${mission.title}»`);
      delta.levelUp = await awardXp(userId, mission.xpReward);
      if (mission.spinReward > 0) await awardSpins(userId, mission.spinReward);
      delta.badgesUnlocked = await checkBadges(userId);

      return NextResponse.json({ ok: true, mission: { key: mission.key, title: mission.title }, delta });
    }

    /* ---------- رویدادهای سمت کلاینت (بدون XP مستقیم — فقط پیشرفت ماموریت) ---------- */
    if (action === "event") {
      const validEvents = ["product_view", "add_to_cart", "compare", "poll_vote"];
      if (!validEvents.includes(event)) {
        return NextResponse.json({ error: "رویداد نامعتبر" }, { status: 400 });
      }
      const c = Math.max(1, Math.min(Number(count) || 1, 10));
      // به‌روزرسانی آمار زندگی‌نامه (برای نشان‌ها)
      const statKeyMap: Record<string, "productViews" | "cartAdds" | "compares" | "pollVotes"> = {
        product_view: "productViews",
        add_to_cart: "cartAdds",
        compare: "compares",
        poll_vote: "pollVotes",
      };
      await bumpUserStat(userId, statKeyMap[event], c);
      const missionsCompleted = await recordEvent(userId, event, c);
      const badgesUnlocked = missionsCompleted.length ? await checkBadges(userId) : [];
      return NextResponse.json({ ok: true, missionsCompleted, badgesUnlocked });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/gamification", e);
    return NextResponse.json({ error: "خطا در موتور گیمیفیکیشن" }, { status: 500 });
  }
}
