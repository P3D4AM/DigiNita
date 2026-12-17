"use client";

/* ================================================================
   صفحه‌ساز v2 — بارگذاری بافت داده (محصول/دسته/مقاله/فروشنده/صفحه)
   هم در بوم ادمین و هم در نمای عمومی صفحه استفاده می‌شود.
   همه endpointها عمومی‌اند (بدون احراز هویت).
   ================================================================ */
import { useEffect, useState } from "react";
import type { Category, Product, SellerInfo } from "@/lib/types";
import type { BuilderCtx, BuilderPost } from "./types";
import { EMPTY_CTX } from "./types";

/** بارگذاری کامل بافت — یک‌بار mount، سپس کش در state */
export function useBuilderData(enabled = true): BuilderCtx {
  const [ctx, setCtx] = useState<BuilderCtx>(EMPTY_CTX);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    (async () => {
      try {
        const j = async (url: string) => {
          const r = await fetch(url);
          const d = await r.json();
          return d;
        };
        const [cats, amazing, best, viewed, newest, all, posts, sellers, pages] = await Promise.all([
          j("/api/categories").catch(() => ({ categories: [] })),
          j("/api/products?amazing=true&perPage=12").catch(() => ({ products: [] })),
          j("/api/products?sort=bestselling&perPage=12").catch(() => ({ products: [] })),
          j("/api/products?sort=viewed&perPage=12").catch(() => ({ products: [] })),
          j("/api/products?sort=newest&perPage=12").catch(() => ({ products: [] })),
          j("/api/products?perPage=48").catch(() => ({ products: [] })),
          j("/api/posts?perPage=8").catch(() => ({ posts: [] })),
          j("/api/sellers").catch(() => ({ sellers: [] })),
          j("/api/pages").catch(() => ({ pages: [] })),
        ]);
        if (!alive) return;
        const catList: Category[] = Array.isArray(cats) ? cats : cats.categories || [];
        setCtx({
          categories: catList,
          amazing: (amazing.products || []) as Product[],
          bestSellers: (best.products || []) as Product[],
          mostViewed: (viewed.products || []) as Product[],
          newest: (newest.products || []) as Product[],
          all: (all.products || []) as Product[],
          posts: (posts.posts || []) as BuilderPost[],
          sellers: (sellers.sellers || []) as SellerInfo[],
          pages: (pages.pages || []) as { slug: string; title: string }[],
        });
      } catch {
        /* بافت خالی می‌ماند */
      }
    })();
    return () => {
      alive = false;
    };
  }, [enabled]);

  return ctx;
}

/** انتخاب منبع محصولات بر اساس شناسه منبع */
export function pickProducts(ctx: BuilderCtx, source: string): Product[] {
  switch (source) {
    case "amazing": return ctx.amazing;
    case "mostviewed": return ctx.mostViewed;
    case "newest": return ctx.newest;
    case "bestseller":
    default: return ctx.bestSellers;
  }
}
