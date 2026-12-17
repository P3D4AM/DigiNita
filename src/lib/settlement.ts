import { db } from "@/lib/db";

/* ================================================================
   موتور تسویه حساب و صورت‌حساب کمیسیون فروشندگان (Phase 4.4)
   - محاسبه فروش هر فروشنده از ردیف‌های نرمال OrderItem (ایندکس‌دار)
   - کسر کمیسیون درصدی + بازپرداخت‌های همان دوره
   - تولید شماره فاکتور یکتا
   ================================================================ */

export interface SettlementBreakdownRow {
  orderId: string;
  date: string;
  itemsCount: number;
  gross: number;
  commission: number;
  net: number;
}

export interface SettlementComputation {
  orderCount: number;
  grossSales: number;
  commissionAmount: number;
  refundAmount: number;
  netPayout: number;
  breakdown: SettlementBreakdownRow[];
}

/** شماره فاکتور یکتا: ST-YYMM-### */
export async function nextInvoiceNo(): Promise<string> {
  const now = new Date();
  const ym = `${String(now.getFullYear()).slice(2)}${String(now.getMonth() + 1).padStart(2, "0")}`;
  const count = await db.sellerSettlement.count();
  let seq = count + 1;
  // اطمینان از یکتا بودن
  for (let i = 0; i < 50; i++) {
    const no = `ST-${ym}-${String(seq).padStart(3, "0")}`;
    const dup = await db.sellerSettlement.findUnique({ where: { invoiceNo: no } });
    if (!dup) return no;
    seq++;
  }
  return `ST-${ym}-${Date.now().toString(36)}`;
}

/**
 * محاسبه تسویه یک فروشنده برای بازه [from, to]
 * فقط سفارش‌های غیریکنش‌شده (cancelled حذف) شامل می‌شوند.
 * منبع داده: ردیف‌های OrderItem نرمال (نه JSON داخل سفارش).
 */
export async function computeSettlement(
  sellerId: string,
  from: Date,
  to: Date
): Promise<SettlementComputation> {
  const seller = await db.seller.findUnique({ where: { id: sellerId } });
  if (!seller) throw new Error("فروشنده یافت نشد");

  // فقط اقلام این فروشنده در سفارش‌های غیرلغوِ بازه — کوئری ایندکس‌دار
  const sellerItems = await db.orderItem.findMany({
    where: {
      sellerId,
      order: { createdAt: { gte: from, lte: to }, status: { not: "cancelled" } },
    },
    select: { orderId: true, qty: true, total: true, order: { select: { createdAt: true } } },
  });

  // گروه‌بندی بر سفارش برای صورتحساب
  const byOrder = new Map<string, { date: Date; gross: number; itemsCount: number }>();
  for (const it of sellerItems) {
    const row = byOrder.get(it.orderId) || { date: it.order.createdAt, gross: 0, itemsCount: 0 };
    row.gross += it.total;
    row.itemsCount += it.qty;
    byOrder.set(it.orderId, row);
  }

  const commissionRate = seller.commission;
  const breakdown: SettlementBreakdownRow[] = [];
  let grossSales = 0;
  const entries = [...byOrder.entries()].sort(
    (a, b) => a[1].date.getTime() - b[1].date.getTime()
  );
  for (const [orderId, row] of entries) {
    const commission = Math.round((row.gross * commissionRate) / 100);
    breakdown.push({
      orderId,
      date: row.date.toISOString(),
      itemsCount: row.itemsCount,
      gross: row.gross,
      commission,
      net: row.gross - commission,
    });
    grossSales += row.gross;
  }

  // بازپرداخت‌های تأییدشده (مرجوعی refunded) در همان دوره برای کالاهای همین فروشنده
  const returns = await db.returnRequest.findMany({
    where: {
      status: "refunded",
      updatedAt: { gte: from, lte: to },
    },
  });
  let refundAmount = 0;
  const productSeller = new Map<string, string>();
  for (const r of returns) {
    let items: { productId?: string; qty?: number; price?: number }[] = [];
    try {
      items = JSON.parse(r.items || "[]");
    } catch {
      items = [];
    }
    for (const it of items) {
      if (!it.productId) continue;
      if (!productSeller.has(it.productId)) {
        const p = await db.product.findUnique({
          where: { id: it.productId },
          select: { sellerId: true },
        });
        productSeller.set(it.productId, p?.sellerId || "");
      }
      if (productSeller.get(it.productId) !== sellerId) continue;
      refundAmount += (Number(it.price) || 0) * Math.max(1, Number(it.qty) || 1);
    }
  }

  const commissionAmount = Math.round((grossSales * commissionRate) / 100);
  const netPayout = Math.max(0, grossSales - commissionAmount - refundAmount);

  return {
    orderCount: breakdown.length,
    grossSales,
    commissionAmount,
    refundAmount,
    netPayout,
    breakdown,
  };
}

/** سریال‌سازی رکورد تسویه برای UI */
export function serializeSettlement(s: any) {
  return {
    id: s.id,
    sellerId: s.sellerId,
    sellerName: s.seller?.name || null,
    sellerLogo: s.seller?.logo || null,
    invoiceNo: s.invoiceNo,
    periodFrom: s.periodFrom instanceof Date ? s.periodFrom.toISOString() : s.periodFrom,
    periodTo: s.periodTo instanceof Date ? s.periodTo.toISOString() : s.periodTo,
    orderCount: s.orderCount,
    grossSales: s.grossSales,
    commissionAmount: s.commissionAmount,
    refundAmount: s.refundAmount,
    netPayout: s.netPayout,
    status: s.status,
    breakdown: JSON.parse(s.breakdown || "[]"),
    note: s.note || null,
    paidAt: s.paidAt instanceof Date && s.paidAt ? s.paidAt.toISOString() : null,
    createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : s.createdAt,
  };
}
