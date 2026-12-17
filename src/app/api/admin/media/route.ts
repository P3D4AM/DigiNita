import { NextRequest, NextResponse } from "next/server";
import { writeFile, unlink } from "fs/promises";
import path from "path";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";

/* ================================================================
   کتابخانه تصاویر سایت و محصولات (ادمین)
   GET     → لیست + آمار (?search= &folder=)
   POST    → multipart (upload) | JSON { action: "add-url" }
   DELETE  ?id= → حذف (در صورت استفاده در محصول هشدار)
   ================================================================ */

const FOLDERS = ["products", "categories", "banners", "general"];
const MAX_SIZE = 5 * 1024 * 1024; // 5MB
const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"];

function serializeMedia(m: any) {
  return {
    id: m.id,
    url: m.url,
    title: m.title,
    alt: m.alt,
    folder: m.folder,
    size: m.size,
    createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const folder = sp.get("folder") || "";

    const media = await db.mediaAsset.findMany({
      where: folder && FOLDERS.includes(folder) ? { folder } : undefined,
      orderBy: { createdAt: "desc" },
    });

    let list = media.map(serializeMedia);
    if (search) {
      list = list.filter(
        (m) => m.title.includes(search) || m.url.toLowerCase().includes(search.toLowerCase())
      );
    }

    const all = await db.mediaAsset.findMany();
    const products = await db.product.findMany({ select: { images: true } });
    const usedUrls = new Set<string>();
    for (const p of products) {
      try {
        for (const u of JSON.parse(p.images || "[]")) usedUrls.add(u);
      } catch {}
    }

    return NextResponse.json({
      media: list,
      stats: {
        total: all.length,
        products: all.filter((m) => m.folder === "products").length,
        categories: all.filter((m) => m.folder === "categories").length,
        banners: all.filter((m) => m.folder === "banners").length,
        general: all.filter((m) => m.folder === "general").length,
        usedCount: all.filter((m) => usedUrls.has(m.url)).length,
      },
    });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "خطا در دریافت کتابخانه تصاویر" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const contentType = req.headers.get("content-type") || "";

    /* ---------- آپلود فایل (multipart) ---------- */
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file") as File | null;
      const folder = String(form.get("folder") || "general");
      const title = String(form.get("title") || "");

      if (!file) return NextResponse.json({ error: "فایلی ارسال نشده است" }, { status: 400 });
      if (!ALLOWED.includes(file.type)) {
        return NextResponse.json({ error: "فرمت فایل مجاز نیست (JPG، PNG، WebP، GIF، SVG)" }, { status: 400 });
      }
      if (file.size > MAX_SIZE) {
        return NextResponse.json({ error: "حجم فایل بیش از ۵ مگابایت است" }, { status: 400 });
      }

      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "");
      const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const filePath = path.join(process.cwd(), "public", "uploads", name);
      const buffer = Buffer.from(await file.arrayBuffer());
      await writeFile(filePath, buffer);

      const created = await db.mediaAsset.create({
        data: {
          url: `/uploads/${name}`,
          title: title || file.name.replace(/\.[^.]+$/, "").slice(0, 60),
          folder: FOLDERS.includes(folder) ? folder : "general",
          size: Math.round(file.size / 1024),
        },
      });
      return NextResponse.json({ ok: true, media: serializeMedia(created), message: "تصویر آپلود شد" });
    }

    /* ---------- افزودن با URL ---------- */
    const body = await req.json();
    if (body.action === "add-url") {
      const { url, title, folder } = body;
      if (!url?.trim() || !/^https?:\/\/|^\/uploads\//.test(url.trim())) {
        return NextResponse.json({ error: "آدرس تصویر معتبر نیست (http/https)" }, { status: 400 });
      }
      const dup = await db.mediaAsset.findFirst({ where: { url: url.trim() } });
      if (dup) return NextResponse.json({ error: "این تصویر قبلاً در کتابخانه وجود دارد" }, { status: 400 });
      const created = await db.mediaAsset.create({
        data: {
          url: url.trim(),
          title: (title || "").trim().slice(0, 60) || "تصویر بدون عنوان",
          folder: FOLDERS.includes(folder) ? folder : "general",
        },
      });
      return NextResponse.json({ ok: true, media: serializeMedia(created), message: "تصویر به کتابخانه اضافه شد" });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "خطا در افزودن تصویر" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });
    const m = await db.mediaAsset.findUnique({ where: { id } });
    if (!m) return NextResponse.json({ error: "تصویر یافت نشد" }, { status: 404 });

    // بررسی استفاده در محصولات
    const products = await db.product.findMany({ select: { images: true } });
    const usedUrls = new Set<string>();
    for (const p of products) {
      try {
        for (const u of JSON.parse(p.images || "[]")) usedUrls.add(u);
      } catch {}
    }
    if (usedUrls.has(m.url)) {
      return NextResponse.json(
        { error: "این تصویر در محصولات استفاده شده است — ابتدا آن را از محصول حذف کنید" },
        { status: 400 }
      );
    }

    // اگر فایل محلی است، از دیسک هم پاک شود
    if (m.url.startsWith("/uploads/")) {
      try {
        await unlink(path.join(process.cwd(), "public", m.url));
      } catch {}
    }
    await db.mediaAsset.delete({ where: { id } });
    return NextResponse.json({ ok: true, message: "تصویر حذف شد" });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "خطا در حذف" }, { status: 500 });
  }
}
