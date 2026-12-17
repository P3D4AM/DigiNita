import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireApiKey, apiKeyRateLimit } from "@/lib/auth/apiKey";
import { serializeProduct } from "@/lib/ssr/serialize";
import { revalidateProduct } from "@/lib/ssr/revalidate";
import { withApi, logRouteError } from "@/lib/logger";
import { sanitizeHtml } from "@/lib/sanitize";

/* ================================================================
   /api/v1/products — API عمومی نرم‌افزارهای خارجی (Phase 6.2)
   احراز هویت اجباری با X-API-Key + اعمال واقعی scope:
     GET  → scope "read"
     POST → scope "write"
   + محدودیت ۱۰۰ درخواست در دقیقه برای هر کلید.
   ================================================================ */

export const GET = withApi("/api/v1/products", async (req: NextRequest) => {
  /* read scope الزامی */
  const auth = await requireApiKey(req, "read");
  if (!auth.ok) return auth.response!;
  const limited = await apiKeyRateLimit(req, auth.key!.id);
  if (limited) return limited;

  try {
    const sp = req.nextUrl.searchParams;
    const page = Math.max(1, Number(sp.get("page") || 1));
    const perPage = Math.min(48, Math.max(1, Number(sp.get("perPage") || 24)));
    const search = (sp.get("q") || "").trim();
    const category = sp.get("category") || "";
    const sort = sp.get("sort") || "newest";

    const where: any = {};
    if (search) {
      where.OR = [
        { title: { contains: search } },
        { titleEn: { contains: search } },
        { brand: { contains: search } },
      ];
    }
    if (category) where.categoryId = category;

    const orderBy: any =
      sort === "cheapest" ? { price: "asc" }
      : sort === "expensive" ? { price: "desc" }
      : sort === "bestselling" ? { sold: "desc" }
      : sort === "popular" ? { rating: "desc" }
      : { createdAt: "desc" };

    const [total, products] = await Promise.all([
      db.product.count({ where }),
      db.product.findMany({
        where,
        orderBy,
        include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
        skip: (page - 1) * perPage,
        take: perPage,
      }),
    ]);

    return NextResponse.json({
      products: products.map((p: any) => serializeProduct(p, p.category)),
      total,
      page,
      perPage,
      pages: Math.ceil(total / perPage),
    });
  } catch (e) {
    logRouteError("/api/v1/products", e);
    return NextResponse.json({ error: "خطا در دریافت محصولات" }, { status: 500 });
  }
});

export const POST = withApi("/api/v1/products", async (req: NextRequest) => {
  /* write scope الزامی — کلید فقط‌خواندنی 403 می‌گیرد */
  const auth = await requireApiKey(req, "write");
  if (!auth.ok) return auth.response!;
  const limited = await apiKeyRateLimit(req, auth.key!.id);
  if (limited) return limited;

  try {
    const body = await req.json();
    if (!body.title?.trim() || !body.brand?.trim() || !body.categoryId) {
      return NextResponse.json(
        { error: "عنوان، برند و دسته‌بندی الزامی است" },
        { status: 400 }
      );
    }
    const images = Array.isArray(body.images) ? body.images.filter(Boolean) : [];
    if (!images.length) {
      return NextResponse.json({ error: "حداقل یک تصویر الزامی است" }, { status: 400 });
    }

    const category = await db.category.findUnique({ where: { id: body.categoryId } });
    if (!category) return NextResponse.json({ error: "دسته‌بندی یافت نشد" }, { status: 400 });

    const product = await db.product.create({
      data: {
        title: String(body.title).trim(),
        titleEn: body.titleEn?.trim() || null,
        brand: String(body.brand).trim(),
        description: sanitizeHtml(body.description) || "توضیحاتی برای این محصول ثبت نشده است.",
        price: Math.round(Number(body.price) || 0),
        discount: Math.max(0, Math.min(90, Number(body.discount) || 0)),
        stock: Math.max(0, Math.round(Number(body.stock) || 0)),
        images: JSON.stringify(images),
        colors: JSON.stringify(Array.isArray(body.colors) ? body.colors : []),
        specs: JSON.stringify(Array.isArray(body.specs) ? body.specs : []),
        isAmazing: !!body.isAmazing,
        freeShipping: !!body.freeShipping,
        sellerId: body.sellerId || null,
        categoryId: body.categoryId,
      },
      include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
    });

    /* کش SSR باطل شود */
    revalidateProduct(product.id, product.categoryId);

    return NextResponse.json({ product: serializeProduct(product, product.category) }, { status: 201 });
  } catch (e) {
    logRouteError("/api/v1/products", e);
    return NextResponse.json({ error: "خطا در ایجاد محصول" }, { status: 500 });
  }
});
