import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { hashPassword } from "@/lib/password";
import { withApi, logRouteError } from "@/lib/logger";

/** GET /api/admin/users — list with order count + total spend */
export const GET = withApi("/api/admin/users", async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();

    const users = await db.user.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { orders: true, comments: true } },
        ownedSeller: { select: { id: true, name: true, logo: true } },
      },
    });

    const orders = await db.order.findMany({ select: { userId: true, payable: true, status: true } });
    const spendMap = new Map<string, { spend: number; orders: number }>();
    for (const o of orders) {
      if (o.status === "cancelled") continue;
      const cur = spendMap.get(o.userId) || { spend: 0, orders: 0 };
      cur.spend += o.payable;
      cur.orders += 1;
      spendMap.set(o.userId, cur);
    }

    let list = users.map((u) => ({
      id: u.id,
      name: u.name || "بدون نام",
      phone: u.phone,
      email: u.email,
      role: u.role,
      blocked: u.blocked,
      walletBalance: u.walletBalance,
      loyaltyPoints: u.loyaltyPoints,
      xp: u.xp,
      spins: u.spins,
      seller: u.ownedSeller ? { id: u.ownedSeller.id, name: u.ownedSeller.name, logo: u.ownedSeller.logo } : null,
      ordersCount: spendMap.get(u.id)?.orders ?? 0,
      commentsCount: u._count.comments,
      totalSpend: spendMap.get(u.id)?.spend ?? 0,
      createdAt: u.createdAt.toISOString(),
    }));

    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (u) => u.name.includes(search) || u.phone.includes(search) || (u.email || "").toLowerCase().includes(q)
      );
    }

    return NextResponse.json({ users: list, total: list.length });
  } catch (e) {
    logRouteError("/api/admin/users", e);
    return NextResponse.json({ error: "خطا در دریافت کاربران" }, { status: 500 });
  }
});

/** PATCH /api/admin/users — ویرایش کامل کاربر (اطلاعات، نقش، کیف پول، امتیاز، وضعیت) */
export const PATCH = withApi("/api/admin/users", async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const { id, name, email, phone, role, blocked, password, walletDelta, pointsDelta } = body;
    if (!id) return NextResponse.json({ error: "شناسه کاربر الزامی است" }, { status: 400 });

    const user = await db.user.findUnique({ where: { id } });
    if (!user) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });

    const data: Record<string, unknown> = {};

    if (name !== undefined) {
      if (!String(name).trim()) return NextResponse.json({ error: "نام نمی‌تواند خالی باشد" }, { status: 400 });
      data.name = String(name).trim().slice(0, 60);
    }
    if (email !== undefined) {
      const e = String(email).trim();
      if (e && !/^\S+@\S+\.\S+$/.test(e)) return NextResponse.json({ error: "ایمیل معتبر نیست" }, { status: 400 });
      data.email = e || null;
    }
    if (phone !== undefined) {
      const p = String(phone).replace(/\D/g, "");
      if (!/^09\d{9}$/.test(p)) return NextResponse.json({ error: "شماره موبایل باید ۱۱ رقم و با ۰۹ شروع شود" }, { status: 400 });
      if (p !== user.phone) {
        const dup = await db.user.findUnique({ where: { phone: p } });
        if (dup) return NextResponse.json({ error: "این شماره موبایل متعلق به کاربر دیگری است" }, { status: 400 });
      }
      data.phone = p;
    }
    if (role !== undefined) {
      const r = String(role);
      if (!["user", "admin"].includes(r)) return NextResponse.json({ error: "نقش نامعتبر است" }, { status: 400 });
      if (user.role === "admin" && r !== "admin") {
        const admins = await db.user.count({ where: { role: "admin" } });
        if (admins <= 1) return NextResponse.json({ error: "حداقل یک مدیر باید باقی بماند" }, { status: 400 });
      }
      data.role = r;
    }
    if (blocked !== undefined) {
      if (id === admin.id && blocked) {
        return NextResponse.json({ error: "حساب خودتان را نمی‌توانید مسدود کنید" }, { status: 400 });
      }
      if (user.role === "admin" && blocked) {
        return NextResponse.json({ error: "حساب مدیر را ابتدا به کاربر عادی تغییر دهید" }, { status: 400 });
      }
      data.blocked = !!blocked;
    }
    if (password !== undefined && String(password).trim()) {
      if (String(password).length < 6) return NextResponse.json({ error: "رمز عبور حداقل ۶ کاراکتر است" }, { status: 400 });
      // ⚠️ امنیت: رمز عبور هرگز plaintext ذخیره نمی‌شود — Argon2id
      data.password = await hashPassword(String(password).trim());
    }
    if (walletDelta !== undefined && Number(walletDelta) !== 0) {
      const delta = Math.round(Number(walletDelta));
      const newBalance = user.walletBalance + delta;
      if (newBalance < 0) return NextResponse.json({ error: "موجودی نمی‌تواند منفی شود" }, { status: 400 });
      data.walletBalance = newBalance;
    }
    if (pointsDelta !== undefined && Number(pointsDelta) !== 0) {
      const delta = Math.round(Number(pointsDelta));
      const newPoints = user.loyaltyPoints + delta;
      if (newPoints < 0) return NextResponse.json({ error: "امتیاز نمی‌تواند منفی شود" }, { status: 400 });
      data.loyaltyPoints = newPoints;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "تغییری ارسال نشده است" }, { status: 400 });
    }

    await db.user.update({ where: { id }, data });

    // تراکنش کیف پول در صورت تغییر موجودی
    if (walletDelta !== undefined && Number(walletDelta) !== 0) {
      const delta = Math.round(Number(walletDelta));
      await db.walletTransaction.create({
        data: {
          userId: id,
          amount: delta,
          type: "admin",
          description: `${delta > 0 ? "افزایش" : "کاهش"} موجودی توسط مدیر ${admin.name || ""}`.trim(),
        },
      });
    }
    if (pointsDelta !== undefined && Number(pointsDelta) !== 0) {
      const delta = Math.round(Number(pointsDelta));
      await db.loyaltyTransaction.create({
        data: {
          userId: id,
          points: delta,
          type: "admin",
          description: `${delta > 0 ? "افزایش" : "کاهش"} امتیاز توسط مدیر`,
        },
      });
    }

    return NextResponse.json({ ok: true, message: "اطلاعات کاربر بروزرسانی شد" });
  } catch (e) {
    logRouteError("/api/admin/users", e);
    return NextResponse.json({ error: "خطا در ویرایش کاربر" }, { status: 500 });
  }
});

/** DELETE /api/admin/users?id= — refuses for admins and users with orders */
export const DELETE = withApi("/api/admin/users", async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return NextResponse.json({ error: "شناسه الزامی است" }, { status: 400 });
    if (id === admin.id) return NextResponse.json({ error: "حساب خودتان قابل حذف نیست" }, { status: 400 });

    const user = await db.user.findUnique({ where: { id } });
    if (!user) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    if (user.role === "admin") {
      return NextResponse.json({ error: "حساب‌های مدیر قابل حذف نیستند" }, { status: 400 });
    }

    const orders = await db.order.count({ where: { userId: id } });
    if (orders > 0) {
      return NextResponse.json({ error: "این کاربر سفارش ثبت کرده است و قابل حذف نیست" }, { status: 400 });
    }

    await db.comment.deleteMany({ where: { userId: id } });
    await db.address.deleteMany({ where: { userId: id } });
    await db.user.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/users", e);
    return NextResponse.json({ error: "خطا در حذف کاربر" }, { status: 500 });
  }
});
