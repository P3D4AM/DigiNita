import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { Prisma } from "@prisma/client";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   Dashboard + Analytics (Phase 4.1)

   قبلاً: SELECT * کل جداول (orders/users/products/comments) →
          تجمیع در Node.js — در حجم بالا فاجعه حافظه/زمان.
   حالا:  SQL Aggregates — COUNT / SUM / GROUP BY / DATE:
          - db.aggregate برای KPIها
          - groupBy برای توزیع وضعیت/برند
          - $queryRaw + strftime برای فروش روزانه و درآمد دسته‌بندی
          شکل پاسخ (response shape) دقیقاً حفظ شده تا UI بدون
          تغییر کار کند.
   ================================================================ */

export const GET = withApi("/api/admin/stats", async (req: NextRequest) => {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const days = Math.min(90, Math.max(7, Number(req.nextUrl.searchParams.get("days")) || 14));

    const now = new Date();
    const dayMs = 86400000;
    const weekAgo = new Date(now.getTime() - 7 * dayMs);
    const twoWeeksAgo = new Date(now.getTime() - 14 * dayMs);
    const prevWeekAgo = new Date(now.getTime() - 21 * dayMs);
    const rangeStart = new Date(now.getTime() - days * dayMs);

    const activeWhere = { status: { not: "cancelled" as const } };

    /* ---- KPIها — همه با SQL aggregate ---- */
    const [totals, revThisWeekAgg, revPrevWeekAgg, ordThisWeek, ordPrevWeek,
      usersCount, usersThisWeek, usersPrevWeek, productsCount, commentsCount,
      categoriesCount, lowStockCount, amazingCount, statusGroups, brandGroups] =
      await Promise.all([
        db.order.aggregate({ _sum: { payable: true }, _count: { _all: true }, where: activeWhere }),
        db.order.aggregate({ _sum: { payable: true }, where: { ...activeWhere, createdAt: { gte: weekAgo } } }),
        db.order.aggregate({ _sum: { payable: true }, where: { ...activeWhere, createdAt: { gte: twoWeeksAgo, lt: weekAgo } } }),
        db.order.count({ where: { createdAt: { gte: weekAgo } } }),
        db.order.count({ where: { createdAt: { gte: prevWeekAgo, lt: weekAgo } } }),
        db.user.count(),
        db.user.count({ where: { createdAt: { gte: weekAgo } } }),
        db.user.count({ where: { createdAt: { gte: twoWeeksAgo, lt: weekAgo } } }),
        db.product.count(),
        db.comment.count(),
        db.category.count(),
        db.product.count({ where: { stock: { lte: 3 } } }),
        db.product.count({ where: { isAmazing: true } }),
        db.order.groupBy({ by: ["status"], _count: { _all: true } }),
        // برندهای برتر — GROUP BY در SQL
        db.product.groupBy({
          by: ["brand"],
          _count: { _all: true },
          _sum: { sold: true },
          orderBy: { _sum: { sold: "desc" } },
          take: 7,
        }),
      ]);

    const ordersCount = await db.order.count();
    const revenue = totals._sum.payable || 0;
    const activeCount = totals._count._all;
    const revThisWeek = revThisWeekAgg._sum.payable || 0;
    const revPrevWeek = revPrevWeekAgg._sum.payable || 0;
    const revenueChange = revPrevWeek ? Math.round(((revThisWeek - revPrevWeek) / revPrevWeek) * 100) : 100;
    const ordersChange = ordPrevWeek ? Math.round(((ordThisWeek - ordPrevWeek) / ordPrevWeek) * 100) : 100;
    const usersChange = usersPrevWeek ? Math.round(((usersThisWeek - usersPrevWeek) / usersPrevWeek) * 100) : 100;
    const avgOrderValue = activeCount ? Math.round(revenue / activeCount) : 0;

    /* ---- فروش روزانه — DATE + SUM + GROUP BY در SQL ---- */
    const salesRows = await db.$queryRaw<{ day: string; revenue: bigint | number; orders: number }[]>(
      Prisma.sql`
        SELECT strftime('%Y-%m-%d', "createdAt", 'localtime') AS day,
               COALESCE(SUM("payable"), 0) AS revenue,
               COUNT(*) AS orders
        FROM "Order"
        WHERE "status" != 'cancelled' AND "createdAt" >= ${rangeStart.toISOString()}
        GROUP BY day
        ORDER BY day ASC`
    );
    const salesMap = new Map(salesRows.map((r) => [r.day, { revenue: Number(r.revenue), orders: Number(r.orders) }]));

    const fmt = new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric" });
    const salesByDay: { day: string; revenue: number; orders: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const start = new Date(now.getTime() - i * dayMs);
      start.setHours(0, 0, 0, 0);
      const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
      const hit = salesMap.get(key);
      salesByDay.push({ day: fmt.format(start), revenue: hit?.revenue || 0, orders: hit?.orders || 0 });
    }

    /* ---- درآمد دسته‌بندی — JOIN روی OrderItem (نرمال) در SQL ---- */
    const catRows = await db.$queryRaw<{ name: string; value: bigint | number }[]>(
      Prisma.sql`
        SELECT c."title" AS name, COALESCE(SUM(oi."total"), 0) AS value
        FROM "OrderItem" oi
        JOIN "Product" p ON p."id" = oi."productId"
        JOIN "Category" c ON c."id" = p."categoryId"
        JOIN "Order" o ON o."id" = oi."orderId" AND o."status" != 'cancelled'
        GROUP BY c."title"
        ORDER BY value DESC`
    );
    const palette = ["#ef4056", "#f59e0b", "#10b981", "#8b5cf6", "#06b6d4", "#f97316", "#ec4899", "#84cc16"];
    const salesByCategory = catRows
      .map((r, i) => ({ name: r.name, value: Number(r.value), fill: palette[i % palette.length] }))
      .filter((r) => r.value > 0);

    /* ---- توزیع وضعیت سفارش‌ها ---- */
    const statusCounts: Record<string, number> = {};
    for (const g of statusGroups) statusCounts[g.status] = g._count._all;
    const statusLabels: Record<string, string> = {
      awaiting_payment: "در انتظار پرداخت",
      processing: "در حال پردازش", paid: "پرداخت شده", shipped: "ارسال شده",
      delivered: "تحویل شده", cancelled: "لغو شده",
    };
    const statusColors: Record<string, string> = {
      awaiting_payment: "#94a3b8",
      processing: "#f59e0b", paid: "#06b6d4", shipped: "#8b5cf6",
      delivered: "#10b981", cancelled: "#ef4056",
    };
    const statusDistribution = Object.entries(statusCounts)
      .filter(([, c]) => c > 0)
      .map(([status, count]) => ({ status, label: statusLabels[status], value: count, fill: statusColors[status] }));

    /* ---- محصولات برتر / کم‌موجودی — فقط N ردیف لازم ---- */
    const [topProductRows, lowStockRows] = await Promise.all([
      db.product.findMany({
        orderBy: { sold: "desc" },
        take: 6,
        select: { id: true, title: true, images: true, sold: true, stock: true, price: true, discount: true, rating: true },
      }),
      db.product.findMany({
        where: { stock: { lte: 3 } },
        orderBy: { stock: "asc" },
        take: 6,
        select: { id: true, title: true, images: true, stock: true, sold: true },
      }),
    ]);
    const topProducts = topProductRows.map((p) => ({
      id: p.id,
      title: p.title,
      image: (JSON.parse(p.images || "[]") as string[])[0] || "",
      sold: p.sold,
      stock: p.stock,
      price: p.price,
      discount: p.discount,
      revenue: Math.round(
        (p.discount ? Math.round((p.price * (100 - p.discount)) / 100 / 1000) * 1000 : p.price) * p.sold
      ),
      rating: p.rating,
    }));
    const lowStock = lowStockRows.map((p) => ({
      id: p.id,
      title: p.title,
      image: (JSON.parse(p.images || "[]") as string[])[0] || "",
      stock: p.stock,
      sold: p.sold,
    }));

    /* ---- سفارش‌های اخیر — take 7 با شمارش آیتم در SQL ---- */
    const recentRows = await db.order.findMany({
      orderBy: { createdAt: "desc" },
      take: 7,
      include: {
        user: { select: { name: true } },
        _count: { select: { orderItems: true } },
      },
    });
    const recentOrders = recentRows.map((o) => ({
      id: o.id,
      customer: o.user?.name || "کاربر حذف‌شده",
      itemsCount: o._count.orderItems,
      payable: o.payable,
      status: o.status,
      createdAt: o.createdAt.toISOString(),
    }));

    /* ---- برندهای برتر (SQL groupBy) ---- */
    const topBrands = brandGroups.map((g) => ({
      name: g.brand,
      products: g._count._all,
      sold: g._sum.sold || 0,
    }));

    /* ---- کاربران جدید — فقط N ردیف ---- */
    const newUsers = await db.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: { id: true, name: true, phone: true, role: true, createdAt: true },
    }).then((rows) => rows.map((u) => ({
      id: u.id, name: u.name || "بدون نام", phone: u.phone, role: u.role, createdAt: u.createdAt.toISOString(),
    })));

    return NextResponse.json({
      kpis: {
        revenue,
        revenueChange,
        ordersCount,
        ordersChange,
        usersCount,
        usersChange,
        productsCount,
        avgOrderValue,
        lowStockCount,
        pendingOrders: (statusCounts["processing"] || 0) + (statusCounts["awaiting_payment"] || 0),
        amazingCount,
        commentsCount,
        categoriesCount,
      },
      salesByDay,
      salesByCategory,
      statusDistribution,
      topProducts,
      recentOrders,
      lowStock,
      topBrands,
      newUsers,
    });
  } catch (e) {
    logRouteError("/api/admin/stats", e);
    return NextResponse.json({ error: "خطا در دریافت آمار" }, { status: 500 });
  }
});
