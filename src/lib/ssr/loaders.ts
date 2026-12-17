import { unstable_cache } from "next/cache";
import { db } from "@/lib/db";
import {
  serializeComment,
  serializePoll,
  serializePost,
  serializeProduct,
  serializeQuestion,
  serializeSellerPage,
} from "./serialize";

/* ================================================================
   بارگذارهای داده سمت سرور برای صفحات سئو (Phase 5.3 + 5.4)
   • مستقیم از Prisma — بدون رفت‌وبرگشت به /api
   • کش داده با unstable_cache + برچسب (tag)
   • TTL پیش‌فرض ۵ دقیقه + ابطال لحظه‌ای با revalidateTag
     مثال: revalidateTag("product:123")
   ================================================================ */

const TTL = {
  product: 300,      // ۵ دقیقه — Phase 5.4
  listing: 300,      // لیست‌های دسته/فروشنده/بلاگ
  home: 300,         // داده‌های صفحه اصلی
  menu: 3600,        // منو/دسته‌بندی‌ها — کم‌تغییر
} as const;

/** دسته‌های مجازی (بدون مدل Category) */
export const VIRTUAL_CATEGORIES: Record<string, string> = {
  amazing: "پیشنهاد شگفت‌انگیز",
  bestseller: "پرفروش‌ترین‌ها",
  mostviewed: "محبوب‌ترین‌ها",
  newest: "جدیدترین‌ها",
};

/* ---------- منوی دسته‌بندی‌ها (Header) ---------- */
export const getMenuCategories = unstable_cache(
  async () => {
    const cats = await db.category.findMany({
      include: { _count: { select: { products: true } } },
      orderBy: [{ parentId: "asc" }, { title: "asc" }],
    });
    const childSums = new Map<string, number>();
    for (const c of cats) {
      if (c.parentId) childSums.set(c.parentId, (childSums.get(c.parentId) || 0) + c._count.products);
    }
    return cats.map((c: any) => ({
      id: c.id,
      title: c.title,
      slug: c.slug,
      icon: c.icon,
      image: c.image,
      parentId: c.parentId,
      productCount: c._count.products + (childSums.get(c.id) || 0),
    }));
  },
  ["ssr-menu-categories"],
  { revalidate: TTL.menu, tags: ["menu", "categories"] }
);

/* ---------- منوهای داینامیک سایت (Header/Footer) ---------- */
export const getSiteMenus = unstable_cache(
  async () => {
    const menus = await db.menu.findMany({
      where: { active: true },
      orderBy: [{ location: "asc" }, { sortOrder: "asc" }],
    });
    const grouped: Record<string, unknown[]> = {
      header: [],
      "footer-corp": [],
      "footer-help": [],
      "footer-guide": [],
      mobile: [],
    };
    for (const m of menus) {
      const g = grouped as Record<string, any[]>;
      if (!g[m.location]) g[m.location] = [];
      g[m.location].push(m);
    }
    return grouped;
  },
  ["ssr-site-menus"],
  { revalidate: TTL.menu, tags: ["menu"] }
);

/* ---------- شناسه فروشندگان غیرفعال (کالایشان در ویترین نیست) ---------- */
async function inactiveSellerIds(): Promise<string[]> {
  const sellers = await db.seller.findMany({ where: { active: false }, select: { id: true } });
  return sellers.map((s) => s.id);
}

/* ---------- داده صفحه اصلی ---------- */
export const getHomeData = unstable_cache(
  async () => {
    const inactive = await inactiveSellerIds();
    const baseWhere: any = {};
    if (inactive.length) baseWhere.sellerId = { notIn: inactive };

    const select = {
      where: baseWhere,
      include: { seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
    } as const;

    const [amazing, bestSellers, mostViewed, newest, all, page] = await Promise.all([
      db.product.findMany({ ...select, where: { ...baseWhere, isAmazing: true }, take: 12, orderBy: { createdAt: "desc" } }),
      db.product.findMany({ ...select, orderBy: { sold: "desc" }, take: 12 }),
      db.product.findMany({ ...select, orderBy: { viewed: "desc" }, take: 12 }),
      db.product.findMany({ ...select, orderBy: { createdAt: "desc" }, take: 12 }),
      db.product.findMany({ ...select, orderBy: { createdAt: "desc" }, take: 48 }),
      db.page.findUnique({ where: { slug: "home" } }),
    ]);

    let blocks: unknown[] | unknown | null = null;
    if (page?.active) {
      try {
        const parsed = JSON.parse(page.blocks);
        if (Array.isArray(parsed) && parsed.length) blocks = parsed;
        /* سند v2 صفحه‌ساز (سکشن/ستون/ویجت) */
        else if (parsed && (parsed as any).version === 2 && Array.isArray((parsed as any).sections)) blocks = parsed;
      } catch {
        blocks = null;
      }
    }

    return {
      amazing: amazing.map((p: any) => serializeProduct(p)),
      bestSellers: bestSellers.map((p: any) => serializeProduct(p)),
      mostViewed: mostViewed.map((p: any) => serializeProduct(p)),
      newest: newest.map((p: any) => serializeProduct(p)),
      all: all.map((p: any) => serializeProduct(p)),
      blocks,
    };
  },
  ["ssr-home"],
  { revalidate: TTL.home, tags: ["home", "products"] }
);

/* ---------- داده کامل صفحه محصول ---------- */
export async function getProductPageData(id: string) {
  return unstable_cache(
    async (pid: string) => {
      const p = await db.product.findUnique({
        where: { id: pid },
        include: {
          category: true,
          seller: { select: { id: true, name: true, isMarketplace: true, active: true } },
        },
      });
      if (!p) return null;

      const [comments, similar, questions, polls] = await Promise.all([
        db.comment.findMany({
          where: { productId: pid },
          include: { user: { select: { name: true } } },
          orderBy: { createdAt: "desc" },
        }),
        db.product.findMany({
          where: { categoryId: p.categoryId, id: { not: pid } },
          take: 10,
          orderBy: { rating: "desc" },
          include: { seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
        }),
        db.question.findMany({
          where: { productId: pid },
          include: { user: { select: { name: true } } },
          orderBy: [{ answer: { sort: "desc" } }, { createdAt: "desc" }],
        }),
        db.poll.findMany({ where: { productId: pid, active: true }, orderBy: { createdAt: "desc" } }),
      ]);

      return {
        product: {
          ...serializeProduct(p, p.category),
          category: p.category
            ? { id: p.category.id, title: p.category.title, slug: p.category.slug, parentId: p.category.parentId }
            : null,
        },
        comments: comments.map(serializeComment),
        similar: similar.map((s: any) => serializeProduct(s)),
        questions: questions.map(serializeQuestion),
        polls: polls.map(serializePoll),
      };
    },
    [`ssr-product-${id}`],
    { revalidate: TTL.product, tags: [`product:${id}`, "products"] }
  )(id);
}

/* ---------- داده صفحه دسته‌بندی (واقعی یا مجازی) ---------- */
export async function getCategoryPageData(categoryId: string, sort: string, page: number) {
  return unstable_cache(
    async (cid: string, srt: string, pg: number) => {
      const perPage = 24;
      const isVirtual = cid in VIRTUAL_CATEGORIES;

      const where: any = {};
      let category: { id: string; title: string; slug: string; parentId?: string | null } | null = null;

      if (!isVirtual) {
        /* پذیرش هم id و هم slug در URL (مثل دیجی‌کالا) — id برای سازگاری لینک‌های قبلی */
        const c = (await db.category.findUnique({ where: { id: cid } }))
          || (await db.category.findFirst({ where: { slug: cid } }));
        if (!c) return null;
        category = { id: c.id, title: c.title, slug: c.slug, parentId: c.parentId };
        const children = await db.category.findMany({ where: { parentId: c.id }, select: { id: true } });
        where.categoryId = { in: [c.id, ...children.map((ch) => ch.id)] };
      }

      if (cid === "amazing") where.isAmazing = true;

      const inactive = await inactiveSellerIds();
      if (inactive.length) where.sellerId = { notIn: inactive };

      const effectiveSort =
        cid === "bestseller" ? "bestselling"
        : cid === "mostviewed" ? "viewed"
        : cid === "newest" ? "newest"
        : srt;

      const orderBy: any =
        effectiveSort === "cheapest" ? { price: "asc" }
        : effectiveSort === "expensive" ? { price: "desc" }
        : effectiveSort === "bestselling" ? { sold: "desc" }
        : effectiveSort === "popular" ? { rating: "desc" }
        : effectiveSort === "viewed" ? { viewed: "desc" }
        : { createdAt: "desc" };

      const [total, products, brandRows] = await Promise.all([
        db.product.count({ where }),
        db.product.findMany({
          where,
          orderBy,
          include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
          skip: (pg - 1) * perPage,
          take: perPage,
        }),
        db.product.findMany({ where, select: { brand: true }, distinct: ["brand"] }),
      ]);

      return {
        category,
        virtualTitle: isVirtual ? VIRTUAL_CATEGORIES[cid] : null,
        products: products.map((p: any) => serializeProduct(p, p.category)),
        total,
        pages: Math.max(1, Math.ceil(total / perPage)),
        page: pg,
        brands: brandRows.map((b) => b.brand),
        sort: effectiveSort,
      };
    },
    [`ssr-category-${categoryId}`],
    { revalidate: TTL.listing, tags: [`category:${categoryId}`, "products"] }
  )(categoryId, sort, page);
}

/* ---------- داده صفحه فروشنده ---------- */
export async function getSellerPageData(slug: string) {
  return unstable_cache(
    async (sl: string) => {
      const seller = await db.seller.findUnique({ where: { slug: sl } });
      if (!seller || !seller.active) return null;

      const [productCount, soldAgg, products] = await Promise.all([
        db.product.count({ where: { sellerId: seller.id } }),
        db.product.aggregate({ where: { sellerId: seller.id }, _sum: { sold: true } }),
        db.product.findMany({
          where: { sellerId: seller.id },
          orderBy: { createdAt: "desc" },
          take: 48,
          include: { seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
        }),
      ]);

      return {
        seller: serializeSellerPage(seller, productCount, soldAgg._sum.sold || 0),
        products: products.map((p: any) => serializeProduct(p)),
      };
    },
    [`ssr-seller-${slug}`],
    { revalidate: TTL.listing, tags: [`seller:${slug}`, "products"] }
  )(slug);
}

/* ---------- داده ایندکس مجله ---------- */
export async function getBlogIndexData(page: number, categorySlug: string, kind: string, sort: string) {
  return unstable_cache(
    async (pg: number, cat: string, knd: string, srt: string) => {
      const perPage = 12;
      const where: any = { status: "published" };
      if (cat) where.category = { slug: cat };
      if (knd) where.kind = knd;

      const orderBy: any = srt === "popular" ? { views: "desc" as const } : { publishedAt: "desc" as const };

      const [total, posts, categories] = await Promise.all([
        db.post.count({ where }),
        db.post.findMany({
          where,
          orderBy: [{ pinned: "desc" as const }, orderBy],
          skip: (pg - 1) * perPage,
          take: perPage,
          include: { category: true, _count: { select: { comments: { where: { approved: true } } } } },
        }),
        db.blogCategory.findMany({
          where: { active: true },
          orderBy: { sortOrder: "asc" },
          include: { _count: { select: { posts: { where: { status: "published" } } } } },
        }),
      ]);

      return {
        posts: posts.map((p: any) => serializePost(p)),
        total,
        page: pg,
        pages: Math.max(1, Math.ceil(total / perPage)),
        categories: categories.map((c: any) => ({
          id: c.id, title: c.title, slug: c.slug, icon: c.icon, color: c.color, kind: c.kind,
          postCount: c._count.posts,
        })),
      };
    },
    ["ssr-blog-index"],
    { revalidate: TTL.listing, tags: ["posts"] }
  )(page, categorySlug, kind, sort);
}

/* ---------- داده کامل یک نوشته ---------- */
export async function getPostPageData(slug: string) {
  return unstable_cache(
    async (sl: string) => {
      const post = await db.post.findUnique({
        where: { slug: sl },
        include: {
          category: true,
          comments: {
            where: { approved: true },
            orderBy: { createdAt: "desc" },
            include: { user: { select: { id: true, name: true } } },
          },
        },
      });
      if (!post || post.status !== "published") return null;

      const related = await db.post.findMany({
        where: { status: "published", id: { not: post.id }, categoryId: post.categoryId },
        orderBy: { views: "desc" },
        take: 3,
        select: { id: true, title: true, slug: true, coverImage: true, kind: true, reviewScore: true, readingMinutes: true, views: true, publishedAt: true },
      });

      return {
        post: {
          ...serializePost(post, true),
          comments: post.comments.map((c: any) => ({
            id: c.id,
            body: c.body,
            likes: c.likes,
            createdAt: c.createdAt instanceof Date ? c.createdAt.toISOString() : c.createdAt,
            user: { id: c.user?.id, name: c.user?.name || "کاربر دیجی‌استور" },
          })),
        },
        related,
      };
    },
    [`ssr-post-${slug}`],
    { revalidate: TTL.product, tags: [`post:${slug}`, "posts"] }
  )(slug);
}

/* ================================================================
   قالب صفحات سیستمی (صفحه‌ساز v2 — sys-*)
   اگر رکورد Page با slug سیستم وجود داشت و فعال+منتشر بود،
   سند v2 آن برگردانده می‌شود تا صفحه با PageRenderer رندر شود؛
   وگرنه null → صفحه از چیدمان پیش‌فرض کد استفاده می‌کند.
   ================================================================ */
import { SYSTEM_PAGE_MAP } from "@/components/digistore/builder/systemPages";
import { toV2Doc } from "@/components/digistore/builder/migrate";
import type { PageDoc } from "@/components/digistore/builder/types";

export async function getSystemPageDoc(slug: string): Promise<{ doc: PageDoc } | null> {
  const def = SYSTEM_PAGE_MAP[slug];
  if (!def) return null;
  const page = await db.page.findUnique({ where: { slug } });
  if (!page || !page.active || page.status !== "published") return null;
  try {
    const parsed = JSON.parse(page.blocks);
    /* سند v2؟ مستقیم؛ آرایه v1؟ فقط خانه مهاجرت خودکار دارد */
    const doc = parsed?.version === 2 ? (parsed as PageDoc) : toV2Doc(parsed);
    if (!doc || !doc.sections?.length) return null;
    return { doc };
  } catch {
    return null;
  }
}

/** بافت داده مشترک PageRenderer برای صفحات سیستمی (کارت‌ها/اسلایدرها) */
export async function getBuilderCtxData() {
  const data = await getHomeData();
  const [posts, sellers, categories] = await Promise.all([
    db.post.findMany({
      where: { status: "published" },
      orderBy: { publishedAt: "desc" },
      take: 8,
      include: { category: { select: { id: true, title: true, slug: true, icon: true, color: true, kind: true } } },
    }),
    db.seller.findMany({ where: { active: true }, select: { id: true, name: true, slug: true, logo: true, rating: true } }),
    getMenuCategories(),
  ]);
  return {
    ...data,
    categories: categories as any[],
    posts: posts.map((p: any) => ({
      ...serializePost(p),
      categoryTitle: p.category?.title || null,
      readingTime: p.readingMinutes,
    })),
    sellers: sellers as any[],
  };
}
