import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSellerOwner, sellerUnauthorized } from "@/lib/sellerAuth";
import { serializeSettlement } from "@/lib/settlement";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   پنل فروشندگان — تسویه حساب و صورت‌حساب کمیسیون
   GET → تسویه‌های فروشنده + خلاصه مالی
   ================================================================ */

export async function GET(req: NextRequest) {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;

  try {
    const settlements = await db.sellerSettlement.findMany({
      where: { sellerId: seller.id },
      orderBy: { createdAt: "desc" },
      include: { seller: { select: { name: true, logo: true } } },
    });

    const list = settlements.map(serializeSettlement);
    return NextResponse.json({
      settlements: list,
      summary: {
        commissionRate: seller.commission,
        pending: list.filter((s) => s.status === "pending").reduce((a, s) => a + s.netPayout, 0),
        approved: list.filter((s) => s.status === "approved").reduce((a, s) => a + s.netPayout, 0),
        paid: list.filter((s) => s.status === "paid").reduce((a, s) => a + s.netPayout, 0),
        totalCommission: list.reduce((a, s) => a + s.commissionAmount, 0),
        bankAccount: seller.bankAccount,
      },
    });
  } catch (e) {
    logRouteError("/api/seller-panel/settlements", e);
    return NextResponse.json({ error: "خطا در دریافت تسویه‌ها" }, { status: 500 });
  }
}
