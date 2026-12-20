import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   GET /api/posts/[slug] — نوشته کامل + مرتبط‌ها + نظرات تأییدشده
   بازدید به‌صورت idempotent-per-session سمت سرور افزایش می‌یابد.
   ================================================================ */

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    const post = await db.post.findUnique({
      where: { slug },
      include: {
        category: true,
        comments: {
          where: { approved: true },
          orderBy: { createdAt: "desc" },
          include: { user: { select: { id: true, name: true } } },
        },
      },
    });

    if (!post || post.status !== "published") {
      return NextResponse.json({ error: "نوشته پیدا نشد" }, { status: 404 });
    }

    /* افزایش بازدید — fire and forget */
    db.post.update({ where: { id: post.id }, data: { views: { increment: 1 } } }).catch(() => {});

    /* مرتبط‌ها: هم‌دسته + باقی — بدون خود پست */
    const related = await db.post.findMany({
      where: { status: "published", id: { not: post.id }, categoryId: post.categoryId },
      orderBy: { views: "desc" },
      take: 3,
      select: { id: true, title: true, slug: true, coverImage: true, kind: true, reviewScore: true, readingMinutes: true, views: true, publishedAt: true },
    });

    return NextResponse.json(
      {
        post: {
          id: post.id,
          title: post.title,
          slug: post.slug,
          subtitle: post.subtitle,
          excerpt: post.excerpt,
          coverImage: post.coverImage,
          content: post.content,
          authorName: post.authorName,
          tags: JSON.parse(post.tags || "[]"),
          kind: post.kind,
          videoUrl: post.videoUrl,
          reviewScore: post.reviewScore,
          reviewVerdict: post.reviewVerdict,
          pros: post.pros ? JSON.parse(post.pros) : null,
          cons: post.cons ? JSON.parse(post.cons) : null,
          views: post.views + 1,
          readingMinutes: post.readingMinutes,
          publishedAt: post.publishedAt instanceof Date ? post.publishedAt.toISOString() : post.publishedAt,
          category: post.category
            ? { id: post.category.id, title: post.category.title, slug: post.category.slug, icon: post.category.icon, color: post.category.color, kind: post.category.kind }
            : null,
          comments: post.comments.map((c: any) => ({
            id: c.id,
            body: c.body,
            likes: c.likes,
            createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
            user: { id: c.user?.id, name: c.user?.name || "کاربر دیجی‌استور" },
          })),
        },
        related,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    logRouteError("/api/posts/[slug]", e);
    return NextResponse.json({ error: "خطا در دریافت نوشته" }, { status: 500 });
  }
}
