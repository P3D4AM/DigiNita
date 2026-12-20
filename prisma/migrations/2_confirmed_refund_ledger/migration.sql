/*
 * فاز اصلاح نهایی — دفتر بازپرداخت دوکاناله (SQLite)
 *
 * ۱) ستون جدید Payment.confirmedRefundAmount:
 *    فقط جمع Refundهایی که status=success دارند (بازپرداخت قطعی).
 *    Payment.refundAmount معنای «مواجهه مالی» (رزرو باز + قطعی) را نگه می‌دارد.
 *
 * ۲) ستون جدید Refund.gatewayOutcome (Outbox/بازیابی):
 *    نتیجه دریافتی از درگاه پیش از نهایی‌سازی — مبنای Recovery
 *    بدون تماس مجدد با بانک.
 *
 * ۳) Backfill «محافظه‌کارانه» — هیچ داده‌ای حذف/بازنویسی نمی‌شود:
 *    a) confirmed = Σ(success refunds) — از خود دفتر.
 *    b) Paymentهای refunded (وضعیت پایانی) → کل مبلغ ثبت‌شده قطعی
 *       (وضعیت پایانی خود سند قطعیت است؛ در غیر این صورت قفل می‌ماند).
 *    c) مابه‌التفاوت مواجهه بدون ردیف دفتر → ردیف needs_reconciliation
 *       ساخته می‌شود: «نه قطعی فرض می‌شود، نه قابل بازپرداخت مجدد» —
 *       تعیین تکلیفش با تطبیق مدیر است.
 */
-- AlterTable
ALTER TABLE "Payment" ADD COLUMN "confirmedRefundAmount" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Refund" ADD COLUMN "gatewayOutcome" TEXT;

-- Backfill (a): قطعی = جمع ردیف‌های success همان پرداخت
UPDATE "Payment"
SET "confirmedRefundAmount" = COALESCE((
  SELECT SUM("r"."amount") FROM "Refund" "r"
  WHERE "r"."paymentId" = "Payment"."id" AND "r"."status" = 'success'
), 0);

-- Backfill (b): پرداخت‌های با وضعیت پایانی refunded — ثبتِ تاریخچهای قطعی است
UPDATE "Payment"
SET "confirmedRefundAmount" = "refundAmount"
WHERE "status" = 'refunded' AND "confirmedRefundAmount" < "refundAmount";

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
