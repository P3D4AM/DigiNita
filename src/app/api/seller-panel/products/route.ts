import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSellerOwner, sellerUnauthorized, sellerInactive } from "@/lib/sellerAuth";
import { withApi, logRouteError } from "@/lib/logger";
import { sanitizeHtml, htmlToPlainText } from "@/lib/sanitize";

/* ================================================================
   پنل فروشندگان — مدیریت کالاهای خودِ فروشنده
   GET  ?search=&stock=&sort=&page= → لیست کالاهای همین فروشنده
   POST { action: "save", ... }     → ایجاد/ویرایش کالا (فقط برای خودش)
   DELETE ?id=                      → حذف کالای خودش
   ================================================================ */

function serialize(p: any) {
  return {
    id: p.id,
    title: p.title,
    titleEn: p.titleEn,
    brand: p.brand,
    description: p.description,
    price: p.price,
    discount: p.discount,
    rating: p.rating,
    reviewCount: p.reviewCount,
    stock: p.stock,
    sold: p.sold,
    viewed: p.viewed,
    images: JSON.parse(p.images || "[]"),
    colors: JSON.parse(p.colors || "[]"),
    specs: JSON.parse(p.specs || "[]"),
    isAmazing: p.isAmazing,
    freeShipping: p.freeShipping,
    videoUrl: p.videoUrl || null,
    categoryId: p.categoryId,
    sellerId: p.sellerId,
    sellerName: p.seller?.name || null,
    preparationDays: p.preparationDays || 0,
    createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
  };
}

export const GET = withApi("/api/seller-panel/products", async (req: NextRequest) => {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const stock = sp.get("stock") || "";
    const sort = sp.get("sort") || "newest";
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const perPage = 10;

    const where: any = { sellerId: seller.id };
    if (search) where.title = { contains: search };
    if (stock === "in") where.stock = { gt: 0 };
    if (stock === "out") where.stock = { lte: 0 };

    const orderBy: any =
      sort === "cheapest" ? { price: "asc" }
      : sort === "expensive" ? { price: "desc" }
      : sort === "bestselling" ? { sold: "desc" }
      : sort === "viewed" ? { viewed: "desc" }
      : { createdAt: "desc" };

    const [products, total] = await Promise.all([
      db.product.findMany({
        where,
        orderBy,
        skip: (page - 1) * perPage,
        take: perPage,
        include: { seller: true },
      }),
      db.product.count({ where }),
    ]);

    return NextResponse.json({
      products: products.map(serialize),
      total,
      pages: Math.max(1, Math.ceil(total / perPage)),
      page,
    });
  } catch (e) {
    logRouteError("/api/seller-panel/products", e);
    return NextResponse.json({ error: "خطا در دریافت کالاها" }, { status: 500 });
  }
});

export const POST = withApi("/api/seller-panel/products", async (req: NextRequest) => {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;
  if (!seller.active) return sellerInactive(seller.name);

  try {
    const body = await req.json();
    const { action, id, title, titleEn, brand, description, price, discount, stock, images, colors, specs, isAmazing, freeShipping, categoryId, preparationDays, videoUrl } = body;

    if (action !== "save") return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });

    if (!title?.trim()) return NextResponse.json({ error: "عنوان کالا الزامی است" }, { status: 400 });
    if (!brand?.trim()) return NextResponse.json({ error: "برند کالا الزامی است" }, { status: 400 });
    if (!Number(price) || Number(price) < 1000) return NextResponse.json({ error: "قیمت معتبر وارد کنید (حداقل ۱٬۰۰۰ تومان)" }, { status: 400 });
    const imgList = Array.isArray(images) ? images.filter((u: string) => u?.trim()) : [];
    if (imgList.length === 0) return NextResponse.json({ error: "حداقل یک تصویر انتخاب کنید" }, { status: 400 });
    if (!categoryId) return NextResponse.json({ error: "دسته‌بندی را انتخاب کنید" }, { status: 400 });

    /* XSS: HTML توضیحات فروشنده در سمت سرور با allowlist پاک‌سازی می‌شود.
       قالب‌بندی مجاز (p/b/i/ul/li/a/img/…) حفظ می‌شود؛ script و
       event-handlerها و javascript: حذف می‌شوند. */
    const safeDescription = sanitizeHtml(description);
    const descText = htmlToPlainText(safeDescription);

    const data = {
      title: title.trim().slice(0, 120),
      titleEn: titleEn?.trim() || null,
      brand: brand.trim().slice(0, 60),
      description: descText ? safeDescription : "توضیحات این کالا توسط فروشنده تکمیل نشده است.",
      price: Math.round(Number(price)),
      discount: Math.min(90, Math.max(0, Number(discount) || 0)),
      stock: Math.max(0, Number(stock) || 0),
      images: JSON.stringify(imgList.slice(0, 8)),
      colors: JSON.stringify(Array.isArray(colors) ? colors.slice(0, 8) : []),
      specs: JSON.stringify(Array.isArray(specs) ? specs.slice(0, 20) : []),
      isAmazing: !!isAmazing,
      freeShipping: !!freeShipping,
      categoryId,
      sellerId: seller.id,
      preparationDays: Math.min(14, Math.max(0, Number(preparationDays) || 0)),
      videoUrl: videoUrl?.trim() || null,
    };

    if (id) {
      // فقط کالای خودش قابل ویرایش است
      const existing = await db.product.findUnique({ where: { id } });
      if (!existing || existing.sellerId !== seller.id) {
        return NextResponse.json({ error: "کالا یافت نشد یا متعلق به شما نیست" }, { status: 403 });
      }
      await db.product.update({ where: { id }, data });
      return NextResponse.json({ ok: true, message: "کالا بروزرسانی شد" });
    }

    const created = await db.product.create({ data });
    return NextResponse.json({ ok: true, id: created.id, message: "کالا با موفقیت ثبت و منتشر شد" });
  } catch (e) {
    logRouteError("/api/seller-panel/products", e);
    return NextResponse.json({ error: "خطا در ذخیره کالا" }, { status: 500 });
  }
});

export const DELETE = withApi("/api/seller-panel/products", async (req: NextRequest) => {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;
  if (!seller.active) return sellerInactive(seller.name);

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });
    const existing = await db.product.findUnique({ where: { id } });
    if (!existing || existing.sellerId !== seller.id) {
      return NextResponse.json({ error: "کالا یافت نشد یا متعلق به شما نیست" }, { status: 403 });
    }
    await db.comment.deleteMany({ where: { productId: id } });
    await db.question.deleteMany({ where: { productId: id } });
    await db.poll.deleteMany({ where: { productId: id } });
    await db.product.delete({ where: { id } });
    return NextResponse.json({ ok: true, message: "کالا حذف شد" });
  } catch (e) {
    logRouteError("/api/seller-panel/products", e);
    return NextResponse.json({ error: "خطا در حذف کالا" }, { status: 500 });
  }
});
