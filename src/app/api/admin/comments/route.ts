import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { logRouteError } from "@/lib/logger";

/** GET /api/admin/comments — all comments with product + user, filterable */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const rating = sp.get("rating") || "";

    const comments = await db.comment.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        user: { select: { name: true } },
        product: { select: { id: true, title: true, images: true } },
      },
    });

    let list = comments.map((c) => ({
      id: c.id,
      rating: c.rating,
      title: c.title,
      body: c.body,
      positives: JSON.parse(c.positives || "[]"),
      negatives: JSON.parse(c.negatives || "[]"),
      recommends: c.recommends,
      likes: c.likes,
      images: JSON.parse(c.images || "[]"),
      verifiedPurchase: c.verifiedPurchase === true,
      user: c.user?.name || "کاربر حذف‌شده",
      product: {
        id: c.product?.id || "",
        title: c.product?.title || "محصول حذف‌شده",
        image: (JSON.parse(c.product?.images || "[]") as string[])[0] || "",
      },
      createdAt: c.createdAt.toISOString(),
    }));

    if (search) list = list.filter((c) => c.title.includes(search) || c.body.includes(search) || c.user.includes(search));
    if (rating === "good") list = list.filter((c) => c.rating >= 4);
    else if (rating === "bad") list = list.filter((c) => c.rating <= 2);
    else if (rating) list = list.filter((c) => c.rating === Number(rating));

    return NextResponse.json({ comments: list, total: list.length });
  } catch (e) {
    logRouteError("/api/admin/comments", e);
    return NextResponse.json({ error: "خطا در دریافت نظرات" }, { status: 500 });
  }
}

/** DELETE /api/admin/comments?id= — moderate (remove) a comment */
export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });

    const comment = await db.comment.findUnique({ where: { id } });
    if (!comment) return NextResponse.json({ error: "نظر یافت نشد" }, { status: 404 });

    await db.comment.delete({ where: { id } });

    // Recalculate product rating from remaining comments
    const remaining = await db.comment.findMany({ where: { productId: comment.productId } });
    if (remaining.length) {
      const avg = remaining.reduce((s, c) => s + c.rating, 0) / remaining.length;
      await db.product.update({
        where: { id: comment.productId },
        data: { rating: Math.round(avg * 10) / 10, reviewCount: remaining.length },
      });
    } else {
      await db.product.update({
        where: { id: comment.productId },
        data: { rating: 0, reviewCount: 0 },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/comments", e);
    return NextResponse.json({ error: "خطا در حذف نظر" }, { status: 500 });
  }
}
