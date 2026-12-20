import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { revalidateMenus } from "@/lib/ssr/revalidate";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   مدیریت منوهای داینامیک (ادمین)
   GET    → همه آیتم‌ها + آمار
   POST   → menu-save | menu-toggle | menu-move | menu-quickadd
   DELETE ?id= → حذف آیتم
   ================================================================ */

const LOCATIONS = ["header", "footer-corp", "footer-help", "footer-guide", "mobile"];

function serializeMenu(m: any) {
  return {
    id: m.id,
    label: m.label,
    url: m.url,
    icon: m.icon,
    image: m.image,
    location: m.location,
    sortOrder: m.sortOrder,
    active: m.active,
    createdAt: m.createdAt instanceof Date ? m.createdAt.toISOString() : m.createdAt,
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const menus = await db.menu.findMany({
      orderBy: [{ location: "asc" }, { sortOrder: "asc" }],
    });
    return NextResponse.json({
      menus: menus.map(serializeMenu),
      stats: {
        total: menus.length,
        active: menus.filter((m) => m.active).length,
        header: menus.filter((m) => m.location === "header").length,
        footer: menus.filter((m) => m.location.startsWith("footer")).length,
        mobile: menus.filter((m) => m.location === "mobile").length,
      },
    });
  } catch (e) {
    logRouteError("/api/admin/menus", e);
    return NextResponse.json({ error: "خطا در دریافت منوها" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const { action } = body;

    /* ---------- ایجاد / ویرایش ---------- */
    if (action === "menu-save") {
      const { id, label, url, icon, image, location } = body;
      if (!label?.trim()) return NextResponse.json({ error: "عنوان منو الزامی است" }, { status: 400 });
      if (!url?.trim()) return NextResponse.json({ error: "مقصد منو الزامی است" }, { status: 400 });
      const loc = LOCATIONS.includes(location) ? location : "header";
      const img = typeof image === "string" && image.trim() ? image.trim().slice(0, 500) : null;

      if (id) {
        await db.menu.update({
          where: { id },
          data: {
            label: label.trim().slice(0, 60),
            url: url.trim().slice(0, 300),
            icon: icon?.trim() || null,
            image: img,
            location: loc,
          },
        });
        revalidateMenus();
    return NextResponse.json({ ok: true, message: "منو بروزرسانی شد" });
      }
      const max = await db.menu.aggregate({
        where: { location: loc },
        _max: { sortOrder: true },
      });
      const created = await db.menu.create({
        data: {
          label: label.trim().slice(0, 60),
          url: url.trim().slice(0, 300),
          icon: icon?.trim() || null,
          image: img,
          location: loc,
          sortOrder: (max._max.sortOrder ?? 0) + 1,
        },
      });
      revalidateMenus();
    return NextResponse.json({ ok: true, id: created.id, message: "منو اضافه شد" });
    }

    /* ---------- فعال/غیرفعال ---------- */
    if (action === "menu-toggle") {
      const { id } = body;
      const m = await db.menu.findUnique({ where: { id } });
      if (!m) return NextResponse.json({ error: "منو یافت نشد" }, { status: 404 });
      await db.menu.update({ where: { id }, data: { active: !m.active } });
      revalidateMenus();
    return NextResponse.json({ ok: true, message: m.active ? "منو مخفی شد" : "منو نمایش داده می‌شود" });
    }

    /* ---------- جابجایی بالا/پایین ---------- */
    if (action === "menu-move") {
      const { id, dir } = body; // dir = "up" | "down"
      const m = await db.menu.findUnique({ where: { id } });
      if (!m) return NextResponse.json({ error: "منو یافت نشد" }, { status: 404 });
      const siblings = await db.menu.findMany({
        where: { location: m.location },
        orderBy: { sortOrder: "asc" },
      });
      const idx = siblings.findIndex((s) => s.id === id);
      const swapIdx = dir === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= siblings.length) {
        revalidateMenus();
    return NextResponse.json({ ok: true, message: "جابجایی ممکن نیست" });
      }
      const a = siblings[idx];
      const b = siblings[swapIdx];
      await db.$transaction([
        db.menu.update({ where: { id: a.id }, data: { sortOrder: b.sortOrder } }),
        db.menu.update({ where: { id: b.id }, data: { sortOrder: a.sortOrder } }),
      ]);
      revalidateMenus();
    return NextResponse.json({ ok: true, message: "ترتیب منوها تغییر کرد" });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/menus", e);
    return NextResponse.json({ error: "خطا در پردازش" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });
    const m = await db.menu.findUnique({ where: { id } });
    if (!m) return NextResponse.json({ error: "منو یافت نشد" }, { status: 404 });
    await db.menu.delete({ where: { id } });
    revalidateMenus();
    return NextResponse.json({ ok: true, message: `منوی «${m.label}» حذف شد` });
  } catch (e) {
    logRouteError("/api/admin/menus", e);
    return NextResponse.json({ error: "خطا در حذف" }, { status: 500 });
  }
}
