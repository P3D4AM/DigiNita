import { computeShippingCost, getShippingMethod } from "@/lib/shipping";
import {
  DEFAULT_LOYALTY_RULES,
  maxRedeemable,
  pointsToToman,
  type LoyaltyRules,
} from "@/lib/loyalty";

/* ================================================================
   Phase 8.1 — منطق قیمت‌گذاری سفارش به‌صورت «ماژول خالص»

   همین فرمول‌ها قبلاً داخل POST /api/orders بودند؛ حالا یکجا
   و قابل تست واحد هستند (مسیر سفارش هم از همین‌ها استفاده
   می‌کند تا منطق هرگز از هم نپاشد).

   قواعد (عیناً مثل مسیر سفارش):
     • قیمت نهایی با تخفیف → گرد شده به نزدیک‌ترین ۱,۰۰۰ تومان
     • کوپن درصدی → گرد به ۱,۰۰۰ + سقف maxDiscount + حداکثر مبلغ سبد
     • امتیاز باشگاه → حداکثر maxRedeemPercent٪ مبلغ + سقف امتیاز کاربر
     • ارسال → computeShippingCost (رایگان بالای سقف + شهرستان + حجیم)
   ================================================================ */

/** قیمت واحد بعد از تخفیف محصول (گرد به ۱,۰۰۰ تومان — فقط وقتی تخفیف دارد) */
export function finalPriceOf(price: number, discount: number): number {
  if (!discount || discount <= 0) return Math.round(price);
  return Math.round((price * (100 - discount)) / 100 / 1000) * 1000;
}

export interface CouponLike {
  type: string; // "percent" | "fixed"
  value: number;
  maxDiscount?: number; // 0 یا خالی = بی‌سقف
}

/** مبلغ تخفیف کوپن روی یک سبد (بعد از سقف‌ها) — بدون کسر از payable */
export function couponDiscountOf(payable: number, coupon: CouponLike): number {
  let discount =
    coupon.type === "percent"
      ? Math.round((payable * coupon.value) / 100 / 1000) * 1000
      : coupon.value;
  if (coupon.maxDiscount && coupon.maxDiscount > 0) discount = Math.min(discount, coupon.maxDiscount);
  return Math.min(discount, payable);
}

export interface PricingItem {
  price: number;
  discount: number;
  qty: number;
}

export interface OrderTotalsInput {
  items: PricingItem[];
  /** کوپن اعمال‌شده (اختیاری) */
  coupon?: CouponLike | null;
  /** امتیاز درخواستی کاربر (اختیاری) */
  usePoints?: number | null;
  /** امتیاز فعلی کاربر */
  loyaltyPoints?: number;
  rules?: LoyaltyRules;
  shippingMethodId: string;
  province?: string;
}

export interface OrderTotals {
  /** جمع قیمت اصلی (بدون تخفیف) */
  total: number;
  /** جمع بعد از تخفیف محصولات */
  payable: number;
  couponDiscount: number;
  afterCoupon: number;
  /** امتیاز مصرف‌شده (بعد از سقف‌ها) */
  redeemedPoints: number;
  pointsDiscount: number;
  afterPoints: number;
  shipping: number;
  /** مبلغ نهایی قابل پرداخت */
  finalPayable: number;
  itemCount: number;
}

/**
 * خط لوله کامل قیمت‌گذاری سفارش — همان ترتیب مسیر سفارش:
   تخفیف محصولات → کوپن → امتیاز باشگاه → هزینه ارسال
 */
export function computeOrderTotals(input: OrderTotalsInput): OrderTotals {
  const rules = input.rules || DEFAULT_LOYALTY_RULES;

  let total = 0;
  let payable = 0;
  let itemCount = 0;
  for (const it of input.items) {
    const fp = finalPriceOf(it.price, it.discount);
    total += it.price * it.qty;
    payable += fp * it.qty;
    itemCount += it.qty;
  }

  const couponDiscount = input.coupon ? couponDiscountOf(payable, input.coupon) : 0;
  const afterCoupon = payable - couponDiscount;

  let redeemedPoints = 0;
  let pointsDiscount = 0;
  if (input.usePoints && (input.loyaltyPoints || 0) > 0) {
    const maxPts = maxRedeemable(afterCoupon, input.loyaltyPoints!, rules);
    const requested = Math.min(Math.floor(Number(input.usePoints) || input.loyaltyPoints!), maxPts);
    if (requested >= rules.minRedeemPoints) {
      redeemedPoints = requested;
      pointsDiscount = pointsToToman(redeemedPoints, rules);
    }
  }

  const afterPoints = Math.max(0, afterCoupon - pointsDiscount);
  const shipping = computeShippingCost(input.shippingMethodId, afterPoints, input.province, itemCount);

  return {
    total,
    payable,
    couponDiscount,
    afterCoupon,
    redeemedPoints,
    pointsDiscount,
    afterPoints,
    shipping,
    finalPayable: afterPoints + shipping,
    itemCount,
  };
}

/** برای UI — در دسترس بودن روش ارسال برای استان */
export function shippingAvailable(methodId: string, province?: string): boolean {
  const m = getShippingMethod(methodId);
  if (!m) return false;
  return !m.tehranOnly || !province || province === "تهران";
}
