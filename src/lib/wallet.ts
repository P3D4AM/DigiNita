/* ================================================================
   کیف پول به‌عنوان دفتر کل واقعی (Phase 2.5)

   موجودی فقط یک عدد نیست:
     - هر تغییر موجودی = یک ردیف WalletTransaction با
       balanceBefore / balanceAfter
     - کسر موجودی «اتمیک» است:
         UPDATE User
         SET walletBalance = walletBalance - amount
         WHERE id = ? AND walletBalance >= amount
       اگر affectedRows === 0 → موجودی کافی نبوده (خطا).

   همه توابع یک PrismaClient یا کلاینت تراکنش (tx) می‌گیرند
   تا داخل db.$transaction قابل استفاده باشند.
   ================================================================ */

export type WalletTxType =
  | "topup"
  | "order_payment"
  | "withdraw"
  | "refund"
  | "gift"
  | "admin_adjustment";

export interface WalletEntry {
  /** amount مثبت = شارژ، منفی = کسر */
  amount: number;
  type: WalletTxType;
  description: string;
  referenceType?: string | null;
  referenceId?: string | null;
  /** سازگاری قدیمی — در صورت ارسال، در orderId هم نوشته می‌شود */
  orderId?: string | null;
}

/** خطای موجودی ناکافی کیف پول */
export class InsufficientWalletError extends Error {
  code = "INSUFFICIENT_WALLET";
  status = 400;
  constructor(balance: number, required: number) {
    super(
      `موجودی کیف پول کافی نیست (موجودی: ${balance.toLocaleString("fa-IR")} تومان، موردنیاز: ${required.toLocaleString("fa-IR")} تومان)`
    );
    this.name = "InsufficientWalletError";
  }
}

type Tx = Parameters<Parameters<typeof import("@/lib/db").db.$transaction>[0]>[0];
type DbOrTx = typeof import("@/lib/db").db | Tx;

/**
 * شارژ کیف پول (اعتبار) + ثبت ردیف دفتر کل.
 * مقدار را داخل تراکنش می‌نویسد و موجودی قبل/بعد را برمی‌گرداند.
 */
export async function creditWallet(
  tx: DbOrTx,
  userId: string,
  entry: WalletEntry
): Promise<{ balanceBefore: number; balanceAfter: number; txId: string }> {
  const amount = Math.abs(Math.floor(entry.amount));
  if (amount <= 0) throw new Error("مبلغ تراکنش کیف پول باید مثبت باشد");

  const before = await tx.user.findUnique({
    where: { id: userId },
    select: { walletBalance: true },
  });
  if (!before) throw new Error("کاربر یافت نشد");

  const updated = await tx.user.update({
    where: { id: userId },
    data: { walletBalance: { increment: amount } },
    select: { walletBalance: true },
  });

  const row = await tx.walletTransaction.create({
    data: {
      userId,
      amount,
      type: entry.type,
      description: entry.description,
      balanceBefore: before.walletBalance,
      balanceAfter: updated.walletBalance,
      referenceType: entry.referenceType ?? null,
      referenceId: entry.referenceId ?? null,
      orderId: entry.orderId ?? null,
    },
    select: { id: true },
  });

  return { balanceBefore: before.walletBalance, balanceAfter: updated.walletBalance, txId: row.id };
}

/**
 * کسر از کیف پول — اتمیک و شرطی:
 *
 *   UPDATE User SET walletBalance = walletBalance - amount
 *   WHERE id = ? AND walletBalance >= amount
 *
 * اگر هیچ ردیفی آپدیت نشد → موجودی کافی نبوده →
 * InsufficientWalletError (تراکنش بیرونی باید Rollback کند).
 */
export async function debitWallet(
  tx: DbOrTx,
  userId: string,
  entry: WalletEntry
): Promise<{ balanceBefore: number; balanceAfter: number; txId: string }> {
  const amount = Math.abs(Math.floor(entry.amount));
  if (amount <= 0) throw new Error("مبلغ تراکنش کیف پول باید مثبت باشد");

  // کسر اتمیک شرطی — فقط اگر موجودی کافی باشد
  const res = await tx.user.updateMany({
    where: { id: userId, walletBalance: { gte: amount } },
    data: { walletBalance: { decrement: amount } },
  });
  if (res.count === 0) {
    const u = await tx.user.findUnique({
      where: { id: userId },
      select: { walletBalance: true },
    });
    throw new InsufficientWalletError(u?.walletBalance ?? 0, amount);
  }

  const after = await tx.user.findUnique({
    where: { id: userId },
    select: { walletBalance: true },
  });

  const row = await tx.walletTransaction.create({
    data: {
      userId,
      amount: -amount,
      type: entry.type,
      description: entry.description,
      balanceBefore: (after?.walletBalance ?? 0) + amount,
      balanceAfter: after?.walletBalance ?? 0,
      referenceType: entry.referenceType ?? null,
      referenceId: entry.referenceId ?? null,
      orderId: entry.orderId ?? null,
    },
    select: { id: true },
  });

  return {
    balanceBefore: (after?.walletBalance ?? 0) + amount,
    balanceAfter: after?.walletBalance ?? 0,
    txId: row.id,
  };
}

/**
 * راستی‌آزمایی زنجیره دفتر کل یک کاربر:
 * هر ردیف balanceAfter == balanceBefore + amount و
 * ردیف بعدی balanceBefore == ردیف قبلی balanceAfter و
   آخرین balanceAfter == User.walletBalance فعلی.
 */
export async function verifyWalletLedger(
  tx: DbOrTx,
  userId: string
): Promise<{ ok: boolean; problems: string[]; finalBalance: number | null }> {
  const problems: string[] = [];
  const rows = await tx.walletTransaction.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { walletBalance: true },
  });
  let expected: number | null = null;
  for (const r of rows) {
    if (r.balanceBefore !== (expected ?? r.balanceBefore)) {
      problems.push(`ردیف ${r.id}: balanceBefore=${r.balanceBefore} اما انتظار ${expected}`);
    }
    if (r.balanceAfter !== r.balanceBefore + r.amount) {
      problems.push(`ردیف ${r.id}: balanceAfter ناسازگار (${r.balanceBefore} + ${r.amount} ≠ ${r.balanceAfter})`);
    }
    expected = r.balanceAfter;
  }
  if (user && rows.length && expected !== user.walletBalance) {
    problems.push(
      `آخرین balanceAfter=${expected} != walletBalance فعلی=${user.walletBalance}`
    );
  }
  return { ok: problems.length === 0, problems, finalBalance: expected };
}
