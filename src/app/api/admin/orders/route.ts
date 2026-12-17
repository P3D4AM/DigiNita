import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { requireAdmin, unauthorized, ORDER_STATUSES } from "@/lib/adminAuth";
import { notifyOrderStatus } from "@/lib/notify";
import { transitionOrderStatus, OrderLifecycleError } from "@/lib/orders/lifecycle";
import { withApi, logRouteError } from "@/lib/logger";

const STATUS_LABELS: Record<string, string> = {
  awaiting_payment: "در انتظار پرداخت",
  processing: "در حال پردازش",
  paid: "پرداخت‌شده",
  shipped: "ارسال‌شده",
  delivered: "تحویل‌شده",
  cancelled: "لغو‌شده",
};

/* ================================================================
   GET /api/admin/orders — همه سفارش‌ها (Phase 4.1)
   فیلتر/جستجو/صفحه‌بندی همگی SQL-side؛ آیتم‌ها و آدرس از
   رابطه‌های نرمال OrderItem/OrderShippingAddress خوانده می‌شوند
   (نه JSON.parse در Node).
   ================================================================ */
export const GET = withApi("/api/admin/orders", async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const status = sp.get("status") || "";
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const perPage = Math.min(50, Math.max(5, Number(sp.get("perPage")) || 10));

    // شرط جستجو (id / نام مشتری / موبایل) — SQL-side
    let searchWhere: Prisma.OrderWhereInput = {};
    if (search) {
      searchWhere = {
        OR: [
          { id: { contains: search } },
          { user: { name: { contains: search } } },
          { user: { phone: { contains: search } } },
        ],
      };
    }

    const where: Prisma.OrderWhereInput = {
      ...(search ? searchWhere : {}),
      ...(status ? { status } : {}),
    };

    const [total, statusGroups, orders] = await Promise.all([
      db.order.count({ where }),
      // شمارش وضعیت‌ها با همان دامنه جستجو (مثل رفتار قبلی) — SQL GROUP BY
      db.order.groupBy({ by: ["status"], _count: { _all: true }, where: searchWhere }),
      db.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * perPage,
        take: perPage,
        include: {
          user: { select: { id: true, name: true, phone: true } },
          orderItems: { include: { seller: { select: { name: true } } } },
          addressSnap: true,
        },
      }),
    ]);

    const list = orders.map((o) => ({
      id: o.id,
      customer: o.user?.name || "کاربر حذف‌شده",
      phone: o.user?.phone || "",
      userId: o.userId,
      items: o.orderItems.map((it) => ({
        productId: it.productId,
        title: it.title,
        image: it.image,
        brand: it.brand,
        price: it.unitPrice,
        discount: it.discount,
        finalPrice: it.finalPrice,
        qty: it.qty,
        color: it.color ? safeJson(it.color) : null,
        sellerId: it.sellerId,
        sellerName: it.seller?.name || null,
        preparationDays: it.preparationDays,
      })),
      total: o.total,
      discountTotal: o.discountTotal,
      couponCode: o.couponCode,
      couponDiscount: o.couponDiscount,
      payable: o.payable,
      status: o.status,
      paymentMethod: o.paymentMethod,
      gateway: o.gateway,
      paymentRef: o.paymentRef,
      address: o.addressSnap
        ? {
          title: o.addressSnap.title,
          receiver: o.addressSnap.receiver,
          phone: o.addressSnap.phone,
          province: o.addressSnap.province,
          city: o.addressSnap.city,
          address: o.addressSnap.address,
          postal: o.addressSnap.postal,
        }
        : safeJson(o.address || "{}"),
      shippingMethod: o.shippingMethod,
      shippingCost: o.shippingCost,
      deliveryDate: o.deliveryDate,
      deliverySlot: o.deliverySlot,
      createdAt: o.createdAt.toISOString(),
    }));

    const statusCounts: Record<string, number> = {
      all: statusGroups.reduce((s, g) => s + g._count._all, 0),
    };
    for (const s of ORDER_STATUSES) statusCounts[s] = 0;
    for (const g of statusGroups) statusCounts[g.status] = g._count._all;

    return NextResponse.json({
      orders: list,
      total,
      page,
      perPage,
      pages: Math.ceil(total / perPage) || 1,
      statusCounts,
    });
  } catch (e) {
    logRouteError("/api/admin/orders", e);
    return NextResponse.json({ error: "خطا در دریافت سفارش‌ها" }, { status: 500 });
  }
});

function safeJson(v: string | null | undefined) {
  try {
    return v ? JSON.parse(v) : {};
  } catch {
    return {};
  }
}

/** PATCH /api/admin/orders — تغییر وضعیت سفارش از طریق ماشین وضعیت
 *
 *  Phase 2.2 مالی — PATCH خام روی status حذف شد:
 *    - «لغو» از مسیر مالی کامل cancelOrder می‌گذرد: آزادسازی موجودی
 *      + بستن نشست‌های باز پرداخت + Audit Trail (عامل/علت/زمان)؛
 *      سفارش پرداخت‌شدهٔ آنلاین بدون بازپرداخت کامل لغو نمی‌شود.
 *    - «paid» فقط از verify سروری درگاه ست می‌شود (PAID_VIA_VERIFY_ONLY).
 *    - انتقال‌های نامعتبر (مثلاً delivered → processing) رد می‌شوند.
 *  بدنه: { id, status, reason?, refundWallet? }
 */
export const PATCH = withApi("/api/admin/orders", async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();

    // اجرای دستی یک tick از صف پردازش (ابزار مدیریتی)
    if (body.action === "queue-tick") {
      const { ensureWorker } = await import("@/lib/queue");
      ensureWorker();
      return NextResponse.json({ ok: true });
    }

    const { id, status } = body;
    if (!id || !status) return NextResponse.json({ error: "شناسه و وضعیت الزامی است" }, { status: 400 });
    if (!ORDER_STATUSES.includes(status)) return NextResponse.json({ error: "وضعیت نامعتبر است" }, { status: 400 });

    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : null;
    const refundWallet = body.refundWallet === true;

    try {
      const result = await transitionOrderStatus({
        orderId: String(id),
        toStatus: status,
        actor: { actorId: admin.id, reason },
        refundWallet,
      });

      // اعلان زنده + پیامک + ایمیل به کاربر — فقط وقتی واقعاً تغییری کرد
      if (result.ok && result.code !== "NO_CHANGE" && result.order) {
        const orderUser = await db.user.findUnique({
          where: { id: result.order.userId },
          select: { id: true, phone: true, email: true, name: true },
        });
        if (orderUser) {
          notifyOrderStatus(
            { id: orderUser.id, phone: orderUser.phone, email: orderUser.email, name: orderUser.name },
            result.order.id,
            STATUS_LABELS[status] || status,
            status
          ).catch(() => {});
        }
      }

      return NextResponse.json({
        ok: result.ok,
        code: result.code,
        message: result.message,
        status: result.order?.status || status,
      });
    } catch (le: any) {
      if (le instanceof OrderLifecycleError || le?.name === "OrderLifecycleError") {
        return NextResponse.json(
          { error: le.message, code: le.code || "ORDER_LIFECYCLE" },
          { status: le.status || 409 }
        );
      }
      throw le;
    }
  } catch (e) {
    logRouteError("/api/admin/orders", e);
    return NextResponse.json({ error: "خطا در بروزرسانی سفارش" }, { status: 500 });
  }
});
