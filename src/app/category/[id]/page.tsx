import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { serverSiteUrl } from "@/lib/serverUrl";
import { getCategoryPageData } from "@/lib/ssr/loaders";
import { StorefrontShell } from "@/components/digistore/shell/StorefrontShell";
import { ServerBreadcrumbs, JsonLd, breadcrumbJsonLd } from "@/components/digistore/shell/ServerBreadcrumbs";
import { CategoryBrowser } from "@/components/digistore/islands/CategoryBrowser";
import { SystemTemplate } from "@/components/digistore/shell/SystemTemplate";
import { formatPrice } from "@/lib/persian";

/* ================================================================
   صفحه دسته‌بندی — Server Component (Phase 5.1/5.2/5.3/5.4)
   گرید اولیه (صفحه ۱ / ترتیب پیش‌فرض) سمت سرور از Prisma رندر
   می‌شود؛ فیلترها/مرتب‌سازی/صفحه‌بندی تعاملی جزیره کلاینت‌اند.
   دسته‌های مجازی: /category/amazing و … هم پشتیبانی می‌شود.
   ================================================================ */

const BRAND = "دیجی‌استور";

export const dynamic = "force-dynamic";

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ page?: string; sort?: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const data = await getCategoryPageData(id, "newest", 1);
  if (!data) return { title: "صفحه پیدا نشد", robots: { index: false, follow: false } };

  const SITE = await serverSiteUrl();
  const url = `/category/${encodeURIComponent(id)}`;
  const name = data.category?.title || data.virtualTitle || "دسته‌بندی محصولات";
  const desc = `فهرست کالاهای ${name} در ${BRAND} — مقایسه قیمت، مشخصات و خرید آنلاین ${formatPrice(data.total)} کالا با ارسال سریع.`;

  return {
    metadataBase: new URL(SITE),
    title: `خرید ${name} با بهترین قیمت`,
    description: desc,
    alternates: { canonical: url },
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: { type: "website", locale: "fa_IR", siteName: BRAND, title: `خرید ${name} | ${BRAND}`, description: desc, url },
  };
}

export default async function CategoryPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page || 1) || 1);
  const sort = sp.sort || (id === "bestseller" ? "bestselling" : id === "mostviewed" ? "viewed" : "newest");

  const data = await getCategoryPageData(id, sort, page);
  if (!data) notFound();

  const SITE = await serverSiteUrl();
  const name = data.category?.title || data.virtualTitle || "دسته‌بندی محصولات";
  const crumbs = [{ label: "خانه", href: "/" }, { label: name }];

  /* هسته لیستینگ — هم در چیدمان پیش‌فرض و هم در قالب صفحه‌ساز */
  const heading = data.virtualTitle ? data.virtualTitle : `خرید ${name}`;
  const listingNode = (
    <CategoryBrowser
      categoryId={id}
      title={heading}
      subtitle={
        data.total > 0
          ? `${formatPrice(data.total)} کالا در «${name}» — قیمت‌ها به‌روز، ارسال سریع و ۷ روز ضمانت بازگشت کالا.`
          : "به‌زودی کالاهای این دسته اضافه می‌شود."
      }
      initial={{
        products: data.products,
        total: data.total,
        pages: data.pages,
        page: data.page,
        sort: data.sort,
      }}
    />
  );

  return (
    <StorefrontShell>
      <JsonLd
        data={[
          {
            "@type": "CollectionPage",
            name: `خرید ${name}`,
            description: `فهرست کالاهای ${name} در ${BRAND}`,
            url: `${SITE}/category/${encodeURIComponent(id)}`,
          },
          breadcrumbJsonLd(SITE, crumbs),
          {
            "@type": "ItemList",
            numberOfItems: data.total,
            itemListElement: data.products.slice(0, 24).map((p: any, i: number) => ({
              "@type": "ListItem",
              position: i + 1,
              name: p.title,
              url: `${SITE}/product/${encodeURIComponent(p.id)}`,
            })),
          },
        ]}
      />
      <ServerBreadcrumbs crumbs={crumbs} />

      <SystemTemplate
        slug="sys-category"
        dynamic={{ category: { listing: listingNode } }}
        fallback={listingNode}
      />
    </StorefrontShell>
  );
}
