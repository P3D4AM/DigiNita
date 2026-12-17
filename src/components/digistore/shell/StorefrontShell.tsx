import type { ReactNode } from "react";
import { Header } from "@/components/digistore/Header";
import { Footer } from "@/components/digistore/Footer";
import { ClientOverlays } from "./ClientOverlays";
import { getMenuCategories, getSiteMenus } from "@/lib/ssr/loaders";
import type { Category } from "@/lib/types";
import type { MenuItem } from "@/lib/types";

/* ================================================================
   قاب مشترک ویترین (Phase 5.1/5.2) — Server Component
   هدر و فوتر با داده سروری (منوها کش‌شده) رندر می‌شوند؛
   محتوای هر صفحه (children) هم سمت سرور ساخته می‌شود.
   جزایر تعاملی فقط برای: گالری، افزودن به سبد، علاقه‌مندی،
   دیدگاه‌ها و چت (مطابق Phase 5.2).
   ================================================================ */

interface ShellProps {
  children: ReactNode;
  /** داده از قبل بارگذاری‌شده (مثلاً در صفحه خانه) */
  categories?: Category[];
  menus?: Record<string, MenuItem[]>;
  /** بدون قاب (صفحات تمام‌صفحه) */
  bare?: boolean;
}

export async function StorefrontShell({ children, categories, menus }: ShellProps) {
  /* منو/دسته‌بندی از کش سرور — TTL یک‌ساعته + ابطال با revalidateTag("menu") */
  const [cats, siteMenus] = await Promise.all([
    categories ? Promise.resolve(categories) : safe(getMenuCategories(), []),
    menus ? Promise.resolve(menus) : safe(getSiteMenus(), {}),
  ]);

  return (
    <div className="min-h-screen flex flex-col bg-neutral-body dark:bg-background">
      <Header categories={cats} />
      <main className="flex-1 w-full max-w-[1400px] mx-auto px-2.5 sm:px-4 py-4 sm:py-5">
        {children}
      </main>
      <Footer />
      <ClientOverlays initialMenus={siteMenus as Record<string, MenuItem[]>} />
    </div>
  );
}

async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}
