import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logRouteError } from "@/lib/logger";

function serializeProduct(p: any) {
  return {
    id: p.id,
    title: p.title,
    titleEn: p.titleEn,
    brand: p.brand,
    description: p.description,
    price: p.price,
    discount: p.discount,
    finalPrice: p.discount ? Math.round((p.price * (100 - p.discount)) / 100 / 1000) * 1000 : p.price,
    rating: p.rating,
    reviewCount: p.reviewCount,
    stock: p.stock,
    sold: p.sold,
    viewed: p.viewed,
    images: JSON.parse(p.images || "[]"),
    colors: p.colors ? JSON.parse(p.colors) : [],
    specs: p.specs ? JSON.parse(p.specs) : [],
    isAmazing: p.isAmazing,
    freeShipping: p.freeShipping,
    categoryId: p.categoryId,
    /* ===== فروشندگان و زمان ارسال ===== */
    sellerId: p.sellerId || null,
    sellerName: p.seller?.name || null,
    sellerIsMarketplace: p.seller?.isMarketplace ?? false,
    sellerActive: p.sellerId ? (p.seller?.active ?? true) : true,
    preparationDays: p.preparationDays || 0,
    /* محتوای غنی و سئو */
    keyFeatures: p.keyFeatures ? JSON.parse(p.keyFeatures) : [],
    warranty: p.warranty || null,
    returnPolicy: p.returnPolicy || null,
    metaTitle: p.metaTitle || null,
    metaDescription: p.metaDescription || null,
    videoUrl: p.videoUrl || null,
  };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const p = await db.product.findUnique({
      where: { id },
      include: {
        category: true,
        seller: { select: { id: true, name: true, isMarketplace: true, active: true } },
      },
    });
    if (!p) {
      return NextResponse.json({ error: "محصول یافت نشد" }, { status: 404 });
    }
    // کالای فروشنده غیرفعال همچنان قابل مشاهده است اما خرید آن مسدود می‌شود (sellerActive=false)

    // increment view count (fire & forget)
    db.product.update({ where: { id }, data: { viewed: { increment: 1 } } }).catch(() => {});

    const comments = await db.comment.findMany({
      where: { productId: id },
      include: { user: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    const similar = await db.product.findMany({
      where: { categoryId: p.categoryId, id: { not: id } },
      take: 10,
      orderBy: { rating: "desc" },
      include: { seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
    });

    // Q&A for this product — answered first, then newest
    const questions = await db.question.findMany({
      where: { productId: id },
      include: { user: { select: { name: true } } },
      orderBy: [{ answer: { sort: "desc" } }, { createdAt: "desc" }],
    });

    // نظرسنجی‌های فعال این محصول
    const polls = await db.poll.findMany({
      where: { productId: id, active: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      product: {
        ...serializeProduct(p),
        category: {
          id: p.category.id,
          title: p.category.title,
          slug: p.category.slug,
          parentId: p.category.parentId,
        },
      },
      comments: comments.map((c) => ({
        id: c.id,
        rating: c.rating,
        title: c.title,
        body: c.body,
        positives: c.positives ? JSON.parse(c.positives) : [],
        negatives: c.negatives ? JSON.parse(c.negatives) : [],
        recommends: c.recommends,
        likes: c.likes,
        createdAt: c.createdAt.toISOString(),
        images: c.images ? JSON.parse(c.images) : [],
        verifiedPurchase: c.verifiedPurchase === true,
        user: { name: c.user.name || "کاربر دیجی‌استور" },
      })),
      similar: similar.map(serializeProduct),
      questions: questions.map((q) => ({
        id: q.id,
        body: q.body,
        answer: q.answer,
        answeredAt: q.answeredAt ? q.answeredAt.toISOString() : null,
        likes: q.likes,
        createdAt: q.createdAt.toISOString(),
        user: { name: q.user.name || "کاربر دیجی‌استور" },
      })),
      polls: polls.map((pl) => {
        const options: { id: string; text: string }[] = JSON.parse(pl.options);
        const votes: Record<string, number> = JSON.parse(pl.votes);
        const total = pl.totalVotes;
        return {
          id: pl.id,
          question: pl.question,
          options: options.map((o) => ({
            id: o.id,
            text: o.text,
            votes: votes[o.id] || 0,
            pct: total ? Math.round(((votes[o.id] || 0) / total) * 100) : 0,
          })),
          totalVotes: total,
        };
      }),
    });
  } catch (e) {
    logRouteError("/api/products/[id]", e);
    return NextResponse.json({ error: "خطا در دریافت محصول" }, { status: 500 });
  }
}
