import { sanitizeHtml } from "@/lib/sanitize";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { revalidatePost } from "@/lib/ssr/revalidate";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   مدیریت بلاگ (ادمین) — /api/admin/blog
   GET              → آمار + نوشته‌ها (با پیش‌نویس) + دسته‌ها + نظرات
   POST  action:
     - post-save        → ایجاد/ویرایش نوشته
     - post-delete      → حذف
     - post-toggle      → انتشار/پیش‌نویس
     - post-feature     → شاخص/عادی
     - post-pin         → سنجاق/برداشتن
     - cat-save         → ایجاد/ویرایش دسته
     - cat-delete       → حذف دسته (با جابه‌جایی پست‌ها به دسته اول)
     - comment-approve  → تأیید/رد نظر
     - comment-delete   → حذف نظر
     - settings-save    → تنظیمات بلاگ (Setting)
   ================================================================ */

function slugify(input: string): string {
  const base = input
    .trim()
    .toLowerCase()
    .replace(/[\s\u200c]+/g, "-")
    .replace(/[^a-z0-9\u0600-\u06FF-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return base || `post-${Date.now()}`;
}

function serializePost(p: any) {
  return {
    id: p.id,
    title: p.title,
    slug: p.slug,
    subtitle: p.subtitle,
    excerpt: p.excerpt,
    coverImage: p.coverImage,
    content: p.content,
    authorName: p.authorName,
    authorId: p.authorId,
    tags: JSON.parse(p.tags || "[]"),
    status: p.status,
    kind: p.kind,
    videoUrl: p.videoUrl,
    reviewScore: p.reviewScore,
    reviewVerdict: p.reviewVerdict,
    pros: p.pros ? JSON.parse(p.pros) : null,
    cons: p.cons ? JSON.parse(p.cons) : null,
    views: p.views,
    readingMinutes: p.readingMinutes,
    isFeatured: p.isFeatured,
    pinned: p.pinned,
    focusKeyword: p.focusKeyword,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    publishedAt: p.publishedAt instanceof Date ? p.publishedAt.toISOString() : p.publishedAt,
    categoryId: p.categoryId,
    category: p.category ? { id: p.category.id, title: p.category.title, slug: p.category.slug, icon: p.category.icon, color: p.category.color } : null,
    commentCount: p._count?.comments ?? 0,
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const status = req.nextUrl.searchParams.get("status") || "";

    const where: any = {};
    if (status === "published" || status === "draft") where.status = status;

    const [posts, categories, recentComments, totalViews, settingsRow, totalComments] = await Promise.all([
      db.post.findMany({
        where,
        orderBy: [{ pinned: "desc" }, { publishedAt: "desc" }],
        include: { category: true, _count: { select: { comments: true } } },
      }),
      db.blogCategory.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { posts: true } } } }),
      db.postComment.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        include: { user: { select: { id: true, name: true } }, post: { select: { title: true, slug: true } } },
      }),
      db.post.aggregate({ _sum: { views: true } }),
      db.setting.findUnique({ where: { key: "blog" } }),
      db.postComment.count(),
    ]);

    return NextResponse.json({
      posts: posts.map(serializePost),
      categories: categories.map((c: any) => ({
        id: c.id, title: c.title, slug: c.slug, icon: c.icon, color: c.color, kind: c.kind,
        sortOrder: c.sortOrder, active: c.active, postCount: c._count.posts,
      })),
      comments: recentComments.map((c: any) => ({
        id: c.id,
        body: c.body,
        likes: c.likes,
        approved: c.approved,
        createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
        user: { id: c.user?.id, name: c.user?.name || "کاربر" },
        post: { title: c.post?.title, slug: c.post?.slug },
      })),
      stats: {
        total: posts.length,
        published: posts.filter((p) => p.status === "published").length,
        drafts: posts.filter((p) => p.status === "draft").length,
        featured: posts.filter((p) => p.isFeatured).length,
        totalViews: totalViews._sum.views || 0,
        totalComments,
        pendingComments: recentComments.filter((c) => !c.approved).length,
      },
      settings: settingsRow ? JSON.parse(settingsRow.value) : { blogTitle: "مجله دیجی‌استور", postsPerPage: 12, showOnHome: true },
    });
  } catch (e) {
    logRouteError("/api/admin/blog", e);
    return NextResponse.json({ error: "خطا در دریافت داده‌های بلاگ" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const { action } = body;

    /* ---------- ایجاد / ویرایش نوشته ---------- */
    if (action === "post-save") {
      const d = body.post || {};
      if (!d.title?.trim()) return NextResponse.json({ error: "عنوان الزامی است" }, { status: 400 });
      if (!d.categoryId) return NextResponse.json({ error: "دسته‌بندی الزامی است" }, { status: 400 });

      const data: any = {
        title: d.title.trim(),
        subtitle: (d.subtitle || "").trim(),
        excerpt: (d.excerpt || "").trim(),
        coverImage: (d.coverImage || "").trim(),
        /* ذخیره هم پاک‌سازی می‌شود (render هم sanitize می‌کند — لایه دوم) */
        content: sanitizeHtml(typeof d.content === "string" ? d.content : ""),
        categoryId: d.categoryId,
        authorId: admin.id,
        authorName: (d.authorName || "").trim() || "تحریریه دیجی‌استور",
        tags: JSON.stringify(
          Array.isArray(d.tags)
            ? d.tags.map((t: string) => t.trim()).filter(Boolean)
            : String(d.tags || "").split(/[,،]/).map((t: string) => t.trim()).filter(Boolean)
        ),
        status: d.status === "draft" ? "draft" : "published",
        kind: ["news", "review", "video", "guide"].includes(d.kind) ? d.kind : "news",
        videoUrl: d.videoUrl?.trim() || null,
        reviewScore: d.kind === "review" && d.reviewScore != null ? Math.max(0, Math.min(100, parseInt(d.reviewScore, 10) || 0)) : null,
        reviewVerdict: d.reviewVerdict?.trim() || null,
        pros: Array.isArray(d.pros) && d.pros.length ? JSON.stringify(d.pros) : null,
        cons: Array.isArray(d.cons) && d.cons.length ? JSON.stringify(d.cons) : null,
        readingMinutes: Math.max(1, Math.min(60, parseInt(d.readingMinutes, 10) || 4)),
        isFeatured: !!d.isFeatured,
        pinned: !!d.pinned,
        /* سئو (پنل Yoast-گونه) */
        focusKeyword: d.focusKeyword?.trim()?.slice(0, 120) || null,
        seoTitle: d.seoTitle?.trim()?.slice(0, 180) || null,
        seoDescription: d.seoDescription?.trim()?.slice(0, 320) || null,
      };

      if (d.id) {
        const existing = await db.post.findUnique({ where: { id: d.id } });
        if (!existing) return NextResponse.json({ error: "نوشته پیدا نشد" }, { status: 404 });
        /* اسلاگ تکراری نشود */
        let slug = d.slug?.trim() ? slugify(d.slug) : existing.slug;
        const dup = await db.post.findFirst({ where: { slug, id: { not: existing.id } } });
        if (dup) slug = `${slug}-${Date.now().toString(36)}`;
        await db.post.update({ where: { id: d.id }, data: { ...data, slug } });
        revalidatePost(slug);
        if (existing.slug !== slug) revalidatePost(existing.slug);
        return NextResponse.json({ ok: true, message: "نوشته به‌روزرسانی شد" });
      } else {
        let slug = slugify(d.slug || d.title);
        const dup = await db.post.findUnique({ where: { slug } });
        if (dup) slug = `${slug}-${Date.now().toString(36)}`;
        const created = await db.post.create({ data: { ...data, slug, publishedAt: new Date() } });
        revalidatePost(slug);
        return NextResponse.json({ ok: true, id: created.id, message: "نوشته جدید ساخته شد" });
      }
    }

    /* ---------- حذف نوشته ---------- */
    if (action === "post-delete") {
      const existing = await db.post.findUnique({ where: { id: body.id }, select: { slug: true } });
      await db.postComment.deleteMany({ where: { postId: body.id } });
      await db.post.delete({ where: { id: body.id } });
      revalidatePost(existing?.slug);
      return NextResponse.json({ ok: true, message: "نوشته حذف شد" });
    }

    /* ---------- تغییر وضعیت انتشار ---------- */
    if (action === "post-toggle") {
      const p = await db.post.findUnique({ where: { id: body.id } });
      if (!p) return NextResponse.json({ error: "پیدا نشد" }, { status: 404 });
      const next = p.status === "published" ? "draft" : "published";
      await db.post.update({
        where: { id: body.id },
        data: { status: next, publishedAt: next === "published" ? new Date() : p.publishedAt },
      });
      revalidatePost(p.slug);
      return NextResponse.json({ ok: true, status: next, message: next === "published" ? "منتشر شد" : "به پیش‌نویس برگشت" });
    }

    /* ---------- شاخص / سنجاق ---------- */
    if (action === "post-feature" || action === "post-pin") {
      const p = await db.post.findUnique({ where: { id: body.id } });
      if (!p) return NextResponse.json({ error: "پیدا نشد" }, { status: 404 });
      const field = action === "post-feature" ? "isFeatured" : "pinned";
      await db.post.update({ where: { id: body.id }, data: { [field]: !p[field] } });
      return NextResponse.json({ ok: true, message: "انجام شد" });
    }

    /* ---------- دسته‌بندی ---------- */
    if (action === "cat-save") {
      const d = body.category || {};
      if (!d.title?.trim()) return NextResponse.json({ error: "عنوان دسته الزامی است" }, { status: 400 });
      const data = {
        title: d.title.trim(),
        slug: d.slug?.trim() ? slugify(d.slug) : slugify(d.title),
        icon: d.icon || "📰",
        color: d.color || "#ef4056",
        kind: ["news", "gaming", "review"].includes(d.kind) ? d.kind : "news",
        sortOrder: parseInt(d.sortOrder, 10) || 0,
        active: d.active !== false,
      };
      if (d.id) {
        await db.blogCategory.update({ where: { id: d.id }, data });
      } else {
        const ex = await db.blogCategory.findUnique({ where: { slug: data.slug } });
        if (ex) return NextResponse.json({ error: "اسلاگ دسته تکراری است" }, { status: 400 });
        await db.blogCategory.create({ data });
      }
      return NextResponse.json({ ok: true, message: "دسته ذخیره شد" });
    }

    if (action === "cat-delete") {
      /* دسته جایگزین = اولین دسته‌ای که خودِ دسته حذف‌شونده نیست */
      const fallback = await db.blogCategory.findFirst({ where: { id: { not: body.id } }, orderBy: { sortOrder: "asc" } });
      if (!fallback) return NextResponse.json({ error: "حداقل یک دسته‌بندی باید باقی بماند" }, { status: 400 });
      await db.post.updateMany({ where: { categoryId: body.id }, data: { categoryId: fallback.id } });
      await db.blogCategory.delete({ where: { id: body.id } });
      return NextResponse.json({ ok: true, message: `دسته حذف شد؛ نوشته‌ها به «${fallback.title}» منتقل شدند` });
    }

    /* ---------- نظرات ---------- */
    if (action === "comment-approve") {
      await db.postComment.update({ where: { id: body.id }, data: { approved: !!body.approved } });
      return NextResponse.json({ ok: true, message: body.approved ? "نظر تأیید شد" : "نظر پنهان شد" });
    }
    if (action === "comment-delete") {
      await db.postComment.delete({ where: { id: body.id } });
      return NextResponse.json({ ok: true, message: "نظر حذف شد" });
    }

    /* ---------- تنظیمات بلاگ ---------- */
    if (action === "settings-save") {
      const s = body.settings || {};
      const value = JSON.stringify({
        blogTitle: (s.blogTitle || "مجله دیجی‌استور").trim(),
        postsPerPage: Math.max(4, Math.min(24, parseInt(s.postsPerPage, 10) || 12)),
        showOnHome: s.showOnHome !== false,
      });
      await db.setting.upsert({ where: { key: "blog" }, update: { value }, create: { key: "blog", value } });
      return NextResponse.json({ ok: true, message: "تنظیمات بلاگ ذخیره شد" });
    }

    return NextResponse.json({ error: "عملیات ناشناخته" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/blog", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
