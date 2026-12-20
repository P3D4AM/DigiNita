import { safeJsonForScript } from "@/lib/sanitize";
import type { Metadata } from "next";
import { getHomeData, getMenuCategories } from "@/lib/ssr/loaders";
import { StorefrontShell } from "@/components/digistore/shell/StorefrontShell";
import { HomeView } from "@/components/digistore/HomeView";
import { serverSiteUrl } from "@/lib/serverUrl";
import { db } from "@/lib/db";

const BRAND = "دیجی‌استور";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const SITE = await serverSiteUrl();
  /* تنظیمات ماژول سئو — homeTitle/homeDescription ادمین بر پیش‌فرض‌ها اولویت دارد */
  let seo: { homeTitle?: string; homeDescription?: string; ogImage?: string } = {};
  try {
    const row = await db.setting.findUnique({ where: { key: "seo" } });
    if (row) seo = JSON.parse(row.value);
  } catch { /* پیش‌فرض */ }
  return {
  metadataBase: new URL(SITE),
  title: {
    default: seo.homeTitle || "دیجی‌استور | فروشگاه اینترنتی خرید آنلاین کالای اصل",
    template: `%s | ${BRAND}`,
  },
  description:
    seo.homeDescription ||
    "فروشگاه اینترنتی دیجی‌استور — خرید آنلاین موبایل، لپ‌تاپ، لوازم خانگی، آرایشی و بهداشتی و هزاران کالای اصل با ارسال سریع، پرداخت در محل، ۷ روز ضمانت بازگشت کالا و پشتیبانی ۲۴ ساعته.",
  keywords: [
    "فروشگاه اینترنتی", "خرید آنلاین", "دیجی استور", "دیجی‌استور",
    "خرید موبایل", "خرید لپ تاپ", "پیشنهاد شگفت انگیز", "خرید لوازم خانگی",
    "آرایشی بهداشتی", "فروشندگان", "فروشگاه آنلاین",
  ],
  applicationName: BRAND,
  authors: [{ name: BRAND }],
  creator: BRAND,
  publisher: BRAND,
  alternates: {
    canonical: "/",
    languages: { "fa-IR": "/" },
  },
  openGraph: {
    type: "website",
    locale: "fa_IR",
    siteName: BRAND,
    title: "دیجی‌استور | فروشگاه اینترنتی خرید آنلاین کالای اصل",
    description:
      "خرید آنلاین کالای اصل با ارسال سریع، پرداخت در محل و ۷ روز ضمانت بازگشت — موبایل، لپ‌تاپ، لوازم خانگی و ...",
    url: "/",
    images: [{ url: "/og-image.jpg", width: 1200, height: 630, alt: "دیجی‌استور — فروشگاه اینترنتی" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "دیجی‌استور | فروشگاه اینترنتی",
    description: "خرید آنلاین کالای اصل با ارسال سریع و ضمانت بازگشت کالا",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  formatDetection: { telephone: false },
  };
}

/* JSON-LD سراسری: سازمان + وب‌سایت + جستجوی درون‌سایتی */
function buildGlobalJsonLd(SITE: string) {
  return {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE}/#organization`,
      name: BRAND,
      url: `${SITE}/`,
      logo: { "@type": "ImageObject", url: `${SITE}/logo.svg` },
      description: "فروشگاه اینترنتی و دیجی‌استور — خرید آنلاین کالای اصل",
      sameAs: [],
    },
    {
      "@type": "WebSite",
      "@id": `${SITE}/#website`,
      url: `${SITE}/`,
      name: BRAND,
      inLanguage: "fa-IR",
      publisher: { "@id": `${SITE}/#organization` },
      potentialAction: {
        "@type": "SearchAction",
        target: { "@type": "EntryPoint", urlTemplate: `${SITE}/search?q={search_term_string}` },
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "OnlineStore",
      "@id": `${SITE}/#store`,
      name: BRAND,
      url: `${SITE}/`,
      currenciesAccepted: "IRR",
      paymentAccepted: "پرداخت اینترنتی، کارت به کارت، پرداخت در محل",
      areaServed: "IR",
    },
  ],
  };
}

/* ================================================================
   صفحه اصلی — Server Component (Phase 5.2/5.3/5.4)
   داده‌های ویترین (شگفت‌انگیز/پرفروش/جدید/همه + چیدمان صفحه‌ساز)
   سمت سرور از Prisma با کش ۵ دقیقه خوانده می‌شوند و به‌صورت
   props به HomeView پاس می‌شوند — بدون آبشار ۷ درخواست API
   بعد از mount؛ HTML اولیه کامل است (بهبود LCP/SEO).
   ================================================================ */
export default async function Page() {
  const SITE = await serverSiteUrl();

  /* داده سروری — با کش و ابطال revalidateTag("home") */
  const [homeData, categories] = await Promise.all([
    getHomeData().catch(() => ({
      amazing: [], bestSellers: [], mostViewed: [], newest: [], all: [], blocks: null,
    })),
    getMenuCategories().catch(() => []),
  ]);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonForScript(buildGlobalJsonLd(SITE)) }}
      />
      <StorefrontShell categories={categories as any}>
        <h1 className="sr-only">دیجی‌استور — فروشگاه اینترنتی خرید آنلاین کالای اصل</h1>
        <HomeView
          categories={categories as any}
          amazingProducts={homeData.amazing as any}
          bestSellers={homeData.bestSellers as any}
          mostViewed={homeData.mostViewed as any}
          newest={homeData.newest as any}
          allProducts={homeData.all as any}
          blocks={homeData.blocks as any}
        />
      </StorefrontShell>
    </>
  );
}
