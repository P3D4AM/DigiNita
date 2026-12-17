import { db } from "@/lib/db";

/* ================================================================
   منطق مشترک دیدگاه‌ها و عکس خریداران
   (جدا از فایل‌های route تا import متقابل route→route پیش نیاید —
   همان خطایی که دو بار بیلد دیپلوی را شکست)
   ================================================================ */

/**
 * تأیید خرید سمت سرور — آیا این کاربر این محصول را خریده است؟
 * سفارش باید در وضعیت پرداخت‌شده/ارسال‌شده/تحویل‌شده باشد.
 * کوئری ایندکس‌دار روی OrderItem نرمال (Phase 4.4) — بدون خواندن JSON سفارش‌ها.
 */
export async function hasPurchased(userId: string, productId: string): Promise<boolean> {
  const found = await db.orderItem.findFirst({
    where: {
      productId,
      order: { userId, status: { in: ["paid", "shipped", "delivered"] } },
    },
    select: { id: true },
  });
  return Boolean(found);
}
