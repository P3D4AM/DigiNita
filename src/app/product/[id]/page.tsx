import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import { BadgeCheck, Check, Package, Star, ThumbsUp, MessageCircleQuestion, ShieldCheck, Vote, X } from "lucide-react";
import { db } from "@/lib/db";
import { serverSiteUrl } from "@/lib/serverUrl";
import { sanitizeHtml } from "@/lib/sanitize";
import { getProductPageData } from "@/lib/ssr/loaders";
import { StorefrontShell } from "@/components/digistore/shell/StorefrontShell";
import { ServerBreadcrumbs, JsonLd, breadcrumbJsonLd } from "@/components/digistore/shell/ServerBreadcrumbs";
import { ProductGallery } from "@/components/digistore/islands/ProductGallery";
import { ProductBuyBox, ProductHeaderActions } from "@/components/digistore/islands/ProductBuyBox";
import { ProductTabs } from "@/components/digistore/islands/ProductTabs";
import { CommentForm, QuestionForm, ProductViewTracker } from "@/components/digistore/islands/ProductForms";
import { PollSection } from "@/components/digistore/PollSection";
import { ProductCarousel } from "@/components/digistore/AmazingOffers";
import { SystemTemplate } from "@/components/digistore/shell/SystemTemplate";
import { formatPrice, timeAgo } from "@/lib/persian";
import { cn } from "@/lib/utils";

/* ================================================================
   صفحه محصول — Server Component خالص (Phase 5.1/5.2/5.3/5.4)
   • مسیر اختصاصی: /product/[id] (جدا از SPA مرکزی)
   • محتوای اصلی (عنوان/قیمت/توضیح/مشخصات/دیدگاه/پرسش) سروری
   • داده مستقیم از Prisma با کش ۵ دقیقه + revalidateTag
   • جزایر کلاینت فقط: گالری، جعبه خرید، فرم‌ها، نظرسنجی
   ================================================================ */

const BRAND = "دیجی‌استور";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const data = await getProductPageData(id);
  if (!data) return { title: "صفحه پیدا نشد", robots: { index: false, follow: false } };

  const { product: p } = data;
  const SITE = await serverSiteUrl();
  const url = `/product/${encodeURIComponent(p.id)}`;
  const desc =
    p.metaDescription?.trim() ||
    `خرید ${p.title} از ${p.brand} با قیمت ${formatPrice(p.finalPrice)} تومان${
      p.stock > 0 ? " — موجود در انبار دیجی‌استور با ارسال سریع و ضمانت اصالت کالا" : " — فعلاً ناموجود"
    }`;
  const title = p.metaTitle?.trim() || `${p.title} | خرید با بهترین قیمت`;

  return {
    metadataBase: new URL(SITE),
    title,
    description: desc,
    keywords: [p.title, p.titleEn || "", p.brand, p.category?.title || "", "خرید", "قیمت", BRAND].filter(Boolean) as string[],
    alternates: { canonical: url },
    robots: { index: true, follow: true, "max-image-preview": "large" },
    openGraph: {
      type: "website",
      locale: "fa_IR",
      siteName: BRAND,
      title: p.metaTitle?.trim() || `${p.title} | ${BRAND}`,
      description: desc,
      url,
      images: p.images?.[0] ? [{ url: p.images[0], alt: p.title }] : undefined,
    },
    twitter: { card: "summary_large_image", title, description: desc },
  };
}

function Stars({ rating }: { rating: number }) {
  return (
    <div className="flex items-center gap-0.5" dir="ltr">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn("w-4 h-4", i <= Math.round(rating) ? "fill-amber-rating text-amber-rating" : "text-border")}
        />
      ))}
    </div>
  );
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getProductPageData(id);
  if (!data) notFound();

  const { product, comments, questions, similar, polls } = data;
  const SITE = await serverSiteUrl();
  const url = `/product/${encodeURIComponent(product.id)}`;

  /* افزایش بازدید — بیرون از کش، fire-and-forget */
  db.product.update({ where: { id: product.id }, data: { viewed: { increment: 1 } } }).catch(() => {});

  const ratingDist = [5, 4, 3, 2, 1].map((star) => {
    const count = comments.filter((c) => c.rating === star).length;
    return { star, count, pct: comments.length ? (count / comments.length) * 100 : 0 };
  });
  const recommendPct = comments.length
    ? Math.round((comments.filter((c) => c.recommends).length / comments.length) * 100)
    : 0;

  const crumbs = [
    { label: "خانه", href: "/" },
    ...(product.category
      ? [{ label: product.category.title, href: `/category/${encodeURIComponent(product.category.id)}` }]
      : []),
    { label: product.title },
  ];

  /* ---------- محتوای تب‌ها — همه سروری ---------- */
  const descTab = (
    <div className="text-foreground/85 leading-7 text-sm">
      <h2 className="font-bold text-foreground mb-3">{product.title}</h2>
      {/<[a-z][\s\S]*>/i.test(product.description || "") ? (
        <div className="blog-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(product.description) }} />
      ) : (
        <p className="whitespace-pre-line">{product.description}</p>
      )}
      <p className="mt-4 text-muted-foreground text-xs leading-6">
        {product.returnPolicy ||
          "دیجی‌استور ضمانت اصل بودن این کالا را ارائه می‌دهد. در صورت مغایرت کالا با توضیحات ارائه‌شده، طی ۷ روز امکان مرجوعی رایگان وجود دارد. ارسال سفارش‌های تهران زیر ۲۴ ساعت و سایر شهرها ۲ تا ۴ روز کاری انجام می‌شود."}
      </p>
    </div>
  );

  const specsTab = product.specs?.length ? (
    <div className="divide-y divide-border/60 rounded-lg border border-border/60 overflow-hidden">
      {product.specs.map((s, i) => (
        <div
          key={i}
          className={cn("grid grid-cols-3 sm:grid-cols-4 text-sm", i % 2 === 0 ? "bg-secondary/30" : "bg-transparent")}
        >
          <div className="p-3 text-muted-foreground text-xs sm:text-sm">{s.key}</div>
          <div className="col-span-2 sm:col-span-3 p-3 text-foreground font-medium text-xs sm:text-sm">{s.value}</div>
        </div>
      ))}
    </div>
  ) : (
    <p className="text-sm text-muted-foreground">مشخصاتی ثبت نشده است</p>
  );

  const commentsTab = (
    <div className="space-y-8">
      <div className="grid grid-cols-1 sm:grid-cols-[240px_1fr] gap-6">
        <div className="flex flex-col items-center justify-center rounded-xl bg-secondary/40 p-5">
          <p className="text-4xl font-extrabold text-foreground tnum">
            {product.rating ? formatPrice(product.rating) : "—"}
          </p>
          <Stars rating={product.rating} />
          <p className="text-xs text-muted-foreground mt-2">از {formatPrice(comments.length)} دیدگاه</p>
          {comments.length > 0 && (
            <p className="text-xs text-success mt-1 font-medium">
              {formatPrice(recommendPct)}٪ خریداران این کالا را توصیه کرده‌اند
            </p>
          )}
        </div>
        <div className="flex flex-col justify-center gap-1.5">
          {ratingDist.map((r) => (
            <div key={r.star} className="flex items-center gap-3 text-xs">
              <span className="w-4 text-muted-foreground tnum">{formatPrice(r.star)}</span>
              <Star className="w-3.5 h-3.5 fill-amber-rating text-amber-rating" />
              <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden">
                <div className="h-full rounded-full bg-amber-rating" style={{ width: `${r.pct}%` }} />
              </div>
              <span className="w-8 text-muted-foreground tnum text-left">{formatPrice(r.count)}</span>
            </div>
          ))}
        </div>
      </div>

      {/* فرم دیدگاه — جزیره کلاینت */}
      <CommentForm productId={product.id} />

      {/* لیست دیدگاه‌ها — سروری */}
      {comments.length ? (
        <div className="space-y-4">
          {comments.map((c) => (
            <article key={c.id} className="rounded-xl border border-border/70 p-4">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full digi-gradient flex items-center justify-center text-white text-sm font-bold">
                    {(c.user.name || "ک").slice(0, 1)}
                  </span>
                  <div>
                    <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                      {c.user.name}
                      {c.verifiedPurchase && (
                        <span className="text-[10px] font-bold text-success bg-success/15 rounded-full px-2 py-0.5 flex items-center gap-1" title="خریدار تأییدشده این کالا">
                          <BadgeCheck className="w-3 h-3" /> خریدار
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{timeAgo(c.createdAt)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 bg-secondary rounded-full px-2.5 py-1 text-xs font-bold">
                    <Star className="w-3.5 h-3.5 fill-amber-rating text-amber-rating" />
                    {formatPrice(c.rating)}
                  </span>
                  <span className={cn("text-[11px] font-medium", c.recommends ? "text-success" : "text-digi")}>
                    {c.recommends ? "توصیه می‌کند" : "توصیه نمی‌کند"}
                  </span>
                </div>
              </div>
              {c.title && <h3 className="text-sm font-bold text-foreground mb-1.5">{c.title}</h3>}
              <p className="text-sm text-foreground/80 leading-6 mb-3">{c.body}</p>
              {c.images?.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap mb-3">
                  {c.images.map((img, i) => (
                    <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-border">
                      <Image src={img} alt={`عکس کاربر ${i + 1}`} fill sizes="80px" className="object-cover" unoptimized />
                    </div>
                  ))}
                </div>
              )}
              {(c.positives?.length > 0 || c.negatives?.length > 0) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  {c.positives?.length > 0 && (
                    <ul className="space-y-1">
                      {c.positives.map((p, i) => (
                        <li key={i} className="flex items-center gap-1.5 text-xs text-success">
                          <Check className="w-3.5 h-3.5" /> {p}
                        </li>
                      ))}
                    </ul>
                  )}
                  {c.negatives?.length > 0 && (
                    <ul className="space-y-1">
                      {c.negatives.map((p, i) => (
                        <li key={i} className="flex items-center gap-1.5 text-xs text-digi">
                          <X className="w-3.5 h-3.5" /> {p}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <ThumbsUp className="w-3.5 h-3.5" />
                  {formatPrice(c.likes)} نفر مفید بود
                </span>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground text-center py-8">هنوز دیدگاهی ثبت نشده — اولین نفر باشید!</p>
      )}
    </div>
  );

  const qaTab = (
    <div className="space-y-6">
      <div className="rounded-xl bg-secondary/40 p-4 flex items-start gap-3">
        <MessageCircleQuestion className="w-5 h-5 text-digi shrink-0 mt-0.5" />
        <p className="text-xs text-foreground/80 leading-6">
          هر پرسشی درباره این کالا دارید بپرسید؛ کارشناسان دیجی‌استور و کاربران دیگر در کوتاه‌ترین زمان پاسخ می‌دهند.
          لطفاً از ثبت پرسش‌های تکراری خودداری کنید و ابتدا پاسخ‌های موجود را بخوانید.
        </p>
      </div>
      <QuestionForm productId={product.id} />
      {questions.length ? (
        <div className="space-y-4">
          {questions.map((q) => (
            <article key={q.id} className="rounded-xl border border-border/70 p-4">
              <div className="flex items-start gap-3">
                <span className="w-8 h-8 rounded-full bg-digi/10 text-digi flex items-center justify-center shrink-0">
                  <MessageCircleQuestion className="w-4 h-4" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground leading-6">{q.body}</p>
                  <p className="text-[11px] text-muted-foreground mt-1.5">
                    {q.user.name} • {timeAgo(q.createdAt)}
                    {q.likes > 0 && (
                      <span className="ms-2 inline-flex items-center gap-1">
                        <ThumbsUp className="w-3 h-3" />
                        {formatPrice(q.likes)} مفید
                      </span>
                    )}
                  </p>
                </div>
              </div>
              {q.answer ? (
                <div className="mt-3 me-11 rounded-xl bg-success-light dark:bg-success/10 border border-success/20 p-3.5">
                  <p className="text-[11px] font-bold text-success mb-1 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    پاسخ دیجی‌استور
                    {q.answeredAt && <span className="font-normal text-muted-foreground">• {timeAgo(q.answeredAt)}</span>}
                  </p>
                  <p className="text-xs sm:text-[13px] text-foreground/85 leading-6">{q.answer}</p>
                </div>
              ) : (
                <p className="mt-3 me-11 text-[11px] text-muted-foreground bg-secondary/50 rounded-lg px-3 py-2 inline-block">
                  در انتظار پاسخ کارشناسان…
                </p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground text-center py-8">هنوز پرسشی ثبت نشده — اولین پرسش را شما بپرسید!</p>
      )}
    </div>
  );

  const pollsTab = polls.length ? (
    <div className="space-y-4">
      <div className="rounded-xl bg-secondary/40 p-4 flex items-start gap-3">
        <Vote className="w-5 h-5 text-digi shrink-0 mt-0.5" />
        <p className="text-xs text-foreground/80 leading-6">
          نظر شما در انتخاب‌های بعدی خریداران این کالا مؤثر است. در نظرسنجی‌های زیر شرکت کنید و نتایج نظر سایر کاربران را بلافاصله ببینید.
        </p>
      </div>
      <PollSection polls={polls} />
    </div>
  ) : (
    <p className="text-sm text-muted-foreground text-center py-8">فعلاً نظرسنجی فعالی برای این کالا وجود ندارد.</p>
  );

  /* ---------- هسته‌های صفحه — هم در چیدمان پیش‌فرض و هم در قالب صفحه‌ساز ---------- */
  const heroNode = (
    <div className="bg-card rounded-xl p-4 sm:p-6">
      <div className="grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-8">
        {/* گالری — جزیره کلاینت */}
        <ProductGallery images={product.images} title={product.title} videoUrl={product.videoUrl} />

        {/* اطلاعات — سروری */}
        <div className="flex flex-col">
          <div className="flex items-start justify-between gap-3">
            <div>
              <a
                href={`/search?q=${encodeURIComponent(product.brand)}`}
                className="text-xs text-digi font-medium mb-1.5 hover:underline"
              >
                {product.brand}
              </a>
              <h1 className="text-base sm:text-xl font-bold text-foreground leading-7">{product.title}</h1>
            </div>
            <ProductHeaderActions productId={product.id} />
          </div>

          <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground flex-wrap">
            {product.rating > 0 && (
              <span className="flex items-center gap-1">
                <Stars rating={product.rating} />
                <span className="font-medium text-foreground">{formatPrice(product.rating)}</span>
                <span>({formatPrice(product.reviewCount)} دیدگاه)</span>
              </span>
            )}
            {product.sold > 0 && (
              <span className="flex items-center gap-1">
                <Package className="w-3.5 h-3.5" />
                {formatPrice(product.sold)} فروش موفق
              </span>
            )}
          </div>

          {product.keyFeatures?.length ? (
            <ul className="my-4 space-y-2">
              {product.keyFeatures.slice(0, 6).map((f, i) => (
                <li key={i} className="flex items-start gap-2 text-[13px] leading-6 text-foreground/85">
                  <Check className="w-4 h-4 text-digi mt-1 shrink-0" />
                  {f}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="my-5 border-t border-border/60" />

          {/* جعبه خرید — جزیره کلاینت (رنگ/تعداد/سبد/چت) */}
          <ProductBuyBox
            product={{
              id: product.id,
              title: product.title,
              price: product.price,
              discount: product.discount,
              finalPrice: product.finalPrice,
              stock: product.stock,
              images: product.images,
              colors: product.colors,
              brand: product.brand,
              sellerId: product.sellerId,
              sellerName: product.sellerName,
              sellerIsMarketplace: product.sellerIsMarketplace,
              sellerActive: product.sellerActive,
              preparationDays: product.preparationDays,
              freeShipping: product.freeShipping,
              warranty: product.warranty,
            }}
          />
        </div>
      </div>
    </div>
  );

  const tabsNode = (
    <ProductTabs
      tabs={[
        { id: "desc", label: "نقد و بررسی", content: descTab },
        { id: "specs", label: "مشخصات", content: specsTab },
        { id: "comments", label: `دیدگاه‌ها (${formatPrice(comments.length)})`, content: commentsTab },
        { id: "qa", label: `پرسش و پاسخ (${formatPrice(questions.length)})`, content: qaTab },
        ...(polls.length ? [{ id: "polls", label: `نظرسنجی (${formatPrice(polls.length)})`, content: pollsTab }] : []),
      ]}
    />
  );

  const relatedNode = similar.length > 0 ? (
    <ProductCarousel title="کالاهای مشابه" products={similar} icon={<Package className="w-5 h-5 text-digi" />} />
  ) : null;

  return (
    <StorefrontShell>
      <JsonLd
        data={[
          {
            "@type": "Product",
            name: product.title,
            image: product.images,
            sku: product.id,
            description: product.description?.slice(0, 300),
            brand: { "@type": "Brand", name: product.brand },
            category: product.category?.title,
            offers: {
              "@type": "Offer",
              url: `${SITE}${url}`,
              priceCurrency: "IRR",
              price: String(product.finalPrice * 10),
              availability: product.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
            },
            ...(product.rating > 0
              ? { aggregateRating: { "@type": "AggregateRating", ratingValue: product.rating, reviewCount: Math.max(1, product.reviewCount), bestRating: 5 } }
              : {}),
          },
          breadcrumbJsonLd(SITE, crumbs),
        ]}
      />
      <ProductViewTracker productId={product.id} />
      <ServerBreadcrumbs crumbs={crumbs} />

      {/* قالب سیستمی صفحه‌ساز — یا چیدمان پیش‌فرض */}
      <SystemTemplate
        slug="sys-product"
        dynamic={{
          product: {
            hero: heroNode,
            tabs: tabsNode,
            related: relatedNode,
          },
        }}
        fallback={
          <>
            <div className="mb-5">{heroNode}</div>
            {tabsNode}
            {relatedNode}
          </>
        }
      />
    </StorefrontShell>
  );
}
