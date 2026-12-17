/* ================================================================
   صفحه‌ساز v2 — قالب صفحات سیستمی
   صفحات پویای سایت (محصول/دسته/مجله/مقاله/فروشنده) هم مثل خانه
   قابل ویرایش‌اند: هر کدام یک Page با slug رزروشده (sys-*) دارند.
   محتوای اصلی صفحه از طریق ویجت‌های «هسته» (core-*) درج می‌شود؛
   ادمین می‌تواند سکشن‌ها را کم/زیاد کند، هسته‌ها را جابه‌جا یا حذف
   کند و هر ویجت دیگری بالای/زیر آن‌ها اضافه کند.
   اگر رکورد نباشد یا غیرفعال/پیش‌نویس باشد → چیدمان پیش‌فرض کد.
   ================================================================ */
import type { PageDoc } from "./types";
import { makeColumn, makeSection, makeWidget } from "./types";

export interface SystemPageDef {
  slug: string;          /* sys-product | sys-category | sys-blog | sys-post | sys-seller */
  title: string;
  description: string;
  /** مسیری که این قالب روی آن اعمال می‌شود */
  pathHint: string;
  /** لینک نمونه برای پیش‌نمایش زنده */
  sampleHref: string;
  buildDefault: () => PageDoc;
}

const W = (type: string, props: Record<string, any> = {}) =>
  makeWidget(type, props, {});

/* ---------------- پیش‌فرض قالب صفحه محصول ---------------- */
const productDefault = (): PageDoc => ({
  version: 2,
  sections: [
    makeSection(
      [makeColumn(12, [W("core-product-hero")])],
      { padding: "0px", margin: "0px 0px 20px 0px" },
    ),
    makeSection([makeColumn(12, [W("core-product-tabs")])], { margin: "0px 0px 20px 0px" }),
    makeSection([makeColumn(12, [W("core-product-related")])], {}),
  ],
});

/* ---------------- پیش‌فرض قالب صفحه دسته/فروشگاه ---------------- */
const categoryDefault = (): PageDoc => ({
  version: 2,
  sections: [makeSection([makeColumn(12, [W("core-category-listing")])], { padding: "0px" })],
});

/* ---------------- پیش‌فرض قالب مجله ---------------- */
const blogDefault = (): PageDoc => ({
  version: 2,
  sections: [makeSection([makeColumn(12, [W("core-blog-listing")])], { padding: "0px" })],
});

/* ---------------- پیش‌فرض قالب صفحه مقاله ---------------- */
const postDefault = (): PageDoc => ({
  version: 2,
  sections: [
    makeSection(
      [
        makeColumn(8, [W("core-post-content"), W("core-post-comments")]),
        makeColumn(4, [W("core-post-related")]),
      ],
      { padding: "0px" },
    ),
  ],
});

/* ---------------- پیش‌فرض قالب صفحه فروشنده ---------------- */
const sellerDefault = (): PageDoc => ({
  version: 2,
  sections: [
    makeSection([makeColumn(12, [W("core-seller-profile")])], { padding: "0px", margin: "0px 0px 20px 0px" }),
    makeSection([makeColumn(12, [W("core-seller-products")])], { padding: "0px" }),
  ],
});

export const SYSTEM_PAGES: SystemPageDef[] = [
  {
    slug: "sys-product",
    title: "قالب صفحه محصول",
    description: "چیدمان صفحه هر کالا — گالری، جعبه خرید، تب‌ها و مشابه‌ها",
    pathHint: "/product/[id]",
    sampleHref: "/product",
    buildDefault: productDefault,
  },
  {
    slug: "sys-category",
    title: "قالب فروشگاه / دسته‌بندی",
    description: "چیدمان لیست کالاها و همه دسته‌ها با فیلترها",
    pathHint: "/category/[id]",
    sampleHref: "/category/bestseller",
    buildDefault: categoryDefault,
  },
  {
    slug: "sys-blog",
    title: "قالب مجله",
    description: "چیدمان فهرست مطالب مجله با فیلتر دسته و جستجو",
    pathHint: "/blog",
    sampleHref: "/blog",
    buildDefault: blogDefault,
  },
  {
    slug: "sys-post",
    title: "قالب صفحه مقاله",
    description: "چیدمان هر مطلب مجله — بدنه، دیدگاه‌ها و مطالب مرتبط",
    pathHint: "/post/[slug]",
    sampleHref: "/blog",
    buildDefault: postDefault,
  },
  {
    slug: "sys-seller",
    title: "قالب صفحه فروشنده",
    description: "چیدمان پروفایل هر فروشنده و کالاهایش",
    pathHint: "/seller/[slug]",
    sampleHref: "/sellers",
    buildDefault: sellerDefault,
  },
];

export const SYSTEM_PAGE_MAP: Record<string, SystemPageDef> = Object.fromEntries(
  SYSTEM_PAGES.map((p) => [p.slug, p]),
);

export function isSystemSlug(slug: string): boolean {
  return slug in SYSTEM_PAGE_MAP;
}
