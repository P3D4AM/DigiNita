/* ================================================================
   Phase 2.2 مالی — صدور «شناسه عددی سفارش پذیرنده»

   bpPayRequest ملت به‌عنوان orderId یک عدد (long) می‌خواهد؛
   Payment.id ما cuid رشته‌ای است. این ماژول ستون عددی یکتای
   Payment.gatewayOrderId را صادر می‌کند:

     - یکتا در سطح سیستم (unique index)
     - یک‌بار صادر، برای همیشه به همان Payment سنجاق است
     - Verify/Reversal ملت دقیقاً همین عدد را می‌بینند (منطق واحد)

   تخصیص: MAX(gatewayOrderId)+1 با retry روی برخورد یکتایی —
   در تک‌پروسه با semaphore تراکنش سفارش عملاً سریال است؛
   چندپروسه/چندسرور را همان retry پوشش می‌دهد.
   ================================================================ */

import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;
type DbOrTx = Tx | { payment: { aggregate: any; create: any; update: any } };

/** پایه شروع شناسه‌ها — از اعداد کوچک دور می‌شویم تا با
 *  شناسه‌های اداری/قدیمی تصادفی تداخل معنایی نداشته باشد */
const BASE = 100_000;

/**
 * صدور شناسه عددی یکتا — باید «داخل تراکنش ساخت Payment» صدا
 * زده شود تا با insert همان تراکنش اتمیک باشد.
 * روی برخورد یکتایی P2002 خطا می‌دهد؛ caller با retry دوباره
 * می‌گیرد (تصادم فقط در چندپروسه ممکن است).
 */
export async function nextGatewayOrderId(tx: DbOrTx): Promise<number> {
  const agg = await tx.payment.aggregate({
    _max: { gatewayOrderId: true },
  });
  const max = (agg as any)._max?.gatewayOrderId ?? null;
  const candidate = Math.max(Number(max) || 0, BASE) + 1;
  return candidate;
}
