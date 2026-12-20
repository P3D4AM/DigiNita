import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { awardPoints, awardXp, recordEvent, checkBadges } from "@/lib/gamify";
import { revalidateProduct } from "@/lib/ssr/revalidate";
import { logRouteError } from "@/lib/logger";

/**
 * POST /api/questions — ثبت پرسش درباره یک کالا (Q&A).
 * هویت فقط از JWT (Phase 1.6): body: { productId, body }
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const { userId: clientUserId, productId, body } = await req.json();
    const mismatch = identityMismatch(auth.user, clientUserId);
    if (mismatch) return mismatch;

    if (!productId || !body?.trim()) {
      return NextResponse.json({ error: "متن پرسش و مشخصات کالا الزامی است" }, { status: 400 });
    }
    const product = await db.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });
    if (!product) return NextResponse.json({ error: "محصول یافت نشد" }, { status: 404 });
    if (body.trim().length < 10) {
      return NextResponse.json({ error: "پرسش باید حداقل ۱۰ کاراکتر باشد" }, { status: 400 });
    }
    if (body.trim().length > 500) {
      return NextResponse.json({ error: "پرسش حداکثر ۵۰۰ کاراکتر می‌تواند باشد" }, { status: 400 });
    }

    const q = await db.question.create({
      data: { userId, productId, body: body.trim() },
      include: { user: { select: { name: true } } },
    });

    /* Phase 5.4 — لیست پرسش‌های صفحه محصول تازه شود */
    revalidateProduct(productId);

    // Webhook: رویداد ثبت پرسش جدید
    import("@/lib/webhooks")
      .then(({ dispatchWebhookEvent }) =>
        dispatchWebhookEvent("question.created", {
          questionId: q.id,
          productId,
          userId,
        })
      )
      .catch(() => {});

    /* ===== پاداش باشگاه مشتریان + گیمیفیکیشن برای ثبت پرسش ===== */
    await awardPoints(userId, 20, "پاداش ثبت پرسش درباره کالا");
    const levelUp = await awardXp(userId, 15);
    const missionsCompleted = await recordEvent(userId, "question");
    const badgesUnlocked = await checkBadges(userId);

    return NextResponse.json({
      question: {
        id: q.id,
        body: q.body,
        answer: null,
        answeredAt: null,
        likes: 0,
        createdAt: q.createdAt.toISOString(),
        user: { name: q.user.name || "کاربر دیجی‌استور" },
      },
      gamify: { pointsGained: 20, xpGained: 15, levelUp, missionsCompleted, badgesUnlocked },
    });
  } catch (e) {
    logRouteError("/api/questions", e);
    return NextResponse.json({ error: "خطا در ثبت پرسش" }, { status: 500 });
  }
}
