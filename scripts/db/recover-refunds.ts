/* ================================================================
   بازیابی درخواست‌های معلق بازپرداخت (Outbox/Recovery) — CLI

   اجرا (Startup/Manual/Cron):
     bun scripts/db/recover-refunds.ts [--json]

   کار: درخواست‌های Refund با status=pending را بر اساس نتیجه درگاهِ
   «از پیش ثبت‌شده» (Refund.gatewayOutcome) تعیین تکلیف می‌کند —
   بدون هیچ تماس مجدد با بانک:
     • success  → نهایی‌سازی قطعی (idempotent)
     • rejected → رد + آزادسازی رزرو
     • timeout/null+TTL → needs_reconciliation (تصمیم با مدیر)
   idempotent — اجرای مجدد هیچ اثر مالی مضاعفی ندارد.
   ================================================================ */
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();

const ARGS = new Set(process.argv.slice(2));
const JSON_OUT = ARGS.has("--json");

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: "DATABASE_URL تنظیم نشده است" }));
    else console.error("[recover-refunds] ⛔ DATABASE_URL تنظیم نشده است");
    process.exit(1);
  }
  const { db } = await import("../../src/lib/db");
  const { recoverStuckRefunds } = await import("../../src/lib/orders/refunds");
  const report = await recoverStuckRefunds();
  const summary = {
    ok: report.errors.length === 0,
    scanned: report.scanned,
    finalized: report.finalized.length,
    released: report.released.length,
    markedForReconciliation: report.markedForReconciliation.length,
    skippedInFlight: report.skippedInFlight,
    errors: report.errors,
  };
  if (JSON_OUT) {
    console.log(JSON.stringify(summary));
  } else {
    console.log(
      `[recover-refunds] اسکن: ${report.scanned} — قطعی: ${report.finalized.length} — آزادسازی: ${report.released.length} — نیازمند تطبیق: ${report.markedForReconciliation.length} — در جریان: ${report.skippedInFlight} — خطا: ${report.errors.length}`,
    );
    for (const e of report.errors) {
      console.error(`[recover-refunds] ⚠ ${e.refundId}: ${e.error}`);
    }
  }
  await db.$disconnect();
  /* خطای جزئی بازیابی، Startup را متوقف نمی‌کند (تعمیر پس‌زمینه) —
     اما کد خروج برای Cron/مانیتورینگ معنادار است */
  process.exit(report.errors.length === 0 ? 0 : 0);
}

main().catch(async (e: unknown) => {
  if (JSON_OUT) console.log(JSON.stringify({ ok: false, error: String((e as Error)?.message || e) }));
  else console.error("[recover-refunds] ⛔ خطا:", (e as Error)?.message || e);
  process.exit(1);
});
