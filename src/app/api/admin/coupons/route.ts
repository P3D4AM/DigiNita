import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { logRouteError } from "@/lib/logger";

/**
 * /api/admin/coupons — discount code management module
 *  GET    list all coupons (with usage stats)
 *  POST   { code, title, type, value, minAmount, maxDiscount, usageLimit, active, expiresAt }
 *  PATCH  { id, ...fields } or { id, toggleActive: true }
 *  DELETE ?id=
 */
export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const coupons = await db.coupon.findMany({ orderBy: { createdAt: "desc" } });
    const now = new Date();
    return Response.json({
      coupons: coupons.map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
        type: c.type,
        value: c.value,
        minAmount: c.minAmount,
        maxDiscount: c.maxDiscount,
        usageLimit: c.usageLimit,
        usedCount: c.usedCount,
        active: c.active && (!c.expiresAt || c.expiresAt > now),
        expired: !!c.expiresAt && c.expiresAt <= now,
        expiresAt: c.expiresAt?.toISOString() || null,
        createdAt: c.createdAt.toISOString(),
      })),
      stats: {
        total: coupons.length,
        active: coupons.filter((c) => c.active && (!c.expiresAt || c.expiresAt > now)).length,
        totalUses: coupons.reduce((s, c) => s + c.usedCount, 0),
      },
    });
  } catch (e) {
    logRouteError("/api/admin/coupons", e);
    return Response.json({ error: "خطا در دریافت کدهای تخفیف" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const { code, title, type, value, minAmount, maxDiscount, usageLimit, active, expiresAt } = await req.json();
    const normalized = String(code || "").trim().toUpperCase();
    if (!normalized || !title?.trim()) {
      return Response.json({ error: "کد و عنوان الزامی است" }, { status: 400 });
    }
    if (!["percent", "amount"].includes(type)) {
      return Response.json({ error: "نوع کد نامعتبر است" }, { status: 400 });
    }
    const val = Number(value);
    if (!val || val <= 0 || (type === "percent" && val > 100)) {
      return Response.json({ error: "مقدار کد نامعتبر است" }, { status: 400 });
    }
    const exists = await db.coupon.findUnique({ where: { code: normalized } });
    if (exists) return Response.json({ error: "این کد قبلاً ثبت شده است" }, { status: 400 });

    const coupon = await db.coupon.create({
      data: {
        code: normalized,
        title: title.trim(),
        type,
        value: val,
        minAmount: Math.max(0, Number(minAmount) || 0),
        maxDiscount: Math.max(0, Number(maxDiscount) || 0),
        usageLimit: Math.max(0, Number(usageLimit) || 0),
        active: active !== false,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      },
    });
    return Response.json({ coupon });
  } catch (e) {
    logRouteError("/api/admin/coupons", e);
    return Response.json({ error: "ایجاد کد تخفیف ناموفق بود" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const { id, toggleActive, ...fields } = await req.json();
    if (!id) return Response.json({ error: "شناسه کد لازم است" }, { status: 400 });

    const current = await db.coupon.findUnique({ where: { id } });
    if (!current) return Response.json({ error: "کد یافت نشد" }, { status: 404 });

    const data: any = {};
    if (toggleActive) {
      data.active = !current.active;
    } else {
      if (fields.title?.trim()) data.title = fields.title.trim();
      if (fields.type && ["percent", "amount"].includes(fields.type)) data.type = fields.type;
      if (fields.value != null && Number(fields.value) > 0) data.value = Number(fields.value);
      if (fields.minAmount != null) data.minAmount = Math.max(0, Number(fields.minAmount) || 0);
      if (fields.maxDiscount != null) data.maxDiscount = Math.max(0, Number(fields.maxDiscount) || 0);
      if (fields.usageLimit != null) data.usageLimit = Math.max(0, Number(fields.usageLimit) || 0);
      if (fields.active != null) data.active = !!fields.active;
      if (fields.expiresAt !== undefined) {
        data.expiresAt = fields.expiresAt ? new Date(fields.expiresAt) : null;
      }
    }

    const coupon = await db.coupon.update({ where: { id }, data });
    return Response.json({ coupon });
  } catch (e) {
    logRouteError("/api/admin/coupons", e);
    return Response.json({ error: "ویرایش کد تخفیف ناموفق بود" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();
  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return Response.json({ error: "شناسه کد لازم است" }, { status: 400 });
    await db.coupon.delete({ where: { id } });
    return Response.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/coupons", e);
    return Response.json({ error: "حذف کد تخفیف ناموفق بود" }, { status: 500 });
  }
}
