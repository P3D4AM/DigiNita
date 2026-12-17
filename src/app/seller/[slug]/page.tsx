import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BadgeCheck, Clock, Package, Star, TrendingUp, Truck } from "lucide-react";
import { serverSiteUrl } from "@/lib/serverUrl";
import { getSellerPageData } from "@/lib/ssr/loaders";
import { StorefrontShell } from "@/components/digistore/shell/StorefrontShell";
import { ServerBreadcrumbs, JsonLd, breadcrumbJsonLd } from "@/components/digistore/shell/ServerBreadcrumbs";
import { ProductCard } from "@/components/digistore/ProductCard";
import { SystemTemplate } from "@/components/digistore/shell/SystemTemplate";
import { formatPrice, fa } from "@/lib/persian";

/* ================================================================
   صفحه فروشنده — Server Component (Phase 5.1/5.2/5.3)
   بنر + آمار + گرید کالاها همه سروری از Prisma؛
   تنها تعامل همان کارت‌های محصول (علاقه‌مندی/مقایسه) است.
   ================================================================ */

const BRAND = "دیجی‌استور";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getSellerPageData(slug);
  if (!data) return { title: "صفحه پیدا نشد", robots: { index: false, follow: false } };

  const SITE = await serverSiteUrl();
  const url = `/seller/${encodeURIComponent(slug)}`;
  const desc = data.seller.description || `محصولات ${data.seller.name} در دیجی‌استور`;
  return {
    metadataBase: new URL(SITE),
    title: `${data.seller.name} | فروشگاه در دیجی‌استور`,
    description: desc,
    alternates: { canonical: url },
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: { type: "website", locale: "fa_IR", siteName: BRAND, title: `${data.seller.name} | ${BRAND}`, description: desc, url },
  };
}

export default async function SellerPage({ params }: PageProps) {
  const { slug } = await params;
  const data = await getSellerPageData(slug);
  if (!data) notFound();

  const { seller, products } = data;
  const SITE = await serverSiteUrl();
  const url = `/seller/${encodeURIComponent(slug)}`;
  const crumbs = [
    { label: "خانه", href: "/" },
    { label: "فروشندگان دیجی‌استور", href: "/sellers" },
    { label: seller.name },
  ];

  /* هسته‌های صفحه فروشنده — هم در چیدمان پیش‌فرض و هم در قالب صفحه‌ساز */
  const profileNode = (
    <div
      className="rounded-2xl p-6 sm:p-8 text-white relative overflow-hidden"
      style={{ background: `linear-gradient(250deg, ${seller.color}, ${seller.color}cc 55%, #1f2937)` }}
    >
      <div className="absolute -left-8 -bottom-8 w-40 h-40 rounded-full bg-white/10" />
      <div className="relative">
        <a href="/sellers" className="text-[11px] text-white/80 hover:text-white mb-4 flex items-center gap-1 transition-colors">
          ← همه فروشندگان
        </a>
        <div className="flex items-start gap-4">
          <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/15 backdrop-blur grid place-items-center text-4xl shrink-0">
            {seller.logo}
          </span>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-extrabold flex items-center gap-2 flex-wrap">
              {seller.name}
              {!seller.isMarketplace && (
                <span className="text-[10px] bg-white/20 rounded-full px-2 py-0.5 flex items-center gap-1">
                  <BadgeCheck className="w-3 h-3" /> فروشگاه رسمی
                </span>
              )}
            </h1>
            <p className="text-xs sm:text-sm text-white/85 mt-1.5 leading-6 max-w-2xl">
              {seller.description || "فروشنده معتبر دیجی‌استور"}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-5 max-w-lg">
          {[
            { icon: Star, label: "رضایت مشتری", value: `${fa(Math.round(seller.rating))}٪`, cls: "text-amber-300" },
            { icon: Truck, label: "ارسال به‌موقع", value: `${fa(Math.round(seller.shipOnTime))}٪`, cls: "text-blue-300" },
            { icon: Package, label: "تعداد کالا", value: formatPrice(seller.productCount || 0), cls: "text-white" },
            { icon: Clock, label: "زمان پاسخ", value: `${fa(seller.responseHours)} ساعت`, cls: "text-emerald-300" },
          ].map((s) => (
            <div key={s.label} className="rounded-xl bg-white/10 backdrop-blur px-3 py-2.5">
              <s.icon className={`w-4 h-4 mb-1 ${s.cls}`} />
              <span className="block text-sm font-extrabold tnum">{s.value}</span>
              <span className="block text-[10px] text-white/75">{s.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const productsNode = (
    <>
      {/* کالاهای فروشنده — گرید سروری */}
      <div className="flex items-center gap-2 mb-4">
        <TrendingUp className="w-4.5 h-4.5 text-digi" />
        <h2 className="font-bold text-sm">کالاهای {seller.name}</h2>
        <span className="text-xs text-muted-foreground">({formatPrice(products.length)} کالا)</span>
      </div>
      {products.length ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {products.map((p: any, i: number) => (
            <ProductCard key={p.id} product={p} priority={i < 4} />
          ))}
        </div>
      ) : (
        <div className="bg-card rounded-xl py-16 text-center">
          <Package className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" />
          <p className="text-sm font-bold text-foreground mb-1">این فروشنده فعلاً کالایی ثبت نکرده است</p>
          <p className="text-xs text-muted-foreground">به‌زودی کالاهای جدید اضافه می‌شود</p>
        </div>
      )}
    </>
  );

  return (
    <StorefrontShell>
      <JsonLd
        data={[
          {
            "@type": "Store",
            name: seller.name,
            description: seller.description || undefined,
            url: `${SITE}${url}`,
            image: seller.logo,
            parentOrganization: { "@type": "Organization", name: BRAND },
            ...(products.length
              ? {
                  makesOffer: products.slice(0, 10).map((p: any) => ({
                    "@type": "Offer",
                    itemOffered: { "@type": "Product", name: p.title },
                    price: p.finalPrice,
                    priceCurrency: "IRR",
                  })),
                }
              : {}),
          },
          breadcrumbJsonLd(SITE, crumbs),
        ]}
      />
      <ServerBreadcrumbs crumbs={crumbs} />

      <SystemTemplate
        slug="sys-seller"
        dynamic={{
          seller: {
            profile: profileNode,
            products: productsNode,
          },
        }}
        fallback={
          <>
            <div className="mb-5">{profileNode}</div>
            {productsNode}
          </>
        }
      />
    </StorefrontShell>
  );
}
