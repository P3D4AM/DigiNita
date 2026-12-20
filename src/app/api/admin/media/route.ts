import { NextRequest, NextResponse } from "next/server";
import { writeFile, mkdir, unlink } from "fs/promises";
import path from "path";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { validateImageUpload, generateSafeFileName, MAX_UPLOAD_SIZE } from "@/lib/upload";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   کتابخانه تصاویر سایت و محصولات (ادمین)
   GET     → لیست + آمار (?search= &folder=)
   POST    → multipart (upload) | JSON { action: "add-url" }
   DELETE  ?id= → حذف (در صورت استفاده در محصول هشدار)
   ================================================================ */

const FOLDERS = ["products", "categories", "banners", "general"];

const UPLOAD_DIR = path.join(process.cwd(), "public", "uploads");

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
    logRouteError("/api/admin/media", e);
    return NextResponse.json({ error: "خطا در دریافت کتابخانه تصاویر" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const contentType = req.headers.get("content-type") || "";

    /* ---------- آپلود فایل (multipart) — اعتبارسنجی امن ----------
       Phase امنیتی:
       • به file.type مرورگر اعتماد نمی‌شود — محتوای واقعی با
         Magic Bytes تشخیص داده و با پسوند/MIME اعلامی تطبیق داده
         می‌شود.
       • SVG/XML رد می‌شود (محتوای فعال) تا sanitizer معتبر فراهم شود.
       • نام ذخیره تصادفی است (نام اصلی کاربر روی دیسک نمی‌رود).
       • فایل فقط پس از موفقیت ثبت DB معتبر است؛ در صورت خطای DB،
         فایل یتیم حذف می‌شود. */
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file") as File | null;
      const folder = String(form.get("folder") || "general");
      const title = String(form.get("title") || "");

      if (!file) return NextResponse.json({ error: "فایلی ارسال نشده است" }, { status: 400 });
      if (file.size > MAX_UPLOAD_SIZE) {
        return NextResponse.json({ error: "حجم فایل بیش از ۵ مگابایت است" }, { status: 400 });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const check = validateImageUpload({
        buffer,
        declaredMime: file.type,
        originalName: file.name,
        maxSize: MAX_UPLOAD_SIZE,
      });
      if (!check.ok) {
        return NextResponse.json({ error: check.error, code: "UPLOAD_REJECTED" }, { status: 400 });
      }

      const name = generateSafeFileName(check.ext!);
      const filePath = path.join(UPLOAD_DIR, name);

      try {
        await mkdir(UPLOAD_DIR, { recursive: true });
        await writeFile(filePath, buffer, { mode: 0o644 });
      } catch (e) {
        console.error("[media/upload] write failed", e);
        return NextResponse.json({ error: "ذخیره فایل ناموفق بود" }, { status: 500 });
      }

      let created;
      try {
        created = await db.mediaAsset.create({
          data: {
            url: `/uploads/${name}`,
            title: title.slice(0, 60) || file.name.replace(/\.[^.]+$/, "").slice(0, 60),
            folder: FOLDERS.includes(folder) ? folder : "general",
            size: Math.round(buffer.length / 1024),
          },
        });
      } catch (e) {
        /* مدیریت فایل یتیم: اگر ثبت DB شکست خورد، فایل حذف می‌شود */
        try {
          await unlink(filePath);
        } catch {}
        console.error("[media/upload] db insert failed", e);
        return NextResponse.json({ error: "ثبت فایل در کتابخانه ناموفق بود" }, { status: 500 });
      }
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
    logRouteError("/api/admin/media", e);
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
    logRouteError("/api/admin/media", e);
    return NextResponse.json({ error: "خطا در حذف" }, { status: 500 });
  }
}
