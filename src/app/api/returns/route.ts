import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { pushNotification } from "@/lib/notify";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   سیستم مرجوعی سفارش — سمت کاربر (هویت فقط از JWT — Phase 1.6)
   GET  → درخواست‌های مرجوعی «خودِ» کاربر توکن‌دار
   POST → ثبت درخواست مرجوعی جدید (باید سفارش delivered باشد)
   ================================================================ */

export const RETURN_REASONS: Record<string, string> = {
  damaged: "کالا هنگام ارسال آسیب دیده است",
  wrong_item: "کالای ارسال‌شده متفاوت از سفارش است",
  defective: "کالا معیوب / کار نمی‌کند",
  not_as_described: "مغایرت کالا با توضیحات سایت",
  changed_mind: "منصرف شدم (بدون استفاده، باز نشده)",
  late_delivery: "ارسال دیرتر از زمان تعیین‌شده",
};

function serialize(r: any) {
  return {
    id: r.id,
    orderId: r.orderId,
    orderShortId: r.orderId.slice(-8),
    items: JSON.parse(r.items || "[]"),
    reason: r.reason,
    description: r.description,
    refundMethod: r.refundMethod,
    status: r.status,
    refundAmount: r.refundAmount,
    adminNote: r.adminNote,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt?.toISOString(),
  };
}

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const mismatch = identityMismatch(auth.user, req.nextUrl.searchParams.get("userId"));
    if (mismatch) return mismatch;

    const returns = await db.returnRequest.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ returns: returns.map(serialize) });
  } catch (e) {
    logRouteError("/api/returns", e);
    return NextResponse.json({ returns: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const { userId: clientUserId, orderId, items, reason, description, refundMethod } = await req.json();
    const mismatch = identityMismatch(auth.user, clientUserId);
    if (mismatch) return mismatch;

    if (!orderId || !items?.length || !reason) {
      return NextResponse.json({ error: "اطلاعات درخواست ناقص است" }, { status: 400 });
    }
    if (!RETURN_REASONS[reason]) {
      return NextResponse.json({ error: "دلیل مرجوعی نامعتبر است" }, { status: 400 });
    }

    const order = await db.order.findFirst({
      where: { id: orderId, userId },
      include: { orderItems: true }, // اقلام نرمال (Phase 4.4)
    });
    if (!order) return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 });
    if (order.status !== "delivered") {
      return NextResponse.json(
        { error: "فقط سفارش‌های تحویل‌شده قابل مرجوع کردن هستند" },
        { status: 400 }
      );
    }

    // ۷ روز فرصت مرجوعی از زمان ثبت سفارش
    const daysSince = (Date.now() - order.createdAt.getTime()) / 86400000;
    if (daysSince > 7) {
      return NextResponse.json(
        { error: "مهلت ۷ روزه مرجوعی این سفارش به پایان رسیده است" },
        { status: 400 }
      );
    }

    // جلوگیری از مرجوعی تکراری برای یک سفارش در حال بررسی
    const existing = await db.returnRequest.findFirst({
      where: { orderId, userId, status: { in: ["pending", "approved", "pickup_scheduled", "picked_up", "inspecting"] } },
    });
    if (existing) {
      return NextResponse.json(
        { error: "برای این سفارش درخواست مرجوعی در جریان دارید" },
        { status: 400 }
      );
    }

    // اعتبارسنجی اقلام درخواستی در برابر اقلام سفارش (نرمال)
    const orderItems: any[] = order.orderItems?.length
      ? order.orderItems
      : (() => { try { return JSON.parse(order.items || "[]"); } catch { return []; } })();
    const normalized: any[] = [];
    let refundAmount = 0;
    for (const it of items) {
      const oi = orderItems.find((x) => x.productId === it.productId);
      if (!oi) continue;
      const qty = Math.max(1, Math.min(it.qty || 1, oi.qty));
      // قیمت واحد نهایی — از ستون نرمال؛ فال‌بک محاسبه برای ردیف‌های legacy
      const unit =
        typeof oi.finalPrice === "number"
          ? oi.finalPrice
          : oi.discount
            ? Math.round((oi.price * (100 - oi.discount)) / 100)
            : oi.price;
      normalized.push({
        productId: oi.productId,
        title: oi.title,
        image: oi.image,
        qty,
        price: unit,
      });
      refundAmount += unit * qty;
    }
    if (!normalized.length) {
      return NextResponse.json({ error: "هیچ قلم معتبری برای مرجوعی انتخاب نشده" }, { status: 400 });
    }

    const created = await db.returnRequest.create({
      data: {
        userId,
        orderId,
        items: JSON.stringify(normalized),
        reason,
        description: String(description || "").slice(0, 800),
        refundMethod: refundMethod === "card" ? "card" : "wallet",
        refundAmount,
        status: "pending",
      },
    });

    // اعلان درون‌برنامه‌ای برای کاربر
    await pushNotification(userId, {
      type: "return",
      title: "درخواست مرجوعی شما ثبت شد",
      body: `درخواست مرجوعی سفارش ${orderId.slice(-8)} به مبلغ ${refundAmount.toLocaleString("fa-IR")} تومان ثبت شد و تا ۲۴ ساعت بررسی می‌شود.`,
      icon: "rotate-ccw",
      link: "returns",
    });

    // Webhook: رویداد درخواست مرجوعی برای سیستم‌های خارجی
    const { dispatchWebhookEvent } = await import("@/lib/webhooks");
    dispatchWebhookEvent("return.requested", {
      returnId: created.id,
      orderId,
      userId,
      reason,
      itemsCount: normalized.length,
      refundAmount,
    }).catch(() => {});

    return NextResponse.json({ return: serialize(created) });
  } catch (e) {
    logRouteError("/api/returns", e);
    return NextResponse.json({ error: "خطا در ثبت درخواست مرجوعی" }, { status: 500 });
  }
}
