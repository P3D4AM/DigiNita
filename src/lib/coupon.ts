import { db } from "@/lib/db";

export interface CouponResult {
  ok: boolean;
  error?: string;
  coupon?: {
    code: string;
    title: string;
    type: string;
    value: number;
    discount: number;
    id: string;
  };
}

/**
 * Shared server-side coupon validation used by:
 *  - POST /api/coupons (preview discount in cart)
 *  - POST /api/orders  (re-validate & apply at order time)
 */
export async function validateCoupon(code: unknown, payable: number): Promise<CouponResult> {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return { ok: false, error: "کد تخفیف را وارد کنید" };

  const coupon = await db.coupon.findUnique({ where: { code: normalized } });
  if (!coupon) return { ok: false, error: "کد تخفیف یافت نشد" };
  if (!coupon.active) return { ok: false, error: "این کد تخفیف غیرفعال است" };
  if (coupon.expiresAt && coupon.expiresAt < new Date()) {
    return { ok: false, error: "مهلت استفاده از این کد تخفیف به پایان رسیده است" };
  }
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
    return { ok: false, error: "ظرفیت استفاده از این کد تکمیل شده است" };
  }
  if (payable < coupon.minAmount) {
    return {
      ok: false,
      error: `حداقل مبلغ سبد خرید برای این کد باید ${coupon.minAmount.toLocaleString("fa-IR")} تومان باشد`,
    };
  }

  let discount =
    coupon.type === "percent"
      ? Math.round((payable * coupon.value) / 100 / 1000) * 1000
      : coupon.value;
  if (coupon.maxDiscount > 0) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(discount, payable);

  return {
    ok: true,
    coupon: {
      id: coupon.id,
      code: coupon.code,
      title: coupon.title,
      type: coupon.type,
      value: coupon.value,
      discount,
    },
  };
}
