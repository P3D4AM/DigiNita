import type { ReactNode } from "react";
import type { DynamicCtx } from "@/components/digistore/builder/types";
import { getSystemPageDoc, getBuilderCtxData } from "@/lib/ssr/loaders";
import { PageRenderer } from "@/components/digistore/builder/renderer";

/* ================================================================
   قالب سیستمی — پل بین صفحه سروری و صفحه‌ساز v2
   اگر ادمین برای این صفحه (sys-*) قالبی ساخته و فعال+منتشر کرده
   باشد، سند با هسته‌های پویا (dynamic) رندر می‌شود؛ وگرنه fallback
   (چیدمان پیش‌فرض کد) بدون هیچ تغییری نمایش داده می‌شود.
   ================================================================ */

export async function SystemTemplate({
  slug, dynamic, fallback,
}: {
  slug: string;
  dynamic: DynamicCtx;
  fallback: ReactNode;
}) {
  const tpl = await getSystemPageDoc(slug);
  if (!tpl) return <>{fallback}</>;

  const data = await getBuilderCtxData();
  return (
    <div className="w-full">
      <PageRenderer
        doc={tpl.doc}
        ctx={{
          categories: data.categories,
          amazing: data.amazing,
          bestSellers: data.bestSellers,
          mostViewed: data.mostViewed,
          newest: data.newest,
          all: data.all,
          posts: data.posts,
          sellers: data.sellers,
        }}
        mode="public"
        dynamic={dynamic}
      />
    </div>
  );
}
