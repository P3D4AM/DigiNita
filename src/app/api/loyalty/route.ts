import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import {
  getLoyaltyRules, tierOf, nextTierOf, LOYALTY_TIERS, EARN_CATALOG,
} from "@/lib/loyalty";
import { levelOf, ensureReferralCode } from "@/lib/gamify";
import { logRouteError } from "@/lib/logger";

/* ===== باشگاه مشتریان (سیستم امتیاز Loyalty) ===== */

function serializeTx(t: any) {
  return {
    id: t.id,
    points: t.points,
    type: t.type,
    description: t.description,
    orderId: t.orderId,
    createdAt: t.createdAt.toISOString(),
  };
}

/** GET → امتیاز، سطح، تراکنش‌ها و قواعد (هویت از JWT — Phase 1.5) */
export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const mismatch = identityMismatch(user, req.nextUrl.searchParams.get("userId"));
    if (mismatch) return mismatch;

    const userId = user.id;

    const [txs, rules, referralCount] = await Promise.all([
      db.loyaltyTransaction.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        take: 50,
      }),
      getLoyaltyRules(),
      db.referral.count({ where: { referrerId: userId } }),
    ]);
    const referralCode = await ensureReferralCode(userId);

    const tier = tierOf(user.loyaltyPoints);
    const next = nextTierOf(user.loyaltyPoints);

    return NextResponse.json({
      points: user.loyaltyPoints,
      pointsValue: user.loyaltyPoints * rules.pointValue,
      tier: { id: tier.id, name: tier.name, min: tier.min, color: tier.color, benefits: tier.benefits, multiplier: tier.multiplier, icon: tier.icon },
      nextTier: next
        ? { name: next.name, min: next.min, remaining: next.min - user.loyaltyPoints, color: next.color, multiplier: next.multiplier, icon: next.icon }
        : null,
      tiers: LOYALTY_TIERS.map((t) => ({ id: t.id, name: t.name, min: t.min, color: t.color, multiplier: t.multiplier, benefits: t.benefits, icon: t.icon })),
      rules,
      earnCatalog: EARN_CATALOG,
      level: levelOf(Number(user.xp) || 0),
      referral: { code: referralCode, count: referralCount },
      transactions: txs.map(serializeTx),
    });
  } catch (e) {
    logRouteError("/api/loyalty", e);
    return NextResponse.json({ error: "خطا در دریافت باشگاه مشتریان" }, { status: 500 });
  }
}
