"use client";

import { useEffect, useRef } from "react";
import { useApp } from "@/store/useApp";
import { viewToUrl, siteUrl, STATIC_VIEW_TITLES, PRIVATE_VIEWS, type View } from "@/lib/routes";
import { formatPrice } from "@/lib/persian";

/* ================================================================
   سئوی سمت کلاینت — با هر ناوبری SPA:
   • <title> و متا description به‌روز می‌شود
   • canonical دقیق همان URL قرار می‌گیرد
   • صفحات خصوصی noindex می‌شوند
   • JSON-LD (Product / BlogPosting / BreadcrumbList / ItemList / WebSite)
     به‌صورت زنده تزریق/به‌روزرسانی می‌شود
   ================================================================ */

interface MetaInfo {
  title: string;
  desc: string;
  robots?: string;
}

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertCanonical(href: string) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", "canonical");
    document.head.appendChild(el);
  }
  el.setAttribute("href", href);
}

function setJsonLd(data: object | null) {
  const id = "digistore-seo-jsonld";
  let el = document.getElementById(id) as HTMLScriptElement | null;
  if (!data) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("script");
    el.id = id;
    el.type = "application/ld+json";
    document.head.appendChild(el);
  }
  el.textContent = JSON.stringify(data);
}

const BRAND = "دیجی‌استور";

/** crumbs سبک برای BreadcrumbList — هماهنگ با کامپوننت Breadcrumbs */
async function crumbsFor(view: View): Promise<{ name: string; url: string }[]> {
  const base = siteUrl();
  const crumbs = [{ name: "خانه", url: base + "/" }];
  const push = (name: string, path: string) => crumbs.push({ name, url: base + path });

  const STATIC_NAMES: Record<string, string> = {
    amazing: "پیشنهاد شگفت‌انگیز", bestseller: "پرفروش‌ترین‌ها",
    mostviewed: "محبوب‌ترین‌ها", newest: "جدیدترین‌ها",
  };

  try {
    if (view.type === "category") {
      if (STATIC_NAMES[view.categoryId]) push(STATIC_NAMES[view.categoryId], viewToUrl(view));
      else {
        const cats = await fetch("/api/categories").then((r) => r.json());
        const cat = (cats as { id: string; title: string; parentId?: string }[]).find((c) => c.id === view.categoryId);
        if (cat?.parentId) {
          const parent = (cats as { id: string; title: string }[]).find((c) => c.id === cat.parentId);
          if (parent) push(parent.title, `/category/${encodeURIComponent(parent.id)}`);
        }
        if (cat) push(cat.title, viewToUrl(view));
      }
    } else if (view.type === "product") {
      const d = await fetch(`/api/products/${view.productId}`).then((r) => r.json());
      if (d?.product) {
        const cat = d.product.category;
        if (cat?.id) push(cat.title, `/category/${encodeURIComponent(cat.id)}`);
        push(d.product.title, viewToUrl(view));
      }
    } else if (view.type === "post") {
      const d = await fetch(`/api/posts/${encodeURIComponent(view.slug)}`).then((r) => r.json());
      push("مجله دیجی‌استور", "/blog");
      if (d?.post) push(d.post.title, viewToUrl(view));
    } else if (view.type === "seller") {
      const d = await fetch(`/api/sellers?slug=${encodeURIComponent(view.slug)}`).then((r) => r.json());
      push("فروشندگان دیجی‌استور", "/sellers");
      if (d?.seller) push(d.seller.name, viewToUrl(view));
    } else if (view.type === "search") {
      push(`نتایج جستجوی «${view.q}»`, viewToUrl(view));
    } else {
      const t = STATIC_VIEW_TITLES[view.type];
      if (t) push(t.title.replace(` | ${BRAND}`, ""), viewToUrl(view));
    }
  } catch {
    /* در خطای شبکه، بردکرامب سئو همان «خانه» می‌ماند */
  }
  return crumbs;
}

export function SeoHead() {
  const view = useApp((s) => s.view);
  /* جلوگیری از race بین ناوبری‌های سریع */
  const seq = useRef(0);

  useEffect(() => {
    const mySeq = ++seq.current;
    const url = viewToUrl(view);
    const canonical = siteUrl() + (url === "/" ? "/" : url);
    const priv = PRIVATE_VIEWS.has(view.type);
    let cancelled = mySeq !== seq.current;

    (async () => {
      let info: MetaInfo | null = null;
      let jsonLd: object | null = null;

      /* ===== متادیتای داینامیک هر نوع نما ===== */
      if (view.type === "product") {
        try {
          const d = await fetch(`/api/products/${view.productId}`).then((r) => r.json());
          if (d?.product && !cancelled) {
            const p = d.product;
            info = {
              title: `${p.title} | خرید با بهترین قیمت از ${BRAND}`,
              desc: `خرید ${p.title} از ${p.brand} با قیمت ${formatPrice(p.finalPrice)} تومان${
                p.stock > 0 ? " — موجود در انبار دیجی‌استور با ارسال سریع و ضمانت اصالت کالا" : " — به‌زودی"
              }`,
            };
            jsonLd = {
              "@context": "https://schema.org",
              "@type": "Product",
              name: p.title,
              image: p.images,
              description: info.desc,
              sku: p.id,
              brand: { "@type": "Brand", name: p.brand },
              category: p.category?.title,
              offers: {
                "@type": "Offer",
                url: canonical,
                priceCurrency: "IRR",
                price: String(p.finalPrice * 10),
                availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
                itemCondition: "https://schema.org/NewCondition",
                seller: { "@type": "Organization", name: BRAND },
              },
              ...(p.rating > 0
                ? {
                    aggregateRating: {
                      "@type": "AggregateRating",
                      ratingValue: p.rating,
                      reviewCount: Math.max(1, p.commentCount || 1),
                      bestRating: 5,
                    },
                  }
                : {}),
            };
          }
        } catch { /* fallback پایین */ }
      } else if (view.type === "post") {
        try {
          const d = await fetch(`/api/posts/${encodeURIComponent(view.slug)}`).then((r) => r.json());
          if (d?.post && !cancelled) {
            const po = d.post;
            info = { title: `${po.title} | مجله ${BRAND}`, desc: po.subtitle || po.excerpt || `خواندن ${po.title} در مجله دیجی‌استور` };
            jsonLd = {
              "@context": "https://schema.org",
              "@type": "BlogPosting",
              headline: po.title,
              description: info.desc,
              image: po.coverImage ? [po.coverImage] : undefined,
              datePublished: po.publishedAt,
              author: { "@type": "Person", name: po.authorName || BRAND },
              publisher: { "@type": "Organization", name: BRAND },
              mainEntityOfPage: canonical,
              inLanguage: "fa-IR",
            };
          }
        } catch { /* fallback */ }
      } else if (view.type === "category") {
        const NAMES: Record<string, string> = {
          amazing: "پیشنهاد شگفت‌انگیز", bestseller: "پرفروش‌ترین‌ها",
          mostviewed: "محبوب‌ترین‌ها", newest: "جدیدترین‌ها",
        };
        let name: string | undefined = NAMES[view.categoryId];
        try {
          if (!name) {
            const cats = await fetch("/api/categories").then((r) => r.json());
            name = (cats as { id: string; title: string }[]).find((c) => c.id === view.categoryId)?.title;
          }
        } catch { /* ignore */ }
        const catName: string = name || view.title || "دسته‌بندی محصولات";
        info = { title: `خرید ${catName} با بهترین قیمت | ${BRAND}`, desc: `فهرست کالاهای ${catName} در ${BRAND} — مقایسه قیمت، مشخصات و خرید آنلاین با ارسال سریع.` };
        jsonLd = {
          "@context": "https://schema.org",
          "@type": "ItemList",
          name: catName,
          numberOfItems: undefined,
          itemListElement: undefined,
        };
      } else if (view.type === "seller") {
        try {
          const d = await fetch(`/api/sellers?slug=${encodeURIComponent(view.slug)}`).then((r) => r.json());
          if (d?.seller && !cancelled) {
            info = { title: `${d.seller.name} | فروشگاه در دیجی‌استور ${BRAND}`, desc: d.seller.description || `محصولات ${d.seller.name} در دیجی‌استور` };
            jsonLd = {
              "@context": "https://schema.org",
              "@type": "Store",
              name: d.seller.name,
              description: d.seller.description,
              url: canonical,
              parentOrganization: { "@type": "Organization", name: BRAND },
            };
          }
        } catch { /* fallback */ }
      } else if (view.type === "search") {
        info = { title: `جستجوی «${view.q}» | ${BRAND}`, desc: `نتایج جستجو برای «${view.q}» در فروشگاه اینترنتی دیجی‌استور`, robots: "noindex, follow" };
      }

      if (cancelled) return;

      /* ===== fallback استاتیک ===== */
      if (!info) {
        const t = STATIC_VIEW_TITLES[view.type] || STATIC_VIEW_TITLES.home;
        info = { title: t.title, desc: t.desc, robots: priv ? "noindex, nofollow" : undefined };
      } else if (priv) {
        info.robots = "noindex, nofollow";
      }

      /* ===== اعمال روی <head> ===== */
      document.title = info.title;
      upsertMeta("name", "description", info.desc);
      upsertMeta("property", "og:title", info.title);
      upsertMeta("property", "og:description", info.desc);
      upsertMeta("property", "og:url", canonical);
      upsertMeta("name", "twitter:title", info.title);
      upsertMeta("name", "twitter:description", info.desc);
      upsertCanonical(canonical);
      let robotsEl = document.head.querySelector<HTMLMetaElement>('meta[name="robots"]');
      if (!robotsEl) {
        robotsEl = document.createElement("meta");
        robotsEl.setAttribute("name", "robots");
        document.head.appendChild(robotsEl);
      }
      robotsEl.setAttribute("content", info.robots || "index, follow, max-image-preview:large");

      /* ===== JSON-LD: داده اصلی + BreadcrumbList ===== */
      const crumbs = await crumbsFor(view);
      if (seq.current !== mySeq) return;
      const breadcrumbLd = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: c.name,
          item: c.url,
        })),
      };
      setJsonLd(jsonLd ? { "@context": "https://schema.org", "@graph": [jsonLd, breadcrumbLd] } : breadcrumbLd);
    })();

    return () => {
      cancelled = true;
    };
  }, [view]);

  return null;
}
