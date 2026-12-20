import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { notifyReturnStatus } from "@/lib/notify";
import { formatPrice } from "@/lib/persian";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   مدیریت مرجوعی‌ها (ادمین)
   GET   → آمار + لیست (فیلتر وضعیت + جستجو + صفحه‌بندی)
   PATCH → تغییر وضعیت + بازپرداخت (refunded → واریز به کیف پول)
   ================================================================ */

const RETURN_STATUSES = [
  "pending", "approved", "pickup_scheduled", "picked_up", "inspecting", "refunded", "rejected", "cancelled",
] as const;

const STATUS_LABELS: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأیید شد",
  pickup_scheduled: "پیک دریافت شد",
  picked_up: "کالا دریافت شد",
  inspecting: "در حال بررسی",
  refunded: "بازپرداخت شد",
  rejected: "رد شد",
  cancelled: "لغو شد",
};

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const status = sp.get("status") || "";
    const search = (sp.get("search") || "").trim();
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const perPage = Math.min(50, Math.max(5, Number(sp.get("perPage")) || 10));

    const all = await db.returnRequest.findMany({
      orderBy: { createdAt: "desc" },
    });
    const users = await db.user.findMany({
      where: { id: { in: all.map((r) => r.userId) } },
      select: { id: true, name: true, phone: true },
    });
    const uMap = new Map(users.map((u) => [u.id, u]));

    let list = all.map((r) => {
      const u = uMap.get(r.userId);
      const items = JSON.parse(r.items || "[]");
      return {
        id: r.id,
        shortId: r.id.slice(-8),
        userId: r.userId,
        userName: u?.name || "کاربر حذف‌شده",
        userPhone: u?.phone || "",
        orderId: r.orderId,
        orderShortId: r.orderId.slice(-8),
        items,
        itemCount: items.reduce((s: number, i: any) => s + i.qty, 0),
        reason: r.reason,
        description: r.description,
        refundMethod: r.refundMethod,
        status: r.status,
        refundAmount: r.refundAmount,
        adminNote: r.adminNote,
        createdAt: r.createdAt.toISOString(),
      };
    });

    if (status) list = list.filter((r) => r.status === status);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (r) =>
          r.userName.includes(search) ||
          r.userPhone.includes(search) ||
          r.orderShortId.toLowerCase().includes(q) ||
          r.shortId.toLowerCase().includes(q)
      );
    }

    const statusCounts: Record<string, number> = { all: all.length };
    for (const s of RETURN_STATUSES) statusCounts[s] = all.filter((r) => r.status === s).length;

    const totalRefunded = all.filter((r) => r.status === "refunded").reduce((s, r) => s + r.refundAmount, 0);

    return NextResponse.json({
      returns: list.slice((page - 1) * perPage, page * perPage),
      total: list.length,
      page,
      perPage,
      pages: Math.ceil(list.length / perPage) || 1,
      statusCounts,
      stats: {
        total: all.length,
        pending: statusCounts.pending,
        active: all.filter((r) => ["approved", "pickup_scheduled", "picked_up", "inspecting"].includes(r.status)).length,
        refunded: statusCounts.refunded,
        totalRefunded,
      },
    });
  } catch (e) {
    logRouteError("/api/admin/returns", e);
    return NextResponse.json({ error: "خطا در دریافت مرجوعی‌ها" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const { id, status, adminNote, refundAmount } = await req.json();
    if (!id || !status) return NextResponse.json({ error: "شناسه و وضعیت الزامی است" }, { status: 400 });
    if (!RETURN_STATUSES.includes(status)) return NextResponse.json({ error: "وضعیت نامعتبر است" }, { status: 400 });

    const rr = await db.returnRequest.findUnique({ where: { id } });
    if (!rr) return NextResponse.json({ error: "درخواست مرجوعی یافت نشد" }, { status: 404 });

    let amount = rr.refundAmount;
    if (typeof refundAmount === "number" && refundAmount > 0) amount = Math.floor(refundAmount);

    const updated = await db.returnRequest.update({
      where: { id },
      data: {
        status,
        adminNote: adminNote !== undefined ? adminNote : rr.adminNote,
        refundAmount: amount,
      },
    });

    /* ===== بازپرداخت واقعی: واریز به کیف پول کاربر (دفتر کل Phase 2.5) ===== */
    if (status === "refunded" && rr.status !== "refunded") {
      const { creditWallet } = await import("@/lib/wallet");
      const result = await creditWallet(db, rr.userId, {
        amount,
        type: "refund",
        description: `بازگشت وجه مرجوعی سفارش ${rr.orderId.slice(-8)}`,
        referenceType: "return",
        referenceId: rr.id,
        orderId: rr.orderId,
      });
      void result;
      const user = await db.user.findUnique({ where: { id: rr.userId } });
      // اعلان سه‌کاناله بازپرداخت (اعلان زنده + پیامک + ایمیل)
      if (user) {
        const target = { id: user.id, phone: user.phone, email: user.email, name: user.name };
        notifyReturnStatus(target, rr.id, "refunded", amount).catch(() => {});
      }
    } else {
      const user = await db.user.findUnique({ where: { id: rr.userId } });
      if (user) {
        notifyReturnStatus(
          { id: user.id, phone: user.phone, email: user.email, name: user.name },
          rr.id,
          status,
          status === "refunded" ? amount : undefined
        ).catch(() => {});
      }
    }

    return NextResponse.json({
      ok: true,
      status: updated.status,
      refundedAmount: status === "refunded" ? amount : undefined,
      message: status === "refunded"
        ? `بازپرداخت ${formatPrice(amount)} تومان به کیف پول کاربر واریز شد`
        : `وضعیت به «${STATUS_LABELS[status]}» تغییر کرد`,
    });
  } catch (e) {
    logRouteError("/api/admin/returns", e);
    return NextResponse.json({ error: "خطا در بروزرسانی مرجوعی" }, { status: 500 });
  }
}
