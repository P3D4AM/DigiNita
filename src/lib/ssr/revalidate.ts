import { revalidateTag } from "next/cache";

/* Next 16 — revalidateTag(tag, profile)؛ پروفایل رشته‌ای مثل "max" فقط
   SWR است (تأخیر تا یک سال!). ابطال «فوری» = شیء { expire: 0 } */
const tag = (t: string) => revalidateTag(t, { expire: 0 });

/* ================================================================
   ابطال کش صفحات سروری (Phase 5.4)
   هر تغییری که داده فروشگاه را دست می‌زند، برچسب مربوطه را
   ابطال می‌کند تا صفحات SEO بلافاصله تازه شوند:
   مثال: tag("product:123")
   ================================================================ */

/** تغییر یک محصول (ایجاد/ویرایش/حذف/موجودی) */
export function revalidateProduct(id: string, categoryId?: string | null) {
  try {
    tag(`product:${id}`);
    tag("products");
    tag("home");
    if (categoryId) tag(`category:${categoryId}`);
  } catch {
    /* خارج از request context (مثل صف) — بی‌خطر */
  }
}

/** تغییر دسته‌بندی — منوی هدر هم دست می‌خورد */
export function revalidateCategory(id?: string) {
  try {
    tag("categories");
    tag("menu");
    tag("home");
    tag("products");
    if (id) tag(`category:${id}`);
  } catch {}
}

/** تغییر نوشته مجله */
export function revalidatePost(slug?: string) {
  try {
    tag("posts");
    if (slug) tag(`post:${slug}`);
  } catch {}
}

/** تغییر فروشنده (وضعیت/ویرایش/تأیید) */
export function revalidateSeller(slug?: string) {
  try {
    tag("products");
    if (slug) tag(`seller:${slug}`);
  } catch {}
}

/** تغییر منوها */
export function revalidateMenus() {
  try {
    tag("menu");
  } catch {}
}

/** تغییر چیدمان صفحه‌ساز / داده‌های خانه */
export function revalidateHome() {
  try {
    tag("home");
  } catch {}
}
