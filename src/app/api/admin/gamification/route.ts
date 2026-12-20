import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { awardXp, awardPoints, awardSpins, checkBadges } from "@/lib/gamify";
import { LOYALTY_TIERS } from "@/lib/loyalty";
import { levelOf } from "@/lib/levels";
import { logRouteError } from "@/lib/logger";

/* ===== پنل مدیریت گیمیفیکیشن =====
   GET  → ماموریت‌ها + نشان‌ها + جوایز گردونه + آمار + کاربران برتر
   POST { action, ... }
        mission-toggle { id }         → فعال/غیرفعال
        mission-save { mission }      → ایجاد یا ویرایش
        mission-delete { id }
        prize-toggle { id }           → فعال/غیرفعال
        prize-save { prize }          → ایجاد یا ویرایش (وزن احتمال)
        prize-delete { id }
        badge-grant { badgeId, userId } → اعطای دستی نشان
        user-adjust { userId, xp?, points?, spins? } → تنظیم دستی
*/

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const [missions, badges, prizes, users, spinLogs, checkinsToday] = await Promise.all([
      db.mission.findMany({ orderBy: [{ type: "asc" }, { sortOrder: "asc" }] }),
      db.badge.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { users: true } } } }),
      db.spinPrize.findMany({ orderBy: { sortOrder: "asc" } }),
      db.user.findMany({ orderBy: { xp: "desc" }, take: 10, select: { id: true, name: true, phone: true, xp: true, spins: true, streak: true, loyaltyPoints: true } }),
      db.spinLog.findMany({ orderBy: { wonAt: "desc" }, take: 15, include: { user: { select: { name: true } } } }),
      db.user.count({ where: { lastCheckIn: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }),
    ]);

    const totalXp = await db.user.aggregate({ _sum: { xp: true } });
    const totalPoints = await db.user.aggregate({ _sum: { loyaltyPoints: true } });
    const totalSpins = await db.spinLog.count();
    const totalClaims = await db.missionProgress.count({ where: { claimed: true } });
    const unlockedBadges = await db.userBadge.count();
    const referralCount = await db.referral.count();

    return NextResponse.json({
      missions: missions.map((m) => ({ ...m, claimedToday: 0 })),
      badges: badges.map((b) => ({ ...b, unlockCount: b._count.users })),
      prizes,
      stats: {
        totalXp: totalXp._sum.xp || 0,
        totalPoints: totalPoints._sum.loyaltyPoints || 0,
        totalSpins,
        totalClaims,
        unlockedBadges,
        referralCount,
        checkinsToday,
      },
      topUsers: users.map((u) => ({
        ...u,
        level: levelOf(u.xp).level,
        levelTitle: levelOf(u.xp).title,
        tier: LOYALTY_TIERS.reduce((acc, t) => (u.loyaltyPoints >= t.min ? t : acc), LOYALTY_TIERS[0]).name,
      })),
      spinLogs: spinLogs.map((s) => ({
        id: s.id, label: s.label, user: s.user?.name || "—", wonAt: s.wonAt.toISOString(),
      })),
    });
  } catch (e) {
    logRouteError("/api/admin/gamification", e);
    return NextResponse.json({ error: "خطا در دریافت داده‌های گیمیفیکیشن" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const { action, ...body } = await req.json();

    if (action === "mission-toggle") {
      const m = await db.mission.findUnique({ where: { id: body.id } });
      if (!m) return NextResponse.json({ error: "ماموریت یافت نشد" }, { status: 404 });
      const updated = await db.mission.update({ where: { id: body.id }, data: { active: !m.active } });
      return NextResponse.json({ ok: true, mission: updated });
    }

    if (action === "mission-save") {
      const m = body.mission;
      if (!m?.title || !m?.key) return NextResponse.json({ error: "عنوان و کلید الزامی است" }, { status: 400 });
      const data = {
        key: m.key.trim(),
        title: m.title.trim(),
        description: (m.description || "").trim(),
        type: m.type === "weekly" ? "weekly" : "daily",
        event: m.event,
        goal: Math.max(1, Math.min(Number(m.goal) || 1, 50)),
        xpReward: Math.max(0, Number(m.xpReward) || 0),
        pointsReward: Math.max(0, Number(m.pointsReward) || 0),
        spinReward: Math.max(0, Math.min(Number(m.spinReward) || 0, 5)),
        icon: m.icon || "🎯",
        sortOrder: Number(m.sortOrder) || 99,
      };
      const saved = m.id
        ? await db.mission.update({ where: { id: m.id }, data })
        : await db.mission.create({ data });
      return NextResponse.json({ ok: true, mission: saved });
    }

    if (action === "mission-delete") {
      await db.missionProgress.deleteMany({ where: { missionId: body.id } });
      await db.mission.delete({ where: { id: body.id } });
      return NextResponse.json({ ok: true });
    }

    if (action === "prize-toggle") {
      const p = await db.spinPrize.findUnique({ where: { id: body.id } });
      if (!p) return NextResponse.json({ error: "جایزه یافت نشد" }, { status: 404 });
      const updated = await db.spinPrize.update({ where: { id: body.id }, data: { active: !p.active } });
      return NextResponse.json({ ok: true, prize: updated });
    }

    if (action === "prize-save") {
      const p = body.prize;
      if (!p?.title) return NextResponse.json({ error: "عنوان جایزه الزامی است" }, { status: 400 });
      const data = {
        title: p.title.trim(),
        type: ["points", "xp", "coupon", "none"].includes(p.type) ? p.type : "points",
        value: Math.max(0, Number(p.value) || 0),
        couponCode: p.couponCode?.trim() || null,
        color: p.color || "#ef4056",
        weight: Math.max(1, Math.min(Number(p.weight) || 10, 100)),
        sortOrder: Number(p.sortOrder) || 99,
      };
      const saved = p.id
        ? await db.spinPrize.update({ where: { id: p.id }, data })
        : await db.spinPrize.create({ data });
      return NextResponse.json({ ok: true, prize: saved });
    }

    if (action === "prize-delete") {
      await db.spinLog.deleteMany({ where: { prizeId: body.id } });
      await db.spinPrize.delete({ where: { id: body.id } });
      return NextResponse.json({ ok: true });
    }

    if (action === "badge-grant") {
      const [badge, user] = await Promise.all([
        db.badge.findUnique({ where: { id: body.badgeId } }),
        db.user.findUnique({ where: { id: body.userId } }),
      ]);
      if (!badge || !user) return NextResponse.json({ error: "نشان یا کاربر یافت نشد" }, { status: 404 });
      const exists = await db.userBadge.findUnique({
        where: { userId_badgeId: { userId: user.id, badgeId: badge.id } },
      });
      if (exists) return NextResponse.json({ error: "این کاربر قبلاً این نشان را دارد" }, { status: 400 });
      await db.userBadge.create({ data: { userId: user.id, badgeId: badge.id } });
      if (badge.pointsReward > 0) await awardPoints(user.id, badge.pointsReward, `اعطای دستی نشان «${badge.title}» توسط مدیر`);
      if (badge.xpReward > 0) await awardXp(user.id, badge.xpReward);
      return NextResponse.json({ ok: true });
    }

    if (action === "user-adjust") {
      const user = await db.user.findUnique({ where: { id: body.userId } });
      if (!user) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
      const xp = Math.round(Number(body.xp) || 0);
      const points = Math.round(Number(body.points) || 0);
      const spins = Math.round(Number(body.spins) || 0);
      if (xp > 0) await awardXp(user.id, xp);
      if (points > 0) await awardPoints(user.id, points, `اعطای دستی توسط مدیر ${admin.name || ""}`.trim(), "admin");
      if (spins > 0) await awardSpins(user.id, spins);
      if (xp < 0 || points < 0 || spins < 0) {
        await db.user.update({
          where: { id: user.id },
          data: {
            xp: { decrement: Math.abs(Math.min(xp, 0)) },
            loyaltyPoints: { decrement: Math.abs(Math.min(points, 0)) },
            spins: { decrement: Math.abs(Math.min(spins, 0)) },
          },
        });
      }
      await checkBadges(user.id);
      const fresh = await db.user.findUnique({ where: { id: user.id } });
      return NextResponse.json({ ok: true, user: { id: fresh!.id, xp: fresh!.xp, points: fresh!.loyaltyPoints, spins: fresh!.spins } });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/gamification", e);
    return NextResponse.json({ error: "خطا در عملیات گیمیفیکیشن" }, { status: 500 });
  }
}
