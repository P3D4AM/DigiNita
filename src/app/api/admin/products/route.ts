import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized, serializeProduct } from "@/lib/adminAuth";
import { revalidateProduct } from "@/lib/ssr/revalidate";
import { sanitizeHtml } from "@/lib/sanitize";
import { logRouteError } from "@/lib/logger";

/** GET /api/admin/products — search / filter / sort / paginate */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const category = sp.get("category") || "";
    const stock = sp.get("stock") || ""; // low | out | in
    const sort = sp.get("sort") || "newest";
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const perPage = Math.min(50, Math.max(5, Number(sp.get("perPage")) || 10));

    let catIds: string[] = [];
    if (category) {
      const children = await db.category.findMany({ where: { parentId: category } });
      catIds = [category, ...children.map((c) => c.id)];
    }

    const where: any = {};
    if (search) {
      // expand common Persian transliterations to Latin equivalents
      const synonyms: Record<string, string> = {
        "ایفون": "iphone", "آیفون": "iphone", "ايفون": "iphone",
        "گلکسی": "galaxy", "گلکسى": "galaxy",
        "سونی": "sony", "سامسونگ": "samsung", "اپل": "apple",
        "مک بوک": "macbook", "مک‌بوک": "macbook",
        "ایرپاد": "airpods", "ایرباد": "buds",
      };
      const terms = [search];
      const norm = search.replace(/‌/g, " ").trim();
      for (const [fa, en] of Object.entries(synonyms)) {
        if (norm.includes(fa)) terms.push(en);
      }
      where.OR = [];
      for (const t of terms) {
        where.OR.push(
          { title: { contains: t } },
          { titleEn: { contains: t } },
          { brand: { contains: t } }
        );
      }
    }
    if (catIds.length) where.categoryId = { in: catIds };
    if (stock === "low") where.stock = { lte: 3, gt: 0 };
    else if (stock === "out") where.stock = { lte: 0 };
    else if (stock === "in") where.stock = { gt: 3 };

    const orderBy: any =
      sort === "newest" ? { createdAt: "desc" } :
      sort === "bestselling" ? { sold: "desc" } :
      sort === "viewed" ? { viewed: "desc" } :
      sort === "price-asc" ? { price: "asc" } :
      sort === "price-desc" ? { price: "desc" } :
      sort === "stock" ? { stock: "asc" } : { createdAt: "desc" };

    const [total, products] = await Promise.all([
      db.product.count({ where }),
      db.product.findMany({
        where,
        orderBy,
        include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true } } },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ]);
    return NextResponse.json({
      products: products.map((p) => serializeProduct(p)),
      total,
      page,
      perPage,
      pages: Math.ceil(total / perPage) || 1,
    });
  } catch (e) {
    logRouteError("/api/admin/products", e);
    return NextResponse.json({ error: "خطا در دریافت محصولات" }, { status: 500 });
  }
}

function validateBody(body: any) {
  if (!body.title?.trim()) return "عنوان محصول الزامی است";
  if (!body.brand?.trim()) return "برند الزامی است";
  if (!body.price || body.price < 1000) return "قیمت باید حداقل ۱٬۰۰۰ تومان باشد";
  if (body.discount != null && (body.discount < 0 || body.discount > 90)) return "درصد تخفیف باید بین ۰ تا ۹۰ باشد";
  if (body.stock == null || body.stock < 0) return "موجودی معتبر نیست";
  if (!body.categoryId) return "دسته‌بندی را انتخاب کنید";
  return null;
}

/** POST /api/admin/products — create */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const err = validateBody(body);
    if (err) return NextResponse.json({ error: err }, { status: 400 });

    const images = Array.isArray(body.images) ? body.images.filter(Boolean) : [];
    if (!images.length) return NextResponse.json({ error: "حداقل یک تصویر الزامی است" }, { status: 400 });

    const product = await db.product.create({
      data: {
        title: body.title.trim(),
        titleEn: body.titleEn?.trim() || null,
        brand: body.brand.trim(),
        description: sanitizeHtml(body.description) || "توضیحاتی برای این محصول ثبت نشده است.",
        price: Math.round(body.price),
        discount: Number(body.discount) || 0,
        stock: Math.round(body.stock),
        images: JSON.stringify(images),
        colors: JSON.stringify(Array.isArray(body.colors) ? body.colors : []),
        specs: JSON.stringify(Array.isArray(body.specs) ? body.specs : []),
        isAmazing: !!body.isAmazing,
        freeShipping: !!body.freeShipping,
        sellerId: body.sellerId || null,
        preparationDays: Math.max(0, Math.min(30, Number(body.preparationDays) || 0)),
        categoryId: body.categoryId,
        /* محتوای غنی و سئو */
        keyFeatures: JSON.stringify(Array.isArray(body.keyFeatures) ? body.keyFeatures.filter(Boolean) : []),
        warranty: body.warranty?.trim() || null,
        returnPolicy: body.returnPolicy?.trim() || null,
        metaTitle: body.metaTitle?.trim() || null,
        focusKeyword: body.focusKeyword?.trim() || null,
        metaDescription: body.metaDescription?.trim() || null,
        videoUrl: body.videoUrl?.trim() || null,
      },
      include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true } } },
    });

    /* Phase 5.4 — کش صفحه محصول/دسته/خانه باطل شود */
    revalidateProduct(product.id, product.categoryId);

    return NextResponse.json({ product: serializeProduct(product) });
  } catch (e) {
    logRouteError("/api/admin/products", e);
    return NextResponse.json({ error: "خطا در ایجاد محصول" }, { status: 500 });
  }
}

/** PATCH /api/admin/products — update (full or partial) */
export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    if (!body.id) return NextResponse.json({ error: "شناسه محصول الزامی است" }, { status: 400 });

    const existing = await db.product.findUnique({ where: { id: body.id } });
    if (!existing) return NextResponse.json({ error: "محصول یافت نشد" }, { status: 404 });

    const data: any = {};
    if (body.title != null) data.title = String(body.title).trim();
    if (body.titleEn != null) data.titleEn = String(body.titleEn).trim() || null;
    if (body.brand != null) data.brand = String(body.brand).trim();
    if (body.description != null) data.description = sanitizeHtml(String(body.description));
    if (body.price != null) data.price = Math.round(Number(body.price));
    if (body.discount != null) data.discount = Math.max(0, Math.min(90, Number(body.discount)));
    if (body.stock != null) data.stock = Math.max(0, Math.round(Number(body.stock)));
    if (body.categoryId) data.categoryId = body.categoryId;
    if (body.isAmazing != null) data.isAmazing = !!body.isAmazing;
    if (body.freeShipping != null) data.freeShipping = !!body.freeShipping;
    if (body.sellerId !== undefined) data.sellerId = body.sellerId || null;
    if (body.preparationDays != null) data.preparationDays = Math.max(0, Math.min(30, Number(body.preparationDays) || 0));
    if (Array.isArray(body.images)) data.images = JSON.stringify(body.images.filter(Boolean));
    if (Array.isArray(body.colors)) data.colors = JSON.stringify(body.colors);
    if (Array.isArray(body.specs)) data.specs = JSON.stringify(body.specs);
    /* محتوای غنی و سئو */
    if (Array.isArray(body.keyFeatures)) data.keyFeatures = JSON.stringify(body.keyFeatures.filter(Boolean));
    if (body.warranty !== undefined) data.warranty = String(body.warranty).trim() || null;
    if (body.returnPolicy !== undefined) data.returnPolicy = String(body.returnPolicy).trim() || null;
    if (body.metaTitle !== undefined) data.metaTitle = String(body.metaTitle).trim() || null;
    if (body.focusKeyword !== undefined) data.focusKeyword = String(body.focusKeyword).trim() || null;
    if (body.metaDescription !== undefined) data.metaDescription = String(body.metaDescription).trim() || null;
    if (body.videoUrl !== undefined) data.videoUrl = String(body.videoUrl).trim() || null;
    /* آمار (ویرایش دستی مدیر) */
    if (body.rating !== undefined) data.rating = Math.max(0, Math.min(5, Number(body.rating) || 0));
    if (body.reviewCount !== undefined) data.reviewCount = Math.max(0, Math.round(Number(body.reviewCount) || 0));
    if (body.sold !== undefined) data.sold = Math.max(0, Math.round(Number(body.sold) || 0));
    if (body.viewed !== undefined) data.viewed = Math.max(0, Math.round(Number(body.viewed) || 0));

    const product = await db.product.update({
      where: { id: body.id },
      data,
      include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true } } },
    });

    /* Phase 5.4 — کش صفحات مرتبط باطل شود (دسته قبلی و جدید) */
    revalidateProduct(product.id, product.categoryId);
    if (existing.categoryId && existing.categoryId !== product.categoryId) {
      revalidateProduct(product.id, existing.categoryId);
    }

    return NextResponse.json({ product: serializeProduct(product) });
  } catch (e) {
    logRouteError("/api/admin/products", e);
    return NextResponse.json({ error: "خطا در ویرایش محصول" }, { status: 500 });
  }
}

/** DELETE /api/admin/products?id= */
export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه محصول الزامی است" }, { status: 400 });

    const comments = await db.comment.count({ where: { productId: id } });
    if (comments > 0) await db.comment.deleteMany({ where: { productId: id } });

    const existing = await db.product.findUnique({ where: { id }, select: { categoryId: true } });
    await db.product.delete({ where: { id } });

    /* Phase 5.4 — کش صفحه محصول حذف‌شده/دسته/خانه */
    revalidateProduct(id, existing?.categoryId || null);

    return NextResponse.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/products", e);
    return NextResponse.json({ error: "خطا در حذف محصول" }, { status: 500 });
  }
}
