"use client";

/* ================================================================
   صفحه خانه دیجی‌استور — پوسته v2 روی موتور صفحه‌ساز
   • داده‌ها SSR از سرور می‌آیند (app/page.tsx + loaders) — حفظ LCP/سئو
   • چیدمان: سند v2 ذخیره‌شده، یا مهاجرت خودکار v1، یا پیش‌فرض
   • مقالات/فروشندگان فقط در صورت وجود ویجت مرتبط واکشی می‌شوند
   ================================================================ */
import { useEffect, useMemo, useState } from "react";
import type { Category, Product, SellerInfo } from "@/lib/types";
import { DEFAULT_HOME_DOC } from "./page-blocks";
import type { PageDoc, BuilderCtx, BuilderPost } from "./builder/types";
import { toV2Doc } from "./builder/migrate";
import { PageRenderer } from "./builder/renderer";

export function HomeView({
  categories,
  amazingProducts,
  bestSellers,
  mostViewed,
  newest,
  allProducts,
  blocks,
}: {
  categories: Category[];
  amazingProducts: Product[];
  bestSellers: Product[];
  mostViewed: Product[];
  newest: Product[];
  allProducts: Product[];
  blocks?: unknown;
}) {
  /* سند v2 — سند ذخیره‌شده یا چیدمان پیش‌فرض جدید (الگوی دیجی‌کالا) */
  const doc: PageDoc = useMemo(() => {
    const parsed = toV2Doc(blocks);
    if (parsed && parsed.sections.length) return parsed;
    return DEFAULT_HOME_DOC;
  }, [blocks]);

  /* آیا ویجتی به مقاله/فروشنده نیاز دارد؟ فقط آن‌وقت واکشی کن */
  const docJson = useMemo(() => JSON.stringify(doc), [doc]);
  const needsPosts = docJson.includes("magazine-teaser");
  const needsSellers = docJson.includes("category-cards") === false && docJson.includes("sellers"); // فروشندگان فعلاً ویجت مستقیم ندارند

  const [posts, setPosts] = useState<BuilderPost[]>([]);
  const [sellers, setSellers] = useState<SellerInfo[]>([]);
  useEffect(() => {
    if (needsPosts) {
      fetch("/api/posts?perPage=8").then((r) => r.json()).then((d) => setPosts(d.posts || [])).catch(() => {});
    }
    if (needsSellers) {
      fetch("/api/sellers").then((r) => r.json()).then((d) => setSellers(d.sellers || [])).catch(() => {});
    }
  }, [needsPosts, needsSellers]);

  /* بافت داده از props سروری */
  const ctx: BuilderCtx = useMemo(() => {
    const parents = categories.filter((c) => !c.parentId);
    const children = categories.filter((c) => c.parentId);
    const catsWithImages = parents.map((p) => {
      const kids = children.filter((c) => c.parentId === p.id);
      const found = allProducts.find((prod) => kids.some((k) => k.id === prod.categoryId));
      return { ...p, image: p.image || found?.images?.[0] };
    });
    return {
      categories: catsWithImages,
      amazing: amazingProducts,
      bestSellers,
      mostViewed,
      newest,
      all: allProducts,
      posts,
      sellers,
    };
  }, [categories, amazingProducts, bestSellers, mostViewed, newest, allProducts, posts, sellers]);

  return <PageRenderer doc={doc} ctx={ctx} mode="public" />;
}
