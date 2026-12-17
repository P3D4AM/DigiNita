import type { Metadata } from "next";
import { serverSiteUrl } from "@/lib/serverUrl";
import { getBlogIndexData } from "@/lib/ssr/loaders";
import { StorefrontShell } from "@/components/digistore/shell/StorefrontShell";
import { ServerBreadcrumbs, JsonLd, breadcrumbJsonLd } from "@/components/digistore/shell/ServerBreadcrumbs";
import { BlogBrowser } from "@/components/digistore/islands/BlogBrowser";
import { SystemTemplate } from "@/components/digistore/shell/SystemTemplate";

/* ================================================================
   ایندکس مجله — Server Component (Phase 5.1/5.2/5.3)
   کارت‌های مطالب صفحه اول از Prisma سروری رندر می‌شوند؛
   فیلتر دسته/جستجو/صفحه‌بندی جزیره کلاینت است.
   ================================================================ */

const BRAND = "دیجی‌استور";

export const dynamic = "force-dynamic";

type PageProps = {
  searchParams: Promise<{ page?: string; category?: string }>;
};

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page || 1) || 1);
  const data = await getBlogIndexData(page, sp.category || "", "", "latest");
  const SITE = await serverSiteUrl();
  const catTitle = sp.category ? data.categories.find((c: any) => c.slug === sp.category)?.title : null;

  const title = catTitle ? `${catTitle} | مجله ${BRAND}` : `مجله فناوری و بازی ${BRAND} | خبر و بررسی`;
  const desc = catTitle
    ? `مطالب ${catTitle} در مجله ${BRAND} — خبر، بررسی تخصصی و راهنمای خرید.`
    : "آخرین اخبار فناوری، بررسی تخصصی گجت‌ها، راهنمای خرید و دنیای بازی در مجله دیجی‌استور.";

  return {
    metadataBase: new URL(SITE),
    title,
    description: desc,
    alternates: {
      canonical: page > 1 ? `/blog?page=${page}` : "/blog",
    },
    robots: { index: true, follow: true },
    openGraph: { type: "website", locale: "fa_IR", siteName: BRAND, title, description: desc, url: "/blog" },
  };
}

export default async function BlogIndexPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page || 1) || 1);
  const data = await getBlogIndexData(page, sp.category || "", "", "latest");

  const SITE = await serverSiteUrl();
  const crumbs = [{ label: "خانه", href: "/" }, { label: "مجله دیجی‌استور" }];

  /* هسته لیستینگ مجله — هم در چیدمان پیش‌فرض و هم در قالب صفحه‌ساز */
  const listingNode = (
    <>
      <div className="mb-6">
        <h1 className="text-xl sm:text-2xl font-black text-foreground">مجله دیجی‌استور</h1>
        <p className="text-sm text-muted-foreground mt-2 leading-6">
          اخبار فناوری، بررسی تخصصی گجت‌ها، راهنمای خرید و دنیای بازی — به قلم تحریریه دیجی‌استور.
        </p>
      </div>

      <BlogBrowser
        initial={{
          posts: data.posts as any,
          total: data.total,
          page: data.page,
          pages: data.pages,
          categories: data.categories as any,
        }}
      />
    </>
  );

  return (
    <StorefrontShell>
      <JsonLd
        data={[
          {
            "@type": "Blog",
            name: `مجله ${BRAND}`,
            url: `${SITE}/blog`,
            inLanguage: "fa-IR",
            blogPost: data.posts.slice(0, 10).map((p: any) => ({
              "@type": "BlogPosting",
              headline: p.title,
              url: `${SITE}/post/${encodeURIComponent(p.slug)}`,
              datePublished: p.publishedAt,
              author: { "@type": "Person", name: p.authorName },
            })),
          },
          breadcrumbJsonLd(SITE, crumbs),
        ]}
      />
      <ServerBreadcrumbs crumbs={crumbs} />

      <SystemTemplate
        slug="sys-blog"
        dynamic={{ blog: { listing: listingNode } }}
        fallback={listingNode}
      />
    </StorefrontShell>
  );
}
