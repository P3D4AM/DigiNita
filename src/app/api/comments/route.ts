import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { awardPoints, awardXp, recordEvent, checkBadges } from "@/lib/gamify";
import { getUserFromRequest, unauthorized } from "@/lib/authGuards";
import { hasPurchased } from "@/lib/reviews";
import { revalidateProduct } from "@/lib/ssr/revalidate";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   ثبت دیدگاه محصول
   - احراز هویت: فقط JWT Bearer — userId از توکن (نه بدنه درخواست)
   - متن دیدگاه: برای همه کاربران → ۵۰ امتیاز + ۳۰ XP
   - عکس محصول (فقط خریدار): به‌ازای هر عکس ۲۵ امتیاز + ۱۰ XP جداگانه
   - خریدارهای تأییدشده نشان «خریدار» می‌گیرند
   ================================================================ */

const COMMENT_POINTS = 50;
const COMMENT_XP = 30;
const PHOTO_POINTS = 25;
const PHOTO_XP = 10;
const MAX_PHOTOS = 4;

export async function POST(req: NextRequest) {
  try {
    // ⚠️ امنیت: هویت فقط از JWT Bearer — userId ارسالی کلاینت نادیده گرفته می‌شود
    const auth = await getUserFromRequest(req);
    if (!auth) return unauthorized("برای ثبت دیدگاه ابتدا وارد حساب خود شوید");
    const userId = auth.user.id;

    const { productId, rating, title, body, positives, negatives, recommends, images } =
      await req.json();
    if (!productId || !userId || !rating || !body) {
      return NextResponse.json({ error: "امتیاز و متن دیدگاه الزامی است" }, { status: 400 });
    }
    const [product] = await Promise.all([
      db.product.findUnique({ where: { id: productId } }),
    ]);
    if (!product) {
      return NextResponse.json({ error: "محصول یافت نشد" }, { status: 404 });
    }

    /* عکس‌ها فقط برای خریدارِ همین کالا */
    const purchased = await hasPurchased(userId, productId);
    let photoUrls: string[] = [];
    if (Array.isArray(images) && images.length > 0) {
      if (!purchased) {
        return NextResponse.json(
          { error: "افزودن عکس فقط برای خریداران این کالا ممکن است" },
          { status: 403 },
        );
      }
      photoUrls = images
        .filter((u: any) => typeof u === "string" && /^\/uploads\/reviews\/[a-z0-9-]+\.(jpg|jpeg|png|webp|gif)$/i.test(u))
        .slice(0, MAX_PHOTOS);
    }

    const comment = await db.comment.create({
      data: {
        productId,
        userId,
        rating: Math.max(1, Math.min(5, Number(rating))),
        title: title || "دیدگاه کاربر",
        body,
        positives: positives?.length ? JSON.stringify(positives) : null,
        negatives: negatives?.length ? JSON.stringify(negatives) : null,
        recommends: recommends ?? true,
        images: photoUrls.length ? JSON.stringify(photoUrls) : null,
        verifiedPurchase: purchased,
        photoRewarded: photoUrls.length > 0,
      },
      include: { user: { select: { name: true } } },
    });

    /* Phase 5.4 — لیست دیدگاه‌های صفحه محصول تازه شود */
    revalidateProduct(productId);

    // Webhook: رویداد ثبت دیدگاه جدید
    import("@/lib/webhooks")
      .then(({ dispatchWebhookEvent }) =>
        dispatchWebhookEvent("comment.created", {
          commentId: comment.id,
          productId,
          productTitle: product.title,
          userId,
          rating: comment.rating,
          photos: photoUrls.length,
        })
      )
      .catch(() => {});

    // update product rating (weighted) & increment review count
    const prevCount = Math.max(product.reviewCount, 1);
    const newRating =
      (product.rating * prevCount + comment.rating) / (prevCount + 1);
    await db.product.update({
      where: { id: productId },
      data: {
        rating: Math.round(newRating * 10) / 10,
        reviewCount: { increment: 1 },
      },
    });

    /* ===== پاداش‌ها — جداگانه برای متن و عکس ===== */
    await awardPoints(userId, COMMENT_POINTS, "پاداش ثبت دیدگاه محصول");
    const photoPoints = photoUrls.length * PHOTO_POINTS;
    const photoXp = photoUrls.length * PHOTO_XP;
    if (photoPoints > 0) {
      await awardPoints(userId, photoPoints, `پاداش ${photoUrls.length} عکس از محصول خریداری‌شده`);
    }
    const levelUp = await awardXp(userId, COMMENT_XP + photoXp);
    const missionsCompleted = await recordEvent(userId, "review");
    const badgesUnlocked = await checkBadges(userId);

    return NextResponse.json({
      comment: {
        id: comment.id,
        rating: comment.rating,
        title: comment.title,
        body: comment.body,
        positives: positives || [],
        negatives: negatives || [],
        recommends: comment.recommends,
        likes: 0,
        createdAt: comment.createdAt.toISOString(),
        images: photoUrls,
        verifiedPurchase: purchased,
        user: { name: comment.user.name || "کاربر دیجی‌استور" },
      },
      gamify: {
        pointsGained: COMMENT_POINTS + photoPoints,
        xpGained: COMMENT_XP + photoXp,
        commentPoints: COMMENT_POINTS,
        photoPoints,
        photoCount: photoUrls.length,
        levelUp,
        missionsCompleted,
        badgesUnlocked,
      },
    });
  } catch (e) {
    logRouteError("/api/comments", e);
    return NextResponse.json({ error: "خطا در ثبت دیدگاه" }, { status: 500 });
  }
}
