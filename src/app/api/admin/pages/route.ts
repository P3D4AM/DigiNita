import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { revalidateHome } from "@/lib/ssr/revalidate";
import { SYSTEM_PAGES, SYSTEM_PAGE_MAP, isSystemSlug } from "@/components/digistore/builder/systemPages";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   صفحه‌ساز v2 (ادمین) — /api/admin/pages
   GET              ?slug=home → یک صفحه | بدون پارامتر → همه صفحات
   POST   { title, slug?, blocks?, status?, active? }     → ساخت صفحه جدید
   PUT    { id | slug, …فیلدها, reset? }                   → ذخیره (چیدمان/سئو/انتشار/بازنشانی)
   DELETE ?slug=                                           → حذف (home/sys = بازگشت به پیش‌فرض)
   قالب‌های سیستمی (sys-*) برای صفحه محصول/دسته/مجله/مقاله/فروشنده
   هستند: همیشه با پیش‌فرض seed می‌شوند و «حذف» = بازنشانی پیش‌فرض.
   ================================================================ */

const SLUG_RE = /^[a-z0-9\u0600-\u06FF][a-z0-9\u0600-\u06FF-]{1,63}$/;

function slugify(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[\s\u200c]+/g, "-")
    .replace(/[^a-z0-9\u0600-\u06FF-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** یکتاسازی slug — در صورت تکرار، -2، -3 … اضافه می‌شود */
async function uniqueSlug(base: string, exceptId?: string): Promise<string> {
  let slug = base;
  let i = 1;
  for (;;) {
    const dup = await db.page.findUnique({ where: { slug }, select: { id: true } });
    if (!dup || (exceptId && dup.id === exceptId)) return slug;
    i += 1;
    slug = `${base}-${i}`;
  }
}

function serialize(page: any) {
  let blocks: unknown = [];
  try {
    blocks = JSON.parse(page.blocks);
  } catch {
    blocks = [];
  }
  const sys = SYSTEM_PAGE_MAP[page.slug];
  return {
    id: page.id,
    slug: page.slug,
    title: page.title,
    blocks,
    active: page.active,
    status: page.status,
    seoTitle: page.seoTitle,
    seoDescription: page.seoDescription,
    focusKeyword: page.focusKeyword,
    updatedAt: page.updatedAt.toISOString(),
    system: Boolean(sys),
    pathHint: sys?.pathHint || null,
    description: sys?.description || null,
  };
}

/** ساخت قالب‌های سیستمی گم‌شده با چیدمان پیش‌فرض (idempotent) */
async function ensureSystemPages() {
  for (const def of SYSTEM_PAGES) {
    const exists = await db.page.findUnique({ where: { slug: def.slug }, select: { id: true } });
    if (exists) continue;
    await db.page.create({
      data: {
        slug: def.slug,
        title: def.title,
        blocks: JSON.stringify(def.buildDefault()),
        status: "published",
        active: true,
      },
    });
  }
}

/* ---------------- GET ---------------- */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    /* قالب‌های سیستمی گم‌شده را با پیش‌فرض بساز */
    await ensureSystemPages();

    const slug = req.nextUrl.searchParams.get("slug");
    if (slug) {
      const page = await db.page.findUnique({ where: { slug } });
      return NextResponse.json({ page: page ? serialize(page) : null });
    }
    const pages = await db.page.findMany({ orderBy: { updatedAt: "desc" } });
    return NextResponse.json({ pages: pages.map(serialize) });
  } catch (e) {
    logRouteError("/api/admin/pages", e);
    return NextResponse.json({ error: "خطا در دریافت صفحات" }, { status: 500 });
  }
}

/* ---------------- POST — ساخت صفحه ---------------- */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const { title, slug, blocks, status, active } = await req.json();
    if (!title || !String(title).trim()) {
      return NextResponse.json({ error: "عنوان صفحه الزامی است" }, { status: 400 });
    }
    const base = slugify(String(slug || title));
    if (!SLUG_RE.test(base)) {
      return NextResponse.json(
        { error: "نامک (slug) معتبر نیست — فقط حروف لاتین کوچک/فارسی، عدد و خط تیره" },
        { status: 400 },
      );
    }
    /* نام‌های رزروشده قالب‌های سیستمی */
    if (isSystemSlug(base) || base.startsWith("sys-")) {
      return NextResponse.json({ error: "این نامک برای قالب سیستمی رزرو شده است" }, { status: 400 });
    }
    const finalSlug = await uniqueSlug(base);
    const page = await db.page.create({
      data: {
        slug: finalSlug,
        title: String(title).trim().slice(0, 120),
        blocks: JSON.stringify(blocks ?? { version: 2, sections: [] }),
        status: status === "draft" ? "draft" : "published",
        active: active !== false,
      },
    });
    return NextResponse.json({ ok: true, page: serialize(page), message: "صفحه ساخته شد" });
  } catch (e) {
    logRouteError("/api/admin/pages", e);
    return NextResponse.json({ error: "خطا در ساخت صفحه" }, { status: 500 });
  }
}

/* ---------------- PUT — ذخیره ---------------- */
export async function PUT(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const body = await req.json();
    const { id, slug, title, blocks, active, status, seoTitle, seoDescription, focusKeyword, reset } = body;

    const page = id
      ? await db.page.findUnique({ where: { id } })
      : slug
        ? await db.page.findUnique({ where: { slug } })
        : null;
    if (!page) return NextResponse.json({ error: "صفحه پیدا نشد" }, { status: 404 });

    /* بازنشانی به چیدمان پیش‌فرض — خانه (v1 مهاجرت‌شده) یا قالب سیستمی */
    if (reset) {
      const sysDef = SYSTEM_PAGE_MAP[page.slug];
      if (sysDef) {
        const updated = await db.page.update({
          where: { id: page.id },
          data: { blocks: JSON.stringify(sysDef.buildDefault()), active: true, status: "published" },
        });
        return NextResponse.json({ ok: true, page: serialize(updated), message: "قالب به پیش‌فرض بازگشت" });
      }
      if (page.slug === "home") {
        await db.page.delete({ where: { id: page.id } });
        revalidateHome();
        return NextResponse.json({ ok: true, page: null, message: "خانه به چیدمان پیش‌فرض بازگشت" });
      }
      return NextResponse.json({ error: "بازنشانی فقط برای خانه و قالب‌های سیستمی معتبر است" }, { status: 400 });
    }

    const data: Record<string, unknown> = {};
    if (title !== undefined) data.title = String(title).trim().slice(0, 120) || page.title;
    if (blocks !== undefined) data.blocks = JSON.stringify(blocks);
    if (active !== undefined) data.active = Boolean(active);
    if (status !== undefined) data.status = status === "draft" ? "draft" : "published";
    if (seoTitle !== undefined) data.seoTitle = String(seoTitle || "").slice(0, 120) || null;
    if (focusKeyword !== undefined) data.focusKeyword = String(focusKeyword || "").slice(0, 120) || null;
    if (seoDescription !== undefined) data.seoDescription = String(seoDescription || "").slice(0, 320) || null;

    const updated = await db.page.update({ where: { id: page.id }, data });

    /* خانه SSR کش می‌شود — ابطال فوری */
    if (page.slug === "home") revalidateHome();

    return NextResponse.json({ ok: true, page: serialize(updated), message: "ذخیره شد" });
  } catch (e) {
    logRouteError("/api/admin/pages", e);
    return NextResponse.json({ error: "خطا در ذخیره صفحه" }, { status: 500 });
  }
}

/* ---------------- DELETE ---------------- */
export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const slug = req.nextUrl.searchParams.get("slug");
    if (!slug) return NextResponse.json({ error: "slug الزامی است" }, { status: 400 });
    const page = await db.page.findUnique({ where: { slug } });
    if (!page) return NextResponse.json({ error: "صفحه پیدا نشد" }, { status: 404 });

    /* قالب سیستمی حذف نمی‌شود — به پیش‌فرض بازمی‌گردد */
    const sysDef = SYSTEM_PAGE_MAP[slug];
    if (sysDef) {
      const updated = await db.page.update({
        where: { id: page.id },
        data: { blocks: JSON.stringify(sysDef.buildDefault()), active: true, status: "published" },
      });
      return NextResponse.json({ ok: true, page: serialize(updated), message: `قالب «${sysDef.title}» به پیش‌فرض بازگشت` });
    }

    await db.page.delete({ where: { id: page.id } });
    if (slug === "home") revalidateHome();
    return NextResponse.json({
      ok: true,
      message: slug === "home" ? "خانه به چیدمان پیش‌فرض بازگشت" : "صفحه حذف شد",
    });
  } catch (e) {
    logRouteError("/api/admin/pages", e);
    return NextResponse.json({ error: "خطا در حذف صفحه" }, { status: 500 });
  }
}
