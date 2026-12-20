import { NextRequest, NextResponse } from "next/server";
import { revalidatePost } from "@/lib/ssr/revalidate";
import { db } from "@/lib/db";
import { verifyAccessToken } from "@/lib/jwt";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   نظرات نوشته‌ها — GET/POST /api/posts/[slug]/comments
   POST با OAuth2/JWT احراز هویت می‌شود.
   ================================================================ */

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const post = await db.post.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!post || post.status !== "published") {
      return NextResponse.json({ error: "نوشته پیدا نشد" }, { status: 404 });
    }
    const comments = await db.postComment.findMany({
      where: { postId: post.id, approved: true },
      orderBy: { createdAt: "desc" },
      include: { user: { select: { id: true, name: true } } },
    });
    return NextResponse.json({
      comments: comments.map((c) => ({
        id: c.id,
        body: c.body,
        likes: c.likes,
        createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
        user: { id: c.user?.id, name: c.user?.name || "کاربر دیجی‌استور" },
      })),
    });
  } catch (e) {
    logRouteError("/api/posts/[slug]/comments", e);
    return NextResponse.json({ comments: [] }, { status: 500 });
  }
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    /* احراز هویت — Authorization: Bearer <access_token> */
    const auth = req.headers.get("authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    const verify = token ? verifyAccessToken(token) : null;
    if (!verify?.valid || !verify.payload?.sub) {
      return NextResponse.json({ error: "برای ثبت نظر ابتدا وارد حساب خود شوید" }, { status: 401 });
    }

    const { slug } = await params;
    const post = await db.post.findUnique({ where: { slug }, select: { id: true, status: true } });
    if (!post || post.status !== "published") {
      return NextResponse.json({ error: "نوشته پیدا نشد" }, { status: 404 });
    }

    const { body } = await req.json();
    const text = (body || "").toString().trim();
    if (text.length < 3) return NextResponse.json({ error: "متن نظر خیلی کوتاه است" }, { status: 400 });
    if (text.length > 1000) return NextResponse.json({ error: "متن نظر نباید بیشتر از ۱۰۰۰ نویسه باشد" }, { status: 400 });

    const user = await db.user.findUnique({ where: { id: verify.payload.sub }, select: { id: true, name: true } });
    if (!user) return NextResponse.json({ error: "کاربر پیدا نشد" }, { status: 401 });

    const created = await db.postComment.create({
      data: { postId: post.id, userId: user.id, body: text, approved: true },
    });

    /* Phase 5.4 — نظرات صفحه نوشته تازه شود */
    revalidatePost(slug);

    return NextResponse.json({
      comment: {
        id: created.id,
        body: created.body,
        likes: created.likes,
        createdAt: created.createdAt instanceof Date ? created.createdAt.toISOString() : created.createdAt,
        user: { id: user.id, name: user.name || "کاربر دیجی‌استور" },
      },
    });
  } catch (e) {
    logRouteError("/api/posts/[slug]/comments", e);
    return NextResponse.json({ error: "خطا در ثبت نظر" }, { status: 500 });
  }
}
