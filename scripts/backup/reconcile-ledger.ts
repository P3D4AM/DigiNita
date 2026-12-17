/* ================================================================
   هم‌ترازسازی دفتر کل کیف پول با مانده‌ها (Phase 7.6)

   مانده‌های seed قدیمی (قبل از Phase 2) ردیف دفتر کل ندارند؛
   این اسکریپت برای هر کاربر ناسازگار یک ردیف «مانده افتتاحیه»
   از نوع admin_adjustment درج می‌کند تا این نامغیورت همیشه برقرار باشد:
     SUM(WalletTransaction.amount) == User.walletBalance
   (پایهٔ تست Restore و سلامت مالی)
   Idempotent است — اجرای دوباره تغییری نمی‌دهد.
   ================================================================ */
import { PrismaClient } from "@prisma/client";
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();
const db = new PrismaClient();

async function main() {
  const users = await db.user.findMany({
    select: { id: true, phone: true, walletBalance: true, walletTxs: { select: { amount: true } } },
  });

  let fixed = 0;
  for (const u of users) {
    const ledgerSum = u.walletTxs.reduce((s, t) => s + t.amount, 0);
    const diff = u.walletBalance - ledgerSum;
    if (diff === 0) continue;
    await db.walletTransaction.create({
      data: {
        userId: u.id,
        type: "admin_adjustment",
        amount: diff,
        balanceBefore: ledgerSum,
        balanceAfter: u.walletBalance,
        description: "مانده افتتاحیه — هم‌ترازسازی دفتر کل با مانده (یک‌بار)",
      },
    });
    fixed++;
    console.log(`  ${u.phone}: ردیف افتتاحیه ${diff > 0 ? "+" : ""}${diff.toLocaleString("fa-IR")} تومان درج شد`);
  }

  // راستی‌آزمایی نهایی
  const bad = await db.$queryRawUnsafe(
    `SELECT COUNT(*) AS c FROM "User" u WHERE u.walletBalance <> COALESCE((SELECT SUM(amount) FROM "WalletTransaction" w WHERE w.userId = u.id), 0)`
  ) as any;
  console.log(`\nنتیجه: ${fixed} کاربر هم‌تراز شد — ناسازگاری باقی‌مانده: ${bad[0]?.c ?? bad?.c ?? "?"}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
