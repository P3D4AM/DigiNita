import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { logRouteError } from "@/lib/logger";

/* ===== مدیریت کیف پول کاربران (ادمین) ===== */

const TYPES: Record<string, string> = {
  topup: "شارژ",
  purchase: "خرید",
  refund: "بازگشت وجه",
  gift: "هدیه",
  withdraw: "برداشت",
  admin: "تنظیم مدیر",
};

function serializeTx(t: any) {
  return {
    id: t.id,
    amount: t.amount,
    type: t.type,
    typeLabel: TYPES[t.type] || t.type,
    description: t.description,
    createdAt: t.createdAt.toISOString(),
    user: t.user ? { id: t.user.id, name: t.user.name, phone: t.user.phone } : null,
  };
}

/** GET → آمار کیف پول + لیست تراکنش‌ها (با فیلتر نوع) */
export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const type = req.nextUrl.searchParams.get("type");
    const users = await db.user.findMany({
      where: { role: "user" },
      select: { id: true, name: true, phone: true, walletBalance: true },
    });

    const txs = await db.walletTransaction.findMany({
      where: type && type !== "all" ? { type } : undefined,
      include: { user: { select: { id: true, name: true, phone: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    const totalBalance = users.reduce((s, u) => s + u.walletBalance, 0);
    const totalTopup = txs.filter((t) => t.type === "topup").reduce((s, t) => s + t.amount, 0);
    const totalPurchase = txs
      .filter((t) => t.type === "purchase")
      .reduce((s, t) => s + Math.abs(t.amount), 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayTopup = txs
      .filter((t) => t.type === "topup" && t.createdAt >= today)
      .reduce((s, t) => s + t.amount, 0);

    return NextResponse.json({
      stats: {
        totalBalance,
        totalTopup,
        totalPurchase,
        todayTopup,
        activeWallets: users.filter((u) => u.walletBalance > 0).length,
        totalUsers: users.length,
        txCount: txs.length,
      },
      users: users.sort((a, b) => b.walletBalance - a.walletBalance),
      transactions: txs.map(serializeTx),
    });
  } catch (e) {
    logRouteError("/api/admin/wallet", e);
    return NextResponse.json({ error: "خطا در دریافت داده‌های کیف پول" }, { status: 500 });
  }
}

/** POST { userId, amount, direction: "credit"|"debit", description } → تغییر موجودی توسط مدیر */
export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const { userId, amount, direction, description } = await req.json();
    const amt = Math.floor(Number(amount) || 0);
    if (!userId || amt <= 0) return NextResponse.json({ error: "کاربر و مبلغ الزامی است" }, { status: 400 });

    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });

    if (direction === "debit") {
      if (user.walletBalance < amt) {
        return NextResponse.json({ error: `موجودی کاربر فقط ${user.walletBalance} تومان است` }, { status: 400 });
      }
      await db.user.update({ where: { id: userId }, data: { walletBalance: { decrement: amt } } });
    } else {
      await db.user.update({ where: { id: userId }, data: { walletBalance: { increment: amt } } });
    }

    const tx = await db.walletTransaction.create({
      data: {
        userId,
        amount: direction === "debit" ? -amt : amt,
        type: "admin",
        description: description || `${direction === "debit" ? "کسر" : "افزایش"} موجودی توسط مدیر`,
      },
      include: { user: { select: { id: true, name: true, phone: true } } },
    });

    return NextResponse.json({ transaction: serializeTx(tx) });
  } catch (e) {
    logRouteError("/api/admin/wallet", e);
    return NextResponse.json({ error: "خطا در تغییر موجودی" }, { status: 500 });
  }
}
