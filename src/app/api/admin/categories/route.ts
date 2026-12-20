import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { revalidateCategory } from "@/lib/ssr/revalidate";
import { logRouteError } from "@/lib/logger";

/** GET /api/admin/categories — full tree with product counts */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const categories = await db.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: { title: "asc" },
    });

    const nodes = categories.map((c) => ({
      id: c.id,
      title: c.title,
      slug: c.slug,
      icon: c.icon,
      color: c.color,
      image: c.image,
      parentId: c.parentId,
      productCount: c._count.products,
    }));

    const tree = nodes
      .filter((n) => !n.parentId)
      .map((parent) => ({
        ...parent,
        children: nodes.filter((n) => n.parentId === parent.id),
      }));

    return NextResponse.json({ categories: nodes, tree });
  } catch (e) {
    logRouteError("/api/admin/categories", e);
    return NextResponse.json({ error: "خطا در دریافت دسته‌بندی‌ها" }, { status: 500 });
  }
}

function slugify(title: string, fallback?: string) {
  const base = (fallback || title)
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w\u0600-\u06FF-]/g, "");
  return base || `cat-${Date.now()}`;
}

/** POST /api/admin/categories — create */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    if (!body.title?.trim()) return NextResponse.json({ error: "عنوان دسته‌بندی الزامی است" }, { status: 400 });

    const slug = body.slug?.trim() ? slugify(body.title, body.slug) : slugify(body.title);
    const dup = await db.category.findUnique({ where: { slug } });
    if (dup) return NextResponse.json({ error: "این نامک (slug) قبلاً استفاده شده است" }, { status: 400 });

    const category = await db.category.create({
      data: {
        title: body.title.trim(),
        slug,
        icon: body.icon?.trim() || null,
        color: body.color?.trim() || null,
        image: body.image?.trim() || null,
        parentId: body.parentId || null,
      },
    });
    /* Phase 5.4 — منوی هدر و لیست‌ها تازه شوند */
    revalidateCategory(category.id);
    return NextResponse.json({ category });
  } catch (e) {
    logRouteError("/api/admin/categories", e);
    return NextResponse.json({ error: "خطا در ایجاد دسته‌بندی" }, { status: 500 });
  }
}

/** PATCH /api/admin/categories — update */
export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    if (!body.id) return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });

    const data: any = {};
    if (body.title != null) data.title = String(body.title).trim();
    if (body.icon != null) data.icon = String(body.icon).trim() || null;
    if (body.color != null) data.color = String(body.color).trim() || null;
    if (body.image != null) data.image = String(body.image).trim() || null;
    if (body.parentId !== undefined) {
      if (body.parentId === body.id) {
        return NextResponse.json({ error: "دسته‌بندی نمی‌تواند والد خودش باشد" }, { status: 400 });
      }
      data.parentId = body.parentId || null;
    }

    const category = await db.category.update({ where: { id: body.id }, data });
    revalidateCategory(category.id);
    return NextResponse.json({ category });
  } catch (e) {
    logRouteError("/api/admin/categories", e);
    return NextResponse.json({ error: "خطا در ویرایش دسته‌بندی" }, { status: 500 });
  }
}

/** DELETE /api/admin/categories?id= — refuses when it has children or products */
export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });

    const children = await db.category.count({ where: { parentId: id } });
    if (children > 0) {
      return NextResponse.json({ error: "ابتدا زیردسته‌های این دسته را حذف یا منتقل کنید" }, { status: 400 });
    }
    const products = await db.product.count({ where: { categoryId: id } });
    if (products > 0) {
      return NextResponse.json({ error: "این دسته دارای محصول است و قابل حذف نیست" }, { status: 400 });
    }

    await db.category.delete({ where: { id } });
    revalidateCategory(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/categories", e);
    return NextResponse.json({ error: "خطا در حذف دسته‌بندی" }, { status: 500 });
  }
}
