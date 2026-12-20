import type { Product, Category, BlogCategory, Comment, Question, Poll, Post, Seller } from "@prisma/client";

/* ================================================================
   سریالایزرهای مشترک سمت سرور — همان شکل پاسخ API عمومی،
   تا کامپوننت‌های موجود (ProductCard و…) بدون تغییر کار کنند.
   (Phase 5.3 — صفحات سئو مستقیم از Prisma می‌خوانند، نه API)
   Phase 4: تایپ دقیق Prisma برای ورودی و خروجی — بدون any
   ================================================================ */

/** JSON.parse امن برای فیلدهای JSON ذخیره‌شده در DB (خارجی/نامعتبر → fallback) */
function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const EMPTY_ARRAY: readonly never[] = [];

/* ---------- اشکال داده‌ی فیلدهای JSON محصول/نظر ---------- */
export interface ProductSpec {
  key: string;
  value: string;
}
export interface ProductColor {
  name: string;
  hex: string;
}
export interface SerializedCommentUser {
  name: string;
}

export function serializeProduct(
  p: Product & { seller?: Pick<Seller, "name" | "isMarketplace" | "active"> | null },
  category?: Category | null,
) {
  return {
    id: p.id,
    title: p.title,
    titleEn: p.titleEn,
    brand: p.brand,
    description: p.description,
    price: p.price,
    discount: p.discount,
    finalPrice: p.discount ? Math.round((p.price * (100 - p.discount)) / 100 / 1000) * 1000 : p.price,
    rating: p.rating,
    reviewCount: p.reviewCount,
    stock: p.stock,
    sold: p.sold,
    viewed: p.viewed,
    images: parseJson<string[]>(p.images, [...EMPTY_ARRAY]),
    colors: parseJson<ProductColor[]>(p.colors, [...EMPTY_ARRAY]),
    specs: parseJson<ProductSpec[]>(p.specs, [...EMPTY_ARRAY]),
    isAmazing: p.isAmazing,
    freeShipping: p.freeShipping,
    categoryId: p.categoryId,
    category: category
      ? { id: category.id, title: category.title, slug: category.slug, parentId: category.parentId }
      : undefined,
    sellerId: p.sellerId || null,
    sellerName: p.seller?.name || null,
    sellerIsMarketplace: p.seller?.isMarketplace ?? false,
    sellerActive: p.sellerId ? (p.seller?.active ?? true) : true,
    preparationDays: p.preparationDays || 0,
    keyFeatures: parseJson<string[]>(p.keyFeatures, [...EMPTY_ARRAY]),
    warranty: p.warranty || null,
    returnPolicy: p.returnPolicy || null,
    metaTitle: p.metaTitle || null,
    metaDescription: p.metaDescription || null,
    videoUrl: p.videoUrl || null,
  };
}

export function serializeComment(c: Comment & { user?: { name: string | null } | null }) {
  return {
    id: c.id,
    rating: c.rating,
    title: c.title,
    body: c.body,
    positives: parseJson<string[]>(c.positives, [...EMPTY_ARRAY]),
    negatives: parseJson<string[]>(c.negatives, [...EMPTY_ARRAY]),
    recommends: c.recommends,
    likes: c.likes,
    createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
    images: parseJson<string[]>(c.images, [...EMPTY_ARRAY]),
    verifiedPurchase: c.verifiedPurchase === true,
    user: { name: c.user?.name || "کاربر دیجی‌استور" },
  };
}

export function serializeQuestion(q: Question & { user?: { name: string | null } | null }) {
  return {
    id: q.id,
    body: q.body,
    answer: q.answer,
    answeredAt: q.answeredAt ? (q.answeredAt instanceof Date ? q.answeredAt.toISOString() : q.answeredAt) : null,
    likes: q.likes,
    createdAt: q.createdAt instanceof Date ? q.createdAt.toISOString() : q.createdAt,
    user: { name: q.user?.name || "کاربر دیجی‌استور" },
  };
}

export function serializePoll(pl: Poll) {
  const options: { id: string; text: string }[] = parseJson(pl.options, [...EMPTY_ARRAY]);
  const votes: Record<string, number> = parseJson(pl.votes, {});
  const total = pl.totalVotes;
  return {
    id: pl.id,
    question: pl.question,
    options: options.map((o) => ({
      id: o.id,
      text: o.text,
      votes: votes[o.id] || 0,
      pct: total ? Math.round(((votes[o.id] || 0) / total) * 100) : 0,
    })),
    totalVotes: total,
  };
}

export interface SerializedPost {
  id: string; title: string; slug: string; subtitle: string; excerpt: string; coverImage: string;
  authorName: string; tags: string[]; kind: string; videoUrl?: string | null;
  reviewScore?: number | null; reviewVerdict?: string | null;
  views: number; readingMinutes: number; isFeatured: boolean; pinned: boolean;
  publishedAt: string; commentCount: number;
  focusKeyword?: string | null; seoTitle?: string | null; seoDescription?: string | null;
  category: { id: string; title: string; slug: string; icon: string | null; color: string | null; kind: string } | null;
  content?: string; pros?: string[] | null; cons?: string[] | null;
}

export function serializePost(
  p: Post & { _count?: { comments?: number }; comments?: unknown[]; category?: BlogCategory | null },
  withContent = false,
): SerializedPost {
  const base: SerializedPost = {
    id: p.id,
    title: p.title,
    slug: p.slug,
    subtitle: p.subtitle,
    excerpt: p.excerpt,
    coverImage: p.coverImage,
    authorName: p.authorName,
    tags: parseJson<string[]>(p.tags, [...EMPTY_ARRAY]),
    kind: p.kind,
    videoUrl: p.videoUrl,
    reviewScore: p.reviewScore,
    reviewVerdict: p.reviewVerdict,
    views: p.views,
    readingMinutes: p.readingMinutes,
    isFeatured: p.isFeatured,
    pinned: p.pinned,
    focusKeyword: p.focusKeyword,
    seoTitle: p.seoTitle,
    seoDescription: p.seoDescription,
    publishedAt: p.publishedAt instanceof Date ? p.publishedAt.toISOString() : p.publishedAt,
    commentCount: p._count?.comments ?? p.comments?.length ?? 0,
    category: p.category
      ? { id: p.category.id, title: p.category.title, slug: p.category.slug, icon: p.category.icon, color: p.category.color, kind: p.category.kind }
      : null,
  };
  if (withContent) {
    base.content = p.content;
    base.pros = p.pros ? parseJson<string[]>(p.pros, [...EMPTY_ARRAY]) : null;
    base.cons = p.cons ? parseJson<string[]>(p.cons, [...EMPTY_ARRAY]) : null;
  }
  return base;
}

export function serializeSellerPage(s: Seller, productCount: number, totalSold: number) {
  return {
    id: s.id,
    name: s.name,
    slug: s.slug,
    logo: s.logo,
    color: s.color,
    description: s.description,
    rating: s.rating,
    shipOnTime: s.shipOnTime,
    responseHours: s.responseHours,
    isMarketplace: s.isMarketplace,
    active: s.active,
    productCount,
    totalSold,
    createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : s.createdAt,
  };
}
