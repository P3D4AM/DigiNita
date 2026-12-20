import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { CARRIERS, generateTrackingCode, shipmentStatusInfo, getShippingMethod } from "@/lib/shipping";
import { notifyShipmentStatus } from "@/lib/notify";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   مدیریت حمل و نقل (ادمین)
   GET   → آمار + لیست مرسوله‌ها (فیلتر وضعیت/جستجو) + سفارش‌های بدون مرسوله
   POST  → ثبت مرسوله جدید برای سفارش (کد رهگیری خودکار + اعلان)
   PATCH → تغییر وضعیت مرسوله (افزودن به تایم‌لاین + اعلان سه‌کاناله)
   ================================================================ */

const SHIPMENT_STATUSES = ["registered", "packed", "picked_up", "in_transit", "out_for_delivery", "delivered", "failed"];

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const status = sp.get("status") || "";
    const search = (sp.get("search") || "").trim();

    const shipments = await db.shipment.findMany({ orderBy: { createdAt: "desc" } });
    const orderIds = [...new Set(shipments.map((s) => s.orderId))];
    const orders = await db.order.findMany({
      where: { id: { in: orderIds } },
      select: {
        id: true, userId: true, status: true, payable: true, items: true,
        shippingMethod: true, deliveryDate: true, deliverySlot: true, createdAt: true,
        user: { select: { id: true, name: true, phone: true } },
      },
    });
    const oMap = new Map(orders.map((o) => [o.id, o]));

    let list = shipments.map((s) => {
      const o = oMap.get(s.orderId);
      return {
        id: s.id,
        orderId: s.orderId,
        orderShortId: s.orderId.slice(-8),
        customer: o?.user?.name || "—",
        userPhone: o?.user?.phone || "",
        carrierId: s.carrierId,
        trackingCode: s.trackingCode,
        status: s.status,
        events: JSON.parse(s.events || "[]"),
        cost: s.cost,
        orderStatus: o?.status || "",
        shippingMethod: o?.shippingMethod || "standard",
        deliveryDate: o?.deliveryDate,
        deliverySlot: o?.deliverySlot,
        estimatedFrom: s.estimatedFrom?.toISOString() || null,
        estimatedTo: s.estimatedTo?.toISOString() || null,
        createdAt: s.createdAt.toISOString(),
      };
    });

    if (status) list = list.filter((s) => s.status === status);
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (s) => s.trackingCode.toLowerCase().includes(q) || s.orderShortId.toLowerCase().includes(q) || s.customer.includes(search)
      );
    }

    const statusCounts: Record<string, number> = { all: shipments.length };
    for (const s of SHIPMENT_STATUSES) statusCounts[s] = shipments.filter((x) => x.status === s).length;

    // سفارش‌های قابل ثبت مرسوله: پرداخت‌شده/ارسال‌شده که مرسوله ندارند
    const shippable = await db.order.findMany({
      where: { status: { in: ["paid", "shipped"] } },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { user: { select: { name: true, phone: true } }, _count: { select: { orderItems: true } } },
    });
    const pendingOrders = shippable
      .filter((o) => !orderIds.includes(o.id))
      .map((o) => ({
        id: o.id,
        shortId: o.id.slice(-8),
        customer: o.user?.name || "—",
        payable: o.payable,
        itemCount: o._count.orderItems, // شمارش در SQL (Phase 4.4)
        shippingMethod: o.shippingMethod,
        deliveryDate: o.deliveryDate,
        deliverySlot: o.deliverySlot,
        createdAt: o.createdAt.toISOString(),
      }));

    return NextResponse.json({
      shipments: list,
      total: list.length,
      statusCounts,
      pendingOrders,
      carriers: CARRIERS,
      stats: {
        total: shipments.length,
        active: shipments.filter((s) => !["delivered", "failed"].includes(s.status)).length,
        inTransit: shipments.filter((s) => s.status === "in_transit").length,
        delivered: shipments.filter((s) => s.status === "delivered").length,
        totalCost: shipments.reduce((s, x) => s + x.cost, 0),
      },
    });
  } catch (e) {
    logRouteError("/api/admin/shipments", e);
    return NextResponse.json({ error: "خطا در دریافت مرسوله‌ها" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const { orderId, carrierId, cost, note } = await req.json();
    if (!orderId || !carrierId) {
      return NextResponse.json({ error: "سفارش و شرکت حمل الزامی است" }, { status: 400 });
    }
    if (!CARRIERS.some((c) => c.id === carrierId)) {
      return NextResponse.json({ error: "شرکت حمل نامعتبر است" }, { status: 400 });
    }

    const order = await db.order.findUnique({ where: { id: orderId }, include: { user: true } });
    if (!order) return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 });

    const existing = await db.shipment.findFirst({ where: { orderId } });
    if (existing) {
      return NextResponse.json({ error: "برای این سفارش قبلاً مرسوله ثبت شده است" }, { status: 400 });
    }

    // تخمین زمان تحویل بر اساس روش ارسال سفارش (از OrderItem نرمال — Phase 4.4)
    const method = getShippingMethod(order.shippingMethod) || getShippingMethod("standard")!;
    const prepRow = await db.orderItem.aggregate({
      where: { orderId: order.id },
      _max: { preparationDays: true },
    });
    const maxPrep = prepRow?._max?.preparationDays ?? 0;
    const snap = await db.orderShippingAddress.findUnique({ where: { orderId: order.id } });
    const province = snap?.province || (JSON.parse(order.address || "{}") as { province?: string })?.province;
    const [minDays, maxDays] = province && province !== "تهران" ? method.otherDays : method.tehranDays;
    const from = new Date();
    from.setDate(from.getDate() + maxPrep + minDays);
    const to = new Date();
    to.setDate(to.getDate() + maxPrep + maxDays);

    const st = shipmentStatusInfo("registered");
    const shipment = await db.shipment.create({
      data: {
        orderId,
        userId: order.userId,
        carrierId,
        trackingCode: generateTrackingCode(carrierId),
        status: "registered",
        events: JSON.stringify([{ status: "registered", label: st.label, at: new Date().toISOString(), note: note || "مرسوله در سامانه حمل ثبت شد" }]),
        cost: Math.max(0, Number(cost) || 0),
        estimatedFrom: from,
        estimatedTo: to,
      },
    });

    // اعلان سه‌کاناله ثبت مرسوله
    const user = order.user;
    if (user) {
      notifyShipmentStatus(
        { id: user.id, phone: user.phone, email: user.email, name: user.name },
        shipment,
        { date: order.deliveryDate, slot: order.deliverySlot }
      ).catch(() => {});
    }

    // Webhook: رویداد ثبت مرسوله برای سیستم‌های خارجی
    const { dispatchWebhookEvent } = await import("@/lib/webhooks");
    dispatchWebhookEvent("shipment.created", {
      shipmentId: shipment.id,
      orderId,
      trackingCode: shipment.trackingCode,
      carrierId,
      cost: shipment.cost,
    }).catch(() => {});

    return NextResponse.json({ ok: true, trackingCode: shipment.trackingCode });
  } catch (e) {
    logRouteError("/api/admin/shipments", e);
    return NextResponse.json({ error: "خطا در ثبت مرسوله" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const { id, status, note } = await req.json();
    if (!id || !status) return NextResponse.json({ error: "شناسه و وضعیت الزامی است" }, { status: 400 });
    if (!SHIPMENT_STATUSES.includes(status)) return NextResponse.json({ error: "وضعیت نامعتبر است" }, { status: 400 });

    const shipment = await db.shipment.findUnique({ where: { id } });
    if (!shipment) return NextResponse.json({ error: "مرسوله یافت نشد" }, { status: 404 });

    const events = JSON.parse(shipment.events || "[]");
    const st = shipmentStatusInfo(status);
    events.push({ status, label: st.label, at: new Date().toISOString(), note: note || "" });

    const updated = await db.shipment.update({
      where: { id },
      data: { status, events: JSON.stringify(events) },
    });

    // همگام‌سازی وضعیت سفارش با مرسوله
    const order = await db.order.findUnique({ where: { id: shipment.orderId }, include: { user: true } });
    if (order) {
      if (status === "delivered" && order.status !== "delivered") {
        await db.order.update({ where: { id: order.id }, data: { status: "delivered" } });
      } else if (["picked_up", "in_transit"].includes(status) && !["shipped", "delivered"].includes(order.status)) {
        await db.order.update({ where: { id: order.id }, data: { status: "shipped" } });
      }
      const user = order.user;
      if (user) {
        notifyShipmentStatus(
          { id: user.id, phone: user.phone, email: user.email, name: user.name },
          updated,
          { date: order.deliveryDate, slot: order.deliverySlot }
        ).catch(() => {});
      }
    }

    return NextResponse.json({ ok: true, status: updated.status, message: `وضعیت مرسوله به «${st.label}» تغییر کرد و کاربر مطلع شد` });
  } catch (e) {
    logRouteError("/api/admin/shipments", e);
    return NextResponse.json({ error: "خطا در بروزرسانی مرسوله" }, { status: 500 });
  }
}
