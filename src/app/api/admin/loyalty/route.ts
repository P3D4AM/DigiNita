import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import {
  getLoyaltyRules, saveLoyaltyRules, tierOf, LOYALTY_TIERS, DEFAULT_LOYALTY_RULES,
} from "@/lib/loyalty";
import { logRouteError } from "@/lib/logger";

/* ===== مدیریت باشگاه مشتریان (ادمین) ===== */

function serializeTx(t: any) {
  return {
    id: t.id,
    points: t.points,
    type: t.type,
    description: t.description,
    createdAt: t.createdAt.toISOString(),
    user: t.user ? { id: t.user.id, name: t.user.name, phone: t.user.phone } : null,
  };
}

/** GET → آمار + تراکنش‌ها + قواعد + توزیع سطوح */
export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const users = await db.user.findMany({
      where: { role: "user" },
      select: { id: true, name: true, phone: true, loyaltyPoints: true },
    });
    const txs = await db.loyaltyTransaction.findMany({
      include: { user: { select: { id: true, name: true, phone: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    const rules = await getLoyaltyRules();

    const tierDistribution = LOYALTY_TIERS.map((t) => ({
      id: t.id,
      name: t.name,
      color: t.color,
      count: users.filter((u) => tierOf(u.loyaltyPoints).id === t.id).length,
    }));

    const totalPoints = users.reduce((s, u) => s + u.loyaltyPoints, 0);
    const earned = txs.filter((t) => t.points > 0).reduce((s, t) => s + t.points, 0);
    const redeemed = txs.filter((t) => t.points < 0).reduce((s, t) => s + Math.abs(t.points), 0);

    return NextResponse.json({
      stats: {
        totalPoints,
        pointsValue: totalPoints * rules.pointValue,
        earned,
        redeemed,
        members: users.length,
        activeMembers: users.filter((u) => u.loyaltyPoints > 0).length,
      },
      rules,
      tiers: LOYALTY_TIERS.map((t) => ({ ...t })),
      tierDistribution,
      users: users.sort((a, b) => b.loyaltyPoints - a.loyaltyPoints),
      transactions: txs.map(serializeTx),
    });
  } catch (e) {
    logRouteError("/api/admin/loyalty", e);
    return NextResponse.json({ error: "خطا در دریافت داده‌های باشگاه مشتریان" }, { status: 500 });
  }
}

/** POST { userId, points, direction, description } → تغییر امتیاز توسط مدیر */
export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const { userId, points, direction, description } = await req.json();
    const pts = Math.floor(Number(points) || 0);
    if (!userId || pts <= 0) return NextResponse.json({ error: "کاربر و تعداد امتیاز الزامی است" }, { status: 400 });

    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });

    if (direction === "debit") {
      if (user.loyaltyPoints < pts) {
        return NextResponse.json({ error: `امتیاز کاربر فقط ${user.loyaltyPoints} است` }, { status: 400 });
      }
      await db.user.update({ where: { id: userId }, data: { loyaltyPoints: { decrement: pts } } });
    } else {
      await db.user.update({ where: { id: userId }, data: { loyaltyPoints: { increment: pts } } });
    }

    const tx = await db.loyaltyTransaction.create({
      data: {
        userId,
        points: direction === "debit" ? -pts : pts,
        type: "admin",
        description: description || `${direction === "debit" ? "کسر" : "افزایش"} امتیاز توسط مدیر`,
      },
      include: { user: { select: { id: true, name: true, phone: true } } },
    });

    return NextResponse.json({ transaction: serializeTx(tx) });
  } catch (e) {
    logRouteError("/api/admin/loyalty", e);
    return NextResponse.json({ error: "خطا در تغییر امتیاز" }, { status: 500 });
  }
}

/** PUT → ذخیره قواعد باشگاه مشتریان */
export async function PUT(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    const rules = {
      spendPerPoint: Math.max(1000, Math.floor(Number(body.spendPerPoint) || DEFAULT_LOYALTY_RULES.spendPerPoint)),
      pointValue: Math.max(10, Math.floor(Number(body.pointValue) || DEFAULT_LOYALTY_RULES.pointValue)),
      maxRedeemPercent: Math.min(100, Math.max(1, Math.floor(Number(body.maxRedeemPercent) || DEFAULT_LOYALTY_RULES.maxRedeemPercent))),
      minRedeemPoints: Math.max(1, Math.floor(Number(body.minRedeemPoints) || DEFAULT_LOYALTY_RULES.minRedeemPoints)),
    };
    await saveLoyaltyRules(rules);
    return NextResponse.json({ rules });
  } catch (e) {
    logRouteError("/api/admin/loyalty", e);
    return NextResponse.json({ error: "خطا در ذخیره قواعد" }, { status: 500 });
  }
}
