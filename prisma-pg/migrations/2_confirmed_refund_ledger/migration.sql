/*
 * فاز اصلاح نهایی — دفتر بازپرداخت دوکاناله (PostgreSQL)
 * شرح کامل منطق در prisma/migrations/2_confirmed_refund_ledger/migration.sql
 * (همان Backfill محافظه‌کارانه؛ سینتکس PostgreSQL)
 *
 * ممیزی: بند قبلی (b) که برای status='refunded' کل refundAmount را قطعی
 * می‌کرد حذف شد — وضعیت قدیمی refunded سند قطعیت نیست؛ تنها شاهد قابل
 * اتکا ردیف‌های دفتری success هستند و باقیمانده بدون سند به needs_reconciliation می‌رود.
 */
-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "confirmedRefundAmount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Refund" ADD COLUMN "gatewayOutcome" TEXT;

-- Backfill (a): قطعی = جمع ردیف‌های success همان پرداخت — تنها شاهد قابل اتکا.
-- (بند اعتماد صرف به status='refunded' حذف شد — توضیح در سرآیند فایل)
UPDATE "Payment"
SET "confirmedRefundAmount" = COALESCE((
  SELECT SUM("r"."amount") FROM "Refund" "r"
  WHERE "r"."paymentId" = "Payment"."id" AND "r"."status" = 'success'
), 0);

-- Backfill (c): مواجهه بدون پشتوانه دفتری → ردیف «نیازمند تطبیق» (قابل Audit/تطبیق)
INSERT INTO "Refund" ("id", "paymentId", "amount", "status", "gateway", "reason", "message", "createdAt")
SELECT
  'legacy-' || "Payment"."id",
  "Payment"."id",
  "Payment"."refundAmount" - "Payment"."confirmedRefundAmount" - COALESCE((
    SELECT SUM("r"."amount") FROM "Refund" "r"
    WHERE "r"."paymentId" = "Payment"."id" AND "r"."status" IN ('pending', 'needs_reconciliation')
  ), 0),
  'needs_reconciliation',
  "Payment"."gateway",
  'legacy: مبلغ ثبت‌شده تاریخی بدون ردیف دفتر (Migration 2)',
  'نیازمند تطبیق دستی — پس از بررسی پنل بانک تعیین تکلیف شود',
  CURRENT_TIMESTAMP
FROM "Payment"
WHERE "Payment"."refundAmount" > 0
  AND (
    "Payment"."refundAmount" - "Payment"."confirmedRefundAmount" - COALESCE((
      SELECT SUM("r"."amount") FROM "Refund" "r"
      WHERE "r"."paymentId" = "Payment"."id" AND "r"."status" IN ('pending', 'needs_reconciliation')
    ), 0)
  ) > 0;

-- CreateIndex
CREATE INDEX "Refund_gatewayOutcome_idx" ON "Refund"("gatewayOutcome");
