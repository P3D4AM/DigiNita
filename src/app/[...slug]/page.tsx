import { safeJsonForScript } from "@/lib/sanitize";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import DigiStoreApp from "@/components/digistore/DigiStoreApp";
import { db } from "@/lib/db";
import { STATIC_VIEW_TITLES, PRIVATE_VIEWS, viewToUrl, urlToView, type View } from "@/lib/routes";
import { serverSiteUrl } from "@/lib/serverUrl";
import { installWizardEnabled } from "@/lib/runtimeFlags";

/* ================================================================
   مسیر عمومی (catch-all) — همه URLهای SPA اینجا رندر می‌شوند.
   متادیتا در سرور ساخته می‌شود تا:
   • خزنده‌ها بدون اجرای JS هم عنوان/توضیح درست ببینند
   • اشتراک‌گذاری در شبکه‌های اجتماعی پیش‌نمایش درست داشته باشد

   Phase 7.2 — ویزارد نصب /install در production به‌صورت پیش‌فرض
   404 است (INSTALL_ENABLED=true برای فعال‌سازی صریح لازم است).
   ================================================================ */

const BRAND = "دیجی‌استور";

function notFoundMeta(): Metadata {
  return { title: "صفحه پیدا نشد", robots: { index: false, follow: false } };
}

async function resolveSlug(segments: string[]): Promise<View | null> {
  const view = urlToView("/" + segments.map(encodeURIComponent).join("/"), "");
  /* Phase 7.2 — /install غیرفعال → مثل مسیر ناشناخته → 404 واقعی */
  if (view?.type === "install-wizard" && !installWizardEnabled()) return null;
  return view;
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const { slug } = await params;
  const view = await resolveSlug(slug);
  if (!view) return notFoundMeta();

  const SITE = await serverSiteUrl();
  const url = viewToUrl(view);
  const priv = PRIVATE_VIEWS.has(view.type);

  /* صفحات نتیجه جستجو نباید ایندکس شوند (محتوای تکراری/بی‌ثبات) */
  if (view.type === "search") {
    return {
      title: STATIC_VIEW_TITLES.search.title,
      description: STATIC_VIEW_TITLES.search.desc,
      robots: { index: false, follow: true },
    };
  }

  const base: Metadata = {
    metadataBase: new URL(SITE),
    alternates: { canonical: url },
    robots: priv
      ? { index: false, follow: false }
      : { index: true, follow: true, "max-image-preview": "large" },
  };

  try {
    /* ===== صفحه سفارشی صفحه‌ساز (/p/slug) ===== */
    if (view.type === "page") {
      /* قالب‌های سیستمی از طریق /p قابل دسترسی نیستند */
      if (view.slug.startsWith("sys-")) return notFoundMeta();
      const pg = await db.page.findUnique({ where: { slug: view.slug } });
      if (!pg || !pg.active || (view.slug !== "home" && pg.status !== "published")) {
        return notFoundMeta();
      }
      const title = pg.seoTitle?.trim() || pg.title;
      return {
        ...base,
        title: pg.seoTitle?.trim() ? { absolute: pg.seoTitle.trim() } : title,
        description:
          pg.seoDescription?.trim() ||
          `${pg.title} — صفحه رسمی فروشگاه اینترنتی دیجی‌استور`,
        openGraph: {
          type: "website",
          locale: "fa_IR",
          title: pg.seoTitle?.trim() || pg.title,
          description: pg.seoDescription?.trim() || `${pg.title} در دیجی‌استور`,
          url,
          siteName: BRAND,
        },
      };
    }

    /* ===== محصول ===== */
    if (view.type === "product") {
      const p = await db.product.findUnique({
        where: { id: view.productId },
        include: { category: true },
      });
      if (!p) return notFoundMeta();
      const finalPrice = Math.round(p.price * (1 - p.discount / 100));
      const images: string[] = JSON.parse(p.images || "[]");
      const desc =
        p.metaDescription?.trim() ||
        `خرید ${p.title} از ${p.brand} با قیمت ${finalPrice.toLocaleString("fa-IR")} تومان${
          p.stock > 0 ? " — موجود در انبار دیجی‌استور با ارسال سریع و ضمانت اصالت کالا" : " — فعلاً ناموجود"
        }`;
      const title = p.metaTitle?.trim() || `${p.title} | خرید با بهترین قیمت`;
      return {
        ...base,
        title,
        description: desc,
        keywords: [p.title, p.titleEn || "", p.brand, p.category.title, "خرید", "قیمت", BRAND].filter(Boolean),
        openGraph: {
          type: "website",
          title: p.metaTitle?.trim() || `${p.title} | ${BRAND}`,
          description: desc,
          url,
          images: images[0] ? [{ url: images[0], alt: p.title }] : undefined,
        },
        twitter: { card: "summary_large_image", title, description: desc },
      };
    }

    /* ===== مقاله مجله ===== */
    if (view.type === "post") {
      const post = await db.post.findUnique({
        where: { slug: view.slug },
        include: { category: true },
      });
      if (!post) return notFoundMeta();
      const desc = post.excerpt || post.subtitle || `خواندن «${post.title}» در مجله دیجی‌استور`;
      return {
        ...base,
        title: post.title,
        description: desc,
        keywords: [...(JSON.parse(post.tags || "[]") as string[]), post.category.title, "مجله دیجی‌استور"],
        openGraph: {
          type: "article",
          title: post.title,
          description: desc,
          url,
          publishedTime: post.publishedAt?.toISOString?.() ?? undefined,
          images: post.coverImage ? [{ url: post.coverImage, alt: post.title }] : undefined,
        },
        twitter: { card: "summary_large_image", title: post.title, description: desc },
      };
    }

    /* ===== فروشنده ===== */
    if (view.type === "seller") {
      const s = await db.seller.findUnique({ where: { slug: view.slug } });
      if (!s) return notFoundMeta();
      const desc = s.description || `محصولات ${s.name} در دیجی‌استور`;
      return {
        ...base,
        title: `${s.name} | فروشگاه در دیجی‌استور`,
        description: desc,
        openGraph: { type: "website", title: `${s.name} | ${BRAND}`, description: desc, url },
      };
    }

    /* ===== دسته‌بندی ===== */
    if (view.type === "category") {
      const NAMES: Record<string, string> = {
        amazing: "پیشنهاد شگفت‌انگیز", bestseller: "پرفروش‌ترین‌ها",
        mostviewed: "محبوب‌ترین‌ها", newest: "جدیدترین‌ها",
      };
      let name = NAMES[view.categoryId];
      if (!name) {
        const c = await db.category.findUnique({ where: { id: view.categoryId } });
        name = c?.title || "دسته‌بندی محصولات";
      }
      const desc = `فهرست کالاهای ${name} در ${BRAND} — مقایسه قیمت، مشخصات و خرید آنلاین با ارسال سریع.`;
      return {
        ...base,
        title: `خرید ${name} با بهترین قیمت`,
        description: desc,
        openGraph: { type: "website", title: `خرید ${name} | ${BRAND}`, description: desc, url },
      };
    }
  } catch {
    /* در خطای دیتابیس، متای استاتیک برمی‌گردد */
  }

  /* ===== نما‌های استاتیک ===== */
  const t = STATIC_VIEW_TITLES[view.type];
  if (t) {
    return {
      ...base,
      title: t.title.replace(` | ${BRAND}`, ""),
      description: t.desc,
      openGraph: { title: t.title, description: t.desc, url, images: [{ url: "/og-image.jpg", width: 1200, height: 630, alt: BRAND }] },
    };
  }
  return notFoundMeta();
}

export default async function CatchAllPage({ params }: { params: Promise<{ slug: string[] }> }) {
  const { slug } = await params;
  const view = await resolveSlug(slug);

  /* مسیر ناشناخته → 404 واقعی (به‌جای soft-404 که برای سئو مضر است) */
  if (!view) notFound();

  const SITE = await serverSiteUrl();

  /* JSON-LD سمت سرور برای خزنده‌ها — محصول و مقاله (داده واقعی از PostgreSQL) */
  let serverJsonLd: object | null = null;
  try {
    if (view?.type === "product") {
      const p = await db.product.findUnique({ where: { id: view.productId }, include: { category: true } });
      if (p) {
        const images: string[] = JSON.parse(p.images || "[]");
        const finalPrice = Math.round(p.price * (1 - p.discount / 100));
        const crumbTail = p.category
          ? [
              { "@type": "ListItem", position: 2, name: p.category.title, item: `${SITE}/category/${p.category.id}` },
              { "@type": "ListItem", position: 3, name: p.title, item: SITE + viewToUrl(view) },
            ]
          : [{ "@type": "ListItem", position: 2, name: p.title, item: SITE + viewToUrl(view) }];
        serverJsonLd = {
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Product",
              name: p.title,
              image: images,
              sku: p.id,
              description: p.description?.slice(0, 300),
              brand: { "@type": "Brand", name: p.brand },
              category: p.category?.title,
              offers: {
                "@type": "Offer",
                url: SITE + viewToUrl(view),
                priceCurrency: "IRR",
                price: String(finalPrice * 10),
                availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
              },
              ...(p.rating > 0
                ? { aggregateRating: { "@type": "AggregateRating", ratingValue: p.rating, reviewCount: Math.max(1, p.reviewCount), bestRating: 5 } }
                : {}),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [{ "@type": "ListItem", position: 1, name: "خانه", item: SITE + "/" }, ...crumbTail],
            },
          ],
        };
      }
    } else if (view?.type === "post") {
      const post = await db.post.findUnique({ where: { slug: view.slug } });
      if (post) {
        serverJsonLd = {
          "@context": "https://schema.org",
          "@type": "BlogPosting",
          headline: post.title,
          description: post.excerpt || post.subtitle,
          image: post.coverImage ? [post.coverImage] : undefined,
          datePublished: post.publishedAt?.toISOString?.(),
          dateModified: post.updatedAt?.toISOString?.() ?? post.publishedAt?.toISOString?.(),
          author: { "@type": "Person", name: post.authorName || BRAND },
          publisher: { "@type": "Organization", name: BRAND },
          mainEntityOfPage: SITE + viewToUrl(view),
          inLanguage: "fa-IR",
        };
      }
    }
  } catch {
    /* ignore */
  }

  return (
    <>
      {serverJsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: safeJsonForScript(serverJsonLd) }}
        />
      )}
      <DigiStoreApp />
    </>
  );
}
