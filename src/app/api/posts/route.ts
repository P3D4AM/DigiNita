import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   API عمومی بلاگ — GET /api/posts
   پارامترها:
   - category=slug       → فیلتر دسته‌بندی
   - kind=news|review|video|guide → نوع محتوا
   - tag=موبیل           → فیلتر برچسب
   - q=جستجو             → جستجو در عنوان/خلاصه
   - featured=true       → فقط شاخص‌ها (هیرو)
   - sort=latest|popular → ترتیب
   - page & perPage      → صفحه‌بندی (پیش‌فرض ۱ و ۱۲)
   ================================================================ */

function serialize(p: any, withContent = false) {
  const base: Record<string, unknown> = {
    id: p.id,
    title: p.title,
    slug: p.slug,
    subtitle: p.subtitle,
    excerpt: p.excerpt,
    coverImage: p.coverImage,
    authorName: p.authorName,
    tags: JSON.parse(p.tags || "[]"),
    kind: p.kind,
    videoUrl: p.videoUrl,
    reviewScore: p.reviewScore,
    reviewVerdict: p.reviewVerdict,
    views: p.views,
    readingMinutes: p.readingMinutes,
    isFeatured: p.isFeatured,
    pinned: p.pinned,
    publishedAt: p.publishedAt instanceof Date ? p.publishedAt.toISOString() : p.publishedAt,
    commentCount: p._count?.comments ?? 0,
    category: p.category
      ? { id: p.category.id, title: p.category.title, slug: p.category.slug, icon: p.category.icon, color: p.category.color, kind: p.category.kind }
      : null,
  };
  if (withContent) {
    base.content = p.content;
    base.pros = p.pros ? JSON.parse(p.pros) : null;
    base.cons = p.cons ? JSON.parse(p.cons) : null;
  }
  return base;
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category") || "";
    const kind = sp.get("kind") || "";
    const tag = sp.get("tag") || "";
    const q = (sp.get("q") || "").trim();
    const featured = sp.get("featured") === "true";
    const sort = sp.get("sort") || "latest";
    const page = Math.max(1, parseInt(sp.get("page") || "1", 10));
    const perPage = Math.min(24, Math.max(1, parseInt(sp.get("perPage") || "12", 10)));
    const exclude = sp.get("exclude") || "";

    const where: any = { status: "published" };
    if (category) where.category = { slug: category };
    if (kind) where.kind = kind;
    if (featured) where.isFeatured = true;
    if (exclude) where.id = { not: exclude };
    if (tag) where.tags = { contains: `"${tag}"` };
    if (q) where.OR = [{ title: { contains: q } }, { excerpt: { contains: q } }, { subtitle: { contains: q } }];

    const orderBy: any = sort === "popular" ? { views: "desc" as const } : { publishedAt: "desc" as const };

    const [total, posts] = await Promise.all([
      db.post.count({ where }),
      db.post.findMany({
        where,
        orderBy: [{ pinned: "desc" as const }, orderBy],
        skip: (page - 1) * perPage,
        take: perPage,
        include: { category: true, _count: { select: { comments: { where: { approved: true } } } } },
      }),
    ]);

    /* دسته‌بندی‌های فعال + شمارش پست منتشرشده */
    const categories = await db.blogCategory.findMany({
      where: { active: true },
      orderBy: { sortOrder: "asc" },
      include: { _count: { select: { posts: { where: { status: "published" } } } } },
    });

    return NextResponse.json(
      {
        posts: posts.map((p) => serialize(p)),
        total,
        page,
        perPage,
        categories: categories.map((c: any) => ({
          id: c.id, title: c.title, slug: c.slug, icon: c.icon, color: c.color, kind: c.kind,
          postCount: c._count.posts,
        })),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (e) {
    logRouteError("/api/posts", e);
    return NextResponse.json({ posts: [], total: 0, categories: [], error: "خطا در دریافت نوشته‌ها" }, { status: 500 });
  }
}
