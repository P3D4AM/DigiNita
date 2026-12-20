import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { optionalAuth, identityMismatch } from "@/lib/auth/authenticate";
import { awardPoints, awardXp, recordEvent, checkBadges, bumpUserStat } from "@/lib/gamify";
import { logRouteError } from "@/lib/logger";

/* ===== نظرسنجی محصولات ===== */

function serializePoll(p: any) {
  const options: { id: string; text: string }[] = JSON.parse(p.options);
  const votes: Record<string, number> = JSON.parse(p.votes);
  const total = p.totalVotes || Object.values(votes).reduce((s: number, v) => s + (v as number), 0);
  return {
    id: p.id,
    productId: p.productId,
    productTitle: p.product?.title || null,
    question: p.question,
    options: options.map((o) => ({
      id: o.id,
      text: o.text,
      votes: votes[o.id] || 0,
      pct: total ? Math.round(((votes[o.id] || 0) / total) * 100) : 0,
    })),
    totalVotes: total,
    active: p.active,
    createdAt: p.createdAt.toISOString(),
  };
}

/** GET ?productId= → نظرسنجی‌های فعال محصول | بدون پارامتر → همه */
export async function GET(req: NextRequest) {
  try {
    const productId = req.nextUrl.searchParams.get("productId");
    const polls = await db.poll.findMany({
      where: productId ? { productId, active: true } : { active: true },
      include: { product: { select: { title: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return NextResponse.json({ polls: polls.map(serializePoll) });
  } catch (e) {
    logRouteError("/api/polls", e);
    return NextResponse.json({ error: "خطا در دریافت نظرسنجی‌ها" }, { status: 500 });
  }
}

/** POST { pollId, optionId } → ثبت رأی + پاداش گیمیفیکیشن (هویت از JWT — Phase 1.6) */
export async function POST(req: NextRequest) {
  try {
    const { pollId, optionId, userId: clientUserId } = await req.json();
    if (!pollId || !optionId) return NextResponse.json({ error: "پارامترهای ناقص" }, { status: 400 });

    // رأی anonymous مجاز است؛ پاداش فقط برای کاربر توکن‌دار
    const user = await optionalAuth(req);
    if (user && clientUserId !== undefined) {
      const mismatch = identityMismatch(user, clientUserId);
      if (mismatch) return mismatch;
    }
    const userId = user?.id || null;

    const poll = await db.poll.findUnique({ where: { id: pollId } });
    if (!poll) return NextResponse.json({ error: "نظرسنجی یافت نشد" }, { status: 404 });
    if (!poll.active) return NextResponse.json({ error: "این نظرسنجی بسته شده است" }, { status: 400 });

    const options: { id: string; text: string }[] = JSON.parse(poll.options);
    if (!options.some((o) => o.id === optionId)) {
      return NextResponse.json({ error: "گزینه انتخابی معتبر نیست" }, { status: 400 });
    }

    const votes: Record<string, number> = JSON.parse(poll.votes);
    votes[optionId] = (votes[optionId] || 0) + 1;

    const updated = await db.poll.update({
      where: { id: pollId },
      data: { votes: JSON.stringify(votes), totalVotes: { increment: 1 } },
      include: { product: { select: { title: true } } },
    });

    /* ===== پاداش گیمیفیکیشن برای مشارکت در نظرسنجی ===== */
    let gamify: any = null;
    if (userId) {
      await awardPoints(userId, 10, "پاداش مشارکت در نظرسنجی");
      const levelUp = await awardXp(userId, 5);
      await bumpUserStat(userId, "pollVotes", 1);
      const missionsCompleted = await recordEvent(userId, "poll_vote");
      const badgesUnlocked = await checkBadges(userId);
      gamify = { pointsGained: 10, xpGained: 5, levelUp, missionsCompleted, badgesUnlocked };
    }

    return NextResponse.json({ poll: serializePoll(updated), gamify });
  } catch (e) {
    logRouteError("/api/polls", e);
    return NextResponse.json({ error: "خطا در ثبت رأی" }, { status: 500 });
  }
}
