import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { htmlToText } from "@/lib/seo-analyzer";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   ماژول سئو (سبک Yoast) — سمت ادمین
   GET  → تنظیمات سراسری + محتواهای قابل تحلیل + آمار فنی
   POST → ذخیره تنظیمات سراسری (Setting key="seo")
   PUT  → ذخیره فیلدهای سئو/کلیدواژه یک محتوا (post|product|page)
   ================================================================ */

interface SeoSettings {
  separator: string;
  homeTitle: string;
  homeDescription: string;
  ogImage: string;
  googleVerification: string;
  bingVerification: string;
  yandexVerification: string;
  titleTemplate: string;
}

const DEFAULT_SETTINGS: SeoSettings = {
  separator: "|",
  homeTitle: "",
  homeDescription: "",
  ogImage: "/og-image.jpg",
  googleVerification: "",
  bingVerification: "",
  yandexVerification: "",
  titleTemplate: "%s | دیجی‌استور",
};

function parseSettings(raw: string | null): SeoSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** متن سند صفحه‌ساز v2 — استخراج همه متن‌ها از ویجت‌ها */
function pageDocText(blocks: string): string {
  try {
    const doc = JSON.parse(blocks);
    const out: string[] = [];
    const walk = (node: any) => {
      if (!node || typeof node !== "object") return;
      if (node.type === "widget" && node.props) {
        const p = node.props;
        for (const key of ["text", "title", "subtitle", "content", "description", "body"]) {
          if (typeof p[key] === "string" && p[key].trim()) out.push(p[key]);
        }
        if (Array.isArray(p.items)) {
          for (const it of p.items) {
            if (it && typeof it === "object") {
              for (const key of ["title", "text", "subtitle", "description"]) {
                if (typeof it[key] === "string" && it[key].trim()) out.push(it[key]);
              }
            }
          }
        }
      }
      if (Array.isArray(node.children)) node.children.forEach(walk);
      if (node.columns) Object.values(node.columns).forEach((col: any) => Array.isArray(col) && col.forEach(walk));
    };
    if (Array.isArray(doc)) doc.forEach(walk);
    else if (doc && Array.isArray(doc.sections)) doc.sections.forEach(walk);
    return out.join("\n\n");
  } catch {
    return "";
  }
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const [settingRow, posts, products, pages] = await Promise.all([
      db.setting.findUnique({ where: { key: "seo" } }),
      db.post.findMany({
        select: { id: true, title: true, slug: true, excerpt: true, content: true, seoTitle: true, seoDescription: true, focusKeyword: true, status: true, views: true },
        orderBy: { createdAt: "desc" },
      }),
      db.product.findMany({
        select: { id: true, title: true, description: true, metaTitle: true, metaDescription: true, focusKeyword: true, stock: true, images: true },
        orderBy: { createdAt: "desc" },
      }),
      db.page.findMany({
        where: { slug: { not: { startsWith: "sys-" } } },
        select: { slug: true, title: true, blocks: true, seoTitle: true, seoDescription: true, focusKeyword: true, status: true, active: true },
        orderBy: { updatedAt: "desc" },
      }),
    ]);

    /* آمار فنی برای تب وضعیت */
    const [catCount, sellerCount, mediaCount, mediaNoAlt] = await Promise.all([
      db.category.count(),
      db.seller.count({ where: { active: true } }),
      db.mediaAsset.count(),
      db.mediaAsset.count({ where: { OR: [{ alt: null }, { alt: "" }] } }),
    ]);

    const serializePost = (p: any) => ({
      type: "post" as const,
      id: p.id,
      title: p.title,
      slug: p.slug,
      content: htmlToText(p.content || "").slice(0, 12000),
      excerpt: p.excerpt || "",
      seoTitle: p.seoTitle || "",
      seoDescription: p.seoDescription || "",
      focusKeyword: p.focusKeyword || "",
      status: p.status,
    });
    const serializeProduct = (p: any) => ({
      type: "product" as const,
      id: p.id,
      title: p.title,
      slug: p.id,
      content: htmlToText(p.description || "").slice(0, 12000),
      seoTitle: p.metaTitle || "",
      seoDescription: p.metaDescription || "",
      focusKeyword: p.focusKeyword || "",
      status: "published",
    });
    const serializePage = (p: any) => ({
      type: "page" as const,
      id: p.slug,
      title: p.title,
      slug: p.slug,
      content: pageDocText(p.blocks).slice(0, 12000),
      seoTitle: p.seoTitle || "",
      seoDescription: p.seoDescription || "",
      focusKeyword: p.focusKeyword || "",
      status: p.active && p.status === "published" ? "published" : "draft",
    });

    return NextResponse.json({
      settings: parseSettings(settingRow?.value ?? null),
      posts: posts.map(serializePost),
      products: products.map(serializeProduct),
      pages: pages.map(serializePage),
      tech: {
        categories: catCount,
        sellers: sellerCount,
        media: mediaCount,
        mediaNoAlt,
        postsNoKeyword: posts.filter((p) => !p.focusKeyword).length,
        postsNoSeoDesc: posts.filter((p) => !p.seoDescription && !p.excerpt).length,
        productsNoMeta: products.filter((p) => !p.metaTitle || !p.metaDescription).length,
        productsNoKeyword: products.filter((p) => !p.focusKeyword).length,
      },
    });
  } catch (e) {
    logRouteError("/api/admin/seo", e);
    return NextResponse.json({ error: "خطا در دریافت داده‌های سئو" }, { status: 500 });
  }
}

/* ---------- ذخیره تنظیمات سراسری ---------- */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const body = await req.json();
    const s = parseSettings(null);
    const next: SeoSettings = {
      separator: String(body.separator || s.separator).slice(0, 5),
      homeTitle: String(body.homeTitle || "").slice(0, 120),
      homeDescription: String(body.homeDescription || "").slice(0, 320),
      ogImage: String(body.ogImage || s.ogImage).slice(0, 500),
      googleVerification: String(body.googleVerification || "").slice(0, 120),
      bingVerification: String(body.bingVerification || "").slice(0, 120),
      yandexVerification: String(body.yandexVerification || "").slice(0, 120),
      titleTemplate: String(body.titleTemplate || s.titleTemplate).slice(0, 120),
    };
    await db.setting.upsert({
      where: { key: "seo" },
      update: { value: JSON.stringify(next) },
      create: { key: "seo", value: JSON.stringify(next) },
    });
    return NextResponse.json({ ok: true, message: "تنظیمات سئو ذخیره شد" });
  } catch (e) {
    logRouteError("/api/admin/seo", e);
    return NextResponse.json({ error: "خطا در ذخیره تنظیمات" }, { status: 500 });
  }
}

/* ---------- ذخیره فیلدهای سئو یک محتوا ---------- */
export async function PUT(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const body = await req.json();
    const { type, id, focusKeyword, seoTitle, seoDescription } = body;
    const kw = String(focusKeyword || "").trim().slice(0, 120) || null;
    const st = String(seoTitle || "").trim().slice(0, 180) || null;
    const sd = String(seoDescription || "").trim().slice(0, 320) || null;

    if (type === "post") {
      const p = await db.post.update({ where: { id }, data: { focusKeyword: kw, seoTitle: st, seoDescription: sd } });
      return NextResponse.json({ ok: true, message: `سئوی «${p.title}» ذخیره شد` });
    }
    if (type === "product") {
      const p = await db.product.update({ where: { id }, data: { focusKeyword: kw, metaTitle: st, metaDescription: sd } });
      return NextResponse.json({ ok: true, message: `سئوی «${p.title}» ذخیره شد` });
    }
    if (type === "page") {
      const p = await db.page.update({ where: { slug: id }, data: { focusKeyword: kw, seoTitle: st, seoDescription: sd } });
      return NextResponse.json({ ok: true, message: `سئوی صفحه «${p.title}» ذخیره شد` });
    }
    return NextResponse.json({ error: "نوع محتوا نامعتبر است" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/seo", e);
    return NextResponse.json({ error: "خطا در ذخیره سئوی محتوا" }, { status: 500 });
  }
}
