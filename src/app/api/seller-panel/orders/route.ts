import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";
import { requireSellerOwner, sellerUnauthorized } from "@/lib/sellerAuth";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   پنل فروشندگان — سفارش‌های حاوی کالای فروشنده (Phase 4.3/4.4)

   قبلاً: order.findMany({ take: 200 }) → JSON.parse(items) همه در
          Node → فیلتر فروشنده — در حجم بالا فاجعه.
   حالا:  کوئری رابطه‌ای روی OrderItem نرمال + ایندکس‌دار:
          - where: orderItems.some(sellerId = من)
          - شمارش وضعیت‌ها: SQL GROUP BY
          - فروش ناخالص: SQL SUM روی OrderItem.total
          - فقط اقلام خودِ فروشنده include می‌شوند
   ================================================================ */

const STATUS_LABELS: Record<string, string> = {
  awaiting_payment: "در انتظار پرداخت",
  processing: "در حال پردازش",
  paid: "پرداخت شده",
  shipped: "ارسال شده",
  delivered: "تحویل شده",
  cancelled: "لغو شده",
};

const PAGE_SIZE = 50;

export const GET = withApi("/api/seller-panel/orders", async (req: NextRequest) => {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;

  try {
    const sp = req.nextUrl.searchParams;
    const status = sp.get("status") || "";
    const search = (sp.get("search") || "").trim();
    const page = Math.max(1, Number(sp.get("page")) || 1);

    /* کوئری پایه — سفارش‌هایی که «حداقل یک قلم» از کالای من را دارند */
    const baseWhere: Prisma.OrderWhereInput = {
      orderItems: { some: { sellerId: seller.id } },
    };

    /* فیلترها در SQL — نه در Node */
    const where: Prisma.OrderWhereInput = { ...baseWhere };
    if (status) where.status = status;
    if (search) {
      where.AND = [
        {
          OR: [
            { id: { contains: search } },
            { user: { name: { contains: search } } },
            { user: { phone: { contains: search } } },
            { orderItems: { some: { sellerId: seller.id, title: { contains: search } } } },
          ],
        },
      ];
    }

    const [total, orders, statusGroups, grossAgg] = await Promise.all([
      db.order.count({ where: baseWhere }),
      db.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: {
          user: { select: { id: true, name: true, phone: true } },
          addressSnap: true,
          orderItems: { where: { sellerId: seller.id } }, // فقط اقلام خودم
        },
      }),
      // شمارش وضعیت‌ها — SQL GROUP BY روی «همه» سفارش‌های من (بدون فیلتر)
      db.order.groupBy({
        by: ["status"],
        _count: { _all: true },
        where: baseWhere,
      }),
      // فروش ناخالص اقلام من در سفارش‌های غیرلغو — SQL SUM
      db.orderItem.aggregate({
        _sum: { total: true },
        where: { sellerId: seller.id, order: { status: { not: "cancelled" } } },
      }),
    ]);

    const items = orders.map((o) => {
      const mine = o.orderItems;
      const gross = mine.reduce((s, it) => s + it.total, 0);
      const count = mine.reduce((s, it) => s + it.qty, 0);
      const commission = Math.round((gross * seller.commission) / 100);
      const addr = o.addressSnap;
      return {
        id: o.id,
        status: o.status,
        statusLabel: STATUS_LABELS[o.status] || o.status,
        date: o.createdAt.toISOString(),
        buyerName: o.user?.name || "—",
        buyerPhone: addr?.phone || o.user?.phone || "",
        receiver: addr?.receiver || "",
        city: addr?.city || addr?.province || "",
        itemsCount: count,
        gross,
        commission,
        net: gross - commission,
        productTitles: mine.slice(0, 3).map((it) => it.title || "کالا"),
      };
    });

    const counts: Record<string, number> = {
      all: 0,
      awaiting_payment: 0,
      processing: 0,
      paid: 0,
      shipped: 0,
      delivered: 0,
      cancelled: 0,
    };
    for (const g of statusGroups) {
      counts[g.status] = g._count._all;
      counts.all += g._count._all;
    }

    return NextResponse.json({
      orders: items,
      counts,
      totalGross: grossAgg._sum.total || 0,
      total,
      page,
      pages: Math.ceil(total / PAGE_SIZE) || 1,
    });
  } catch (e) {
    logRouteError("/api/seller-panel/orders", e);
    return NextResponse.json({ error: "خطا در دریافت سفارش‌ها" }, { status: 500 });
  }
});
