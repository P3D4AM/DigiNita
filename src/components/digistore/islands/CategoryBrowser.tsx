"use client";

/* ================================================================
   مرورگر دسته‌بندی — پل صفحات سروری به CategoryView
   گرید اولیه سمت سرور رندر شده (SEO/LCP)؛ فیلترهای پیشرفته،
   facets و مرتب‌سازی در CategoryView مدیریت می‌شوند.
   ================================================================ */

import { CategoryView } from "@/components/digistore/CategoryView";
import type { Product } from "@/lib/types";

export interface CategoryBrowserProps {
  categoryId: string;
  title?: string;
  subtitle?: string;
  initial?: {
    products: Product[];
    total: number;
    pages: number;
    page: number;
    sort: string;
  };
}

export function CategoryBrowser({ categoryId, title, subtitle, initial }: CategoryBrowserProps) {
  return <CategoryView categoryId={categoryId} title={title} subtitle={subtitle} initial={initial} />;
}
