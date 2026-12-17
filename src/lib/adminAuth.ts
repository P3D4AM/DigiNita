import { NextRequest } from "next/server";

/* ================================================================
   Admin guard — اکنون روی lib/authGuards (JWT Bearer) سوار است.
   توکن معتبر در هدر Authorization: Bearer <JWT> الزامی است؛
   هدر legacy «x-admin-id» فقط در Development پذیرفته می‌شود و
   در Production کاملاً نادیده گرفته می‌شود (Phase 0).
   ================================================================ */
export { requireAdmin } from "@/lib/authGuards";

export function unauthorized() {
  return Response.json(
    { error: "دسترسی غیرمجاز — نیازمند نقش مدیر", code: "FORBIDDEN" },
    { status: 403 }
  );
}

/** Serialize a product record for admin UI */
export function serializeProduct(p: any, category?: any) {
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
    categoryId: p.categoryId,
    category: category ?? p.category ?? null,
    sellerId: p.sellerId || null,
    sellerName: p.seller?.name || null,
    preparationDays: p.preparationDays || 0,
    /* محتوای غنی و سئو */
    keyFeatures: p.keyFeatures ? JSON.parse(p.keyFeatures) : [],
    warranty: p.warranty || null,
    returnPolicy: p.returnPolicy || null,
    metaTitle: p.metaTitle || null,
    metaDescription: p.metaDescription || null,
    focusKeyword: p.focusKeyword || null,
    videoUrl: p.videoUrl || null,
    createdAt: p.createdAt instanceof Date ? p.createdAt.toISOString() : p.createdAt,
  };
}

export const ORDER_STATUSES = ["awaiting_payment", "processing", "paid", "shipped", "delivered", "cancelled"] as const;
