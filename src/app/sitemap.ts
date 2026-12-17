import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { serverSiteUrl } from "@/lib/serverUrl";

/* ================================================================
   sitemap.xml داینامیک — از دیتابیس PostgreSQL:
   صفحه اصلی + دسته‌ها + محصولات + مقالات + فروشندگان + صفحات ثابت
   ================================================================ */

export const revalidate = 3600; // هر ساعت بازتولید شود

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const SITE = await serverSiteUrl();
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${SITE}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/blog`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/sellers`, lastModified: now, changeFrequency: "weekly", priority: 0.6 },
    { url: `${SITE}/category/amazing`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE}/category/bestseller`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/category/newest`, lastModified: now, changeFrequency: "daily", priority: 0.8 },
    { url: `${SITE}/category/mostviewed`, lastModified: now, changeFrequency: "daily", priority: 0.7 },
    { url: `${SITE}/compare`, lastModified: now, changeFrequency: "weekly", priority: 0.4 },
    { url: `${SITE}/loyalty`, lastModified: now, changeFrequency: "weekly", priority: 0.5 },
    { url: `${SITE}/gamification`, lastModified: now, changeFrequency: "weekly", priority: 0.5 },
  ];

  try {
    const [categories, products, posts, sellers, customPages] = await Promise.all([
      db.category.findMany({ select: { id: true, title: true } }),
      db.product.findMany({ select: { id: true, createdAt: true }, take: 2000 }),
      db.post.findMany({ where: { status: "published" }, select: { slug: true, updatedAt: true, publishedAt: true } }),
      db.seller.findMany({ where: { active: true }, select: { slug: true } }),
      db.page.findMany({
        where: { active: true, status: "published", slug: { not: { startsWith: "sys-" } }, NOT: { slug: "home" } },
        select: { slug: true, updatedAt: true },
      }),
    ]);

    const categoryRoutes: MetadataRoute.Sitemap = categories.map((c) => ({
      url: `${SITE}/category/${encodeURIComponent(c.id)}`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 0.7,
    }));

    const productRoutes: MetadataRoute.Sitemap = products.map((p) => ({
      url: `${SITE}/product/${encodeURIComponent(p.id)}`,
      lastModified: p.createdAt ?? now,
      changeFrequency: "weekly",
      priority: 0.8,
    }));

    const postRoutes: MetadataRoute.Sitemap = posts.map((p) => ({
      url: `${SITE}/post/${encodeURIComponent(p.slug)}`,
      lastModified: p.updatedAt ?? p.publishedAt,
      changeFrequency: "weekly",
      priority: 0.7,
    }));

    const sellerRoutes: MetadataRoute.Sitemap = sellers.map((s) => ({
      url: `${SITE}/seller/${encodeURIComponent(s.slug)}`,
      lastModified: now,
      changeFrequency: "weekly",
      priority: 0.5,
    }));

    /* صفحات سفارشی صفحه‌ساز — /p/<slug> */
    const customPageRoutes: MetadataRoute.Sitemap = customPages.map((p) => ({
      url: `${SITE}/p/${encodeURIComponent(p.slug)}`,
      lastModified: p.updatedAt ?? now,
      changeFrequency: "weekly",
      priority: 0.6,
    }));

    return [...staticRoutes, ...categoryRoutes, ...productRoutes, ...postRoutes, ...sellerRoutes, ...customPageRoutes];
  } catch {
    return staticRoutes;
  }
}
