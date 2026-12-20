import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { requireSellerOwner, sellerUnauthorized } from "@/lib/sellerAuth";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   پنل فروشندگان — نمای کلی داشبورد (Phase 4.1: SQL aggregates)
   GET → اطلاعات فروشگاه + آمار (کالا، سفارش، فروش ۳۰ روز، تسویه، چت)
   POST { action: "profile-save" } → ویرایش پروفایل فروشگاه
   ================================================================ */

export async function GET(req: NextRequest) {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;

  try {
    const now = new Date();
    const monthAgo = new Date();
    monthAgo.setDate(monthAgo.getDate() - 30);
    void now;

    const [productCount, salesAgg, ordersCount30, byDayRows, settlements, unreadChats] = await Promise.all([
      db.product.count({ where: { sellerId: seller.id } }),
      // فروش ۳۰ روز اخیر — SQL SUM روی اقلام این فروشنده (Phase 4.4)
      db.orderItem.aggregate({
        _sum: { total: true },
        where: {
          sellerId: seller.id,
          order: { status: { not: "cancelled" }, createdAt: { gte: monthAgo } },
        },
      }),
      db.order.count({
        where: {
          orderItems: { some: { sellerId: seller.id } },
          status: { not: "cancelled" },
          createdAt: { gte: monthAgo },
        },
      }),
      // فروش روزانه — SQL GROUP BY روی OrderItem (نرمال)
      db.$queryRaw<{ date: string; gross: number }[]>(
        Prisma.sql`
          SELECT strftime('%Y-%m-%d', o."createdAt", 'localtime') AS date,
                 COALESCE(SUM(oi."total"), 0) AS gross
          FROM "OrderItem" oi
          JOIN "Order" o ON o."id" = oi."orderId"
          WHERE oi."sellerId" = ${seller.id}
            AND o."status" != 'cancelled'
            AND o."createdAt" >= ${monthAgo.toISOString()}
          GROUP BY date
          ORDER BY date ASC`
      ),
      db.sellerSettlement.findMany({ where: { sellerId: seller.id }, orderBy: { createdAt: "desc" } }),
      db.chatConversation.count({ where: { sellerId: seller.id, unreadForSeller: { gt: 0 } } }),
    ]);

    const sales30 = salesAgg._sum.total || 0;

    const pendingSettlement = settlements
      .filter((s) => s.status === "pending" || s.status === "approved")
      .reduce((a, s) => a + s.netPayout, 0);
    const paidTotal = settlements
      .filter((s) => s.status === "paid")
      .reduce((a, s) => a + s.netPayout, 0);
    const commissionTotal = settlements.reduce((a, s) => a + s.commissionAmount, 0);

    return NextResponse.json({
      seller: {
        id: seller.id,
        name: seller.name,
        slug: seller.slug,
        logo: seller.logo,
        color: seller.color,
        description: seller.description,
        rating: seller.rating,
        shipOnTime: seller.shipOnTime,
        responseHours: seller.responseHours,
        commission: seller.commission,
        isMarketplace: seller.isMarketplace,
        active: seller.active,
        phone: seller.phone,
        email: seller.email,
        city: seller.city,
        bankAccount: seller.bankAccount,
        suspendedNote: seller.suspendedNote,
        createdAt: seller.createdAt.toISOString(),
      },
      owner: { id: ctx.user.id, name: ctx.user.name, phone: ctx.user.phone },
      stats: {
        productCount,
        sales30,
        ordersCount: ordersCount30,
        pendingSettlement,
        paidTotal,
        commissionTotal,
        unreadChats,
        salesByDay: byDayRows
          .slice(-14)
          .map((r) => ({ date: r.date, gross: Number(r.gross) })),
      },
      settlements: settlements.map((s) => ({
        id: s.id,
        invoiceNo: s.invoiceNo,
        periodFrom: s.periodFrom.toISOString(),
        periodTo: s.periodTo.toISOString(),
        orderCount: s.orderCount,
        grossSales: s.grossSales,
        commissionAmount: s.commissionAmount,
        netPayout: s.netPayout,
        status: s.status,
        paidAt: s.paidAt ? s.paidAt.toISOString() : null,
        createdAt: s.createdAt.toISOString(),
      })),
    });
  } catch (e) {
    logRouteError("/api/seller-panel", e);
    return NextResponse.json({ error: "خطا در دریافت اطلاعات پنل فروشندگی" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;

  try {
    const { action, description, phone, email, city, bankAccount, logo } = await req.json();

    if (action === "profile-save") {
      if (!seller.active) {
        return NextResponse.json({ error: "فروشگاه شما غیرفعال است و قابل ویرایش نیست" }, { status: 403 });
      }
      await db.seller.update({
        where: { id: seller.id },
        data: {
          description: description !== undefined ? String(description).trim().slice(0, 500) : seller.description,
          phone: phone !== undefined ? (String(phone).trim() || null) : seller.phone,
          email: email !== undefined ? (String(email).trim() || null) : seller.email,
          city: city !== undefined ? (String(city).trim() || null) : seller.city,
          bankAccount: bankAccount !== undefined ? (String(bankAccount).trim() || null) : seller.bankAccount,
          logo: logo !== undefined ? (String(logo).trim().slice(0, 8) || "🏬") : seller.logo,
        },
      });
      return NextResponse.json({ ok: true, message: "پروفایل فروشگاه بروزرسانی شد" });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/seller-panel", e);
    return NextResponse.json({ error: "خطا در پردازش" }, { status: 500 });
  }
}
