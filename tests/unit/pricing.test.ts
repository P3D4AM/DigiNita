/* ================================================================
   Phase 8.1 — تست واحد: قیمت‌گذاری (Pricing) + کوپن (خالص)
   ================================================================ */
import { describe, expect, test } from "bun:test";
import {
  finalPriceOf,
  couponDiscountOf,
  computeOrderTotals,
  shippingAvailable,
} from "../../src/lib/pricing";
import { DEFAULT_LOYALTY_RULES } from "../../src/lib/loyalty";

describe("finalPriceOf — قیمت بعد از تخفیف (گرد به ۱۰۰۰)", () => {
  test("بدون تخفیف → همان قیمت", () => {
    expect(finalPriceOf(10_000_000, 0)).toBe(10_000_000);
    expect(finalPriceOf(4_890_000, 0)).toBe(4_890_000);
  });

  test("تخفیف ۱۵٪ → گرد به نزدیک‌ترین ۱۰۰۰", () => {
    // 12,345,678 × 0.85 = 10,493,826.3 → 10,494,000
    expect(finalPriceOf(12_345_678, 15)).toBe(10_494_000);
  });

  test("تخفیف ۱۰٪ روی قیمت گرد → دقیق", () => {
    expect(finalPriceOf(10_000_000, 10)).toBe(9_000_000);
  });

  test("تخفیف ۱۰۰٪ → صفر", () => {
    expect(finalPriceOf(5_500_000, 100)).toBe(0);
  });

  test("تخفیف جزئی اعشاری همیشه به ۱۰۰۰ گرد می‌شود", () => {
    const fp = finalPriceOf(9_999_999, 33);
    expect(fp % 1000).toBe(0);
    // 9,999,999 × 0.67 = 6,699,999.33 → 6,700,000 (نزدیک‌ترین)
    expect(fp).toBe(6_700_000);
  });

  test("قیمت صفر و تخفیف صفر", () => {
    expect(finalPriceOf(0, 0)).toBe(0);
    expect(finalPriceOf(0, 50)).toBe(0);
  });
});

describe("couponDiscountOf — تخفیف کوپن", () => {
  test("کوپن درصدی ۱۰٪ با گرد به ۱۰۰۰", () => {
    // 4,890,000 × 10% = 489,000
    expect(couponDiscountOf(4_890_000, { type: "percent", value: 10 })).toBe(489_000);
  });

  test("کوپن درصدی با کسر اعشاری → گرد به ۱۰۰۰", () => {
    // 1,234,567 × 15% = 185,185.05 → 185,000
    expect(couponDiscountOf(1_234_567, { type: "percent", value: 15 })).toBe(185_000);
  });

  test("سقف maxDiscount اعمال می‌شود", () => {
    // 10% از 20,000,000 = 2,000,000 اما سقف 500,000
    expect(couponDiscountOf(20_000_000, { type: "percent", value: 10, maxDiscount: 500_000 })).toBe(500_000);
  });

  test("سقف کمتر از تخفیف واقعی نمی‌کَشد وقتی تخفیف کمتر است", () => {
    expect(couponDiscountOf(2_000_000, { type: "percent", value: 10, maxDiscount: 500_000 })).toBe(200_000);
  });

  test("کوپن مبلغی ثابت", () => {
    expect(couponDiscountOf(5_000_000, { type: "fixed", value: 300_000 })).toBe(300_000);
  });

  test("تخفیف هرگز از مبلغ سبد بیشتر نمی‌شود", () => {
    expect(couponDiscountOf(250_000, { type: "fixed", value: 1_000_000 })).toBe(250_000);
    // ۹۰٪ از ۱۸۰,۰۰۰ = ۱۶۲,۰۰۰ (نه ۱۸۰,۰۰۰)
    expect(couponDiscountOf(180_000, { type: "percent", value: 90 })).toBe(162_000);
    // ۱۵۰٪ درصد! → سقف‌دار به مبلغ سبد
    expect(couponDiscountOf(180_000, { type: "percent", value: 150 })).toBe(180_000);
  });

  test("کوپن صفر٪ → صفر", () => {
    expect(couponDiscountOf(5_000_000, { type: "percent", value: 0 })).toBe(0);
  });
});

describe("computeOrderTotals — خط لوله کامل قیمت‌گذاری", () => {
  const rules = DEFAULT_LOYALTY_RULES; // 10k/امتیاز، 100 تومان/امتیاز، سقف ۲۰٪

  test("سبد ساده بدون کوپن/امتیاز — ارسال عادی تهران بالای سقف رایگان", () => {
    const t = computeOrderTotals({
      items: [{ price: 6_000_000, discount: 0, qty: 1 }],
      shippingMethodId: "standard",
      province: "تهران",
      rules,
    });
    // 6,000,000 ≥ freeAbove(5,000,000) → ارسال رایگان
    expect(t.total).toBe(6_000_000);
    expect(t.payable).toBe(6_000_000);
    expect(t.couponDiscount).toBe(0);
    expect(t.shipping).toBe(0);
    expect(t.finalPayable).toBe(6_000_000);
    expect(t.itemCount).toBe(1);
  });

  test("سبد با تخفیف محصول + ارسال عادی شهرستان (زیر سقف رایگان)", () => {
    const t = computeOrderTotals({
      items: [
        { price: 4_890_000, discount: 5, qty: 1 }, // → 4,646,000 (گرد ۱۰۰۰)
        { price: 1_200_000, discount: 0, qty: 2 }, // → 2,400,000
      ],
      shippingMethodId: "standard",
      province: "اصفهان",
      rules,
    });
    expect(t.payable).toBe(4_646_000 + 2_400_000); // 7,046,000
    expect(t.total).toBe(4_890_000 + 2_400_000); // 7,290,000
    // 7,046,000 ≥ 5,000,000 → رایگان؛ شهرستان اضافه ندارد چون freeAbove فعال شد
    expect(t.shipping).toBe(0);
    expect(t.finalPayable).toBe(7_046_000);
  });

  test("کوپن درصدی + سقف + امتیاز + ارسال شهرستان", () => {
    const t = computeOrderTotals({
      items: [{ price: 2_000_000, discount: 0, qty: 1 }],
      coupon: { type: "percent", value: 10, maxDiscount: 150_000 },
      usePoints: 100,
      loyaltyPoints: 5000,
      shippingMethodId: "standard",
      province: " Shiraz".trim(),
      rules,
    });
    // payable = 2,000,000 | کوپن: min(200,000, 150,000) = 150,000 → afterCoupon 1,850,000
    expect(t.couponDiscount).toBe(150_000);
    expect(t.afterCoupon).toBe(1_850_000);
    // امتیاز: سقف ۲۰٪ از 1,850,000 = 370,000 تومان = 3,700 امتیاز؛ درخواست 100 → 100 امتیاز = 10,000 تومان
    expect(t.redeemedPoints).toBe(100);
    expect(t.pointsDiscount).toBe(10_000);
    expect(t.afterPoints).toBe(1_840_000);
    // ارسال عادی شهرستان زیر سقف: 49,000 + 20,000 = 69,000
    expect(t.shipping).toBe(69_000);
    expect(t.finalPayable).toBe(1_840_000 + 69_000);
  });

  test("سقف امتیاز ۲۰٪ مبلغ رعایت می‌شود", () => {
    const t = computeOrderTotals({
      items: [{ price: 1_000_000, discount: 0, qty: 1 }],
      usePoints: 999_999, // درخواست پونزی!
      loyaltyPoints: 100_000,
      shippingMethodId: "pickup", // 0
      rules,
    });
    // ۲۰٪ از 1,000,000 = 200,000 تومان = 2,000 امتیاز → فقط 2000 امتیاز مصرف می‌شود
    expect(t.redeemedPoints).toBe(2_000);
    expect(t.pointsDiscount).toBe(200_000);
    expect(t.finalPayable).toBe(800_000);
  });

  test("امتیاز زیر حداقل قابل استفاده (minRedeemPoints=10) مصرف نمی‌شود", () => {
    const t = computeOrderTotals({
      items: [{ price: 1_000_000, discount: 0, qty: 1 }],
      usePoints: 5,
      loyaltyPoints: 5,
      shippingMethodId: "pickup",
      rules,
    });
    expect(t.redeemedPoints).toBe(0);
    expect(t.pointsDiscount).toBe(0);
  });

  test("امتیاز از موجودی کاربر بیشتر نمی‌شود", () => {
    const t = computeOrderTotals({
      items: [{ price: 5_000_000, discount: 0, qty: 1 }],
      usePoints: 1_000_000, // درخواست پونزی!
      loyaltyPoints: 50, // فقط ۵۰ امتیاز دارد → 5,000 تومان (بالای min)
      shippingMethodId: "pickup",
      rules,
    });
    expect(t.redeemedPoints).toBe(50);
    expect(t.pointsDiscount).toBe(5_000);
  });

  test("قلم‌های حجیم: هر ۵ قلم +۱۵ هزار ارسال", () => {
    const t = computeOrderTotals({
      items: [{ price: 100_000, discount: 0, qty: 12 }],
      shippingMethodId: "economy",
      province: "تهران",
      rules,
    });
    // payable 1,200,000 < freeAbove(0=هرگز) → base 29,000 + ceil((12-5)/5)=2 × 15,000 = 59,000
    expect(t.shipping).toBe(29_000 + 2 * 15_000);
    expect(t.itemCount).toBe(12);
  });

  test("سبد خالی → فقط هزینه ارسال", () => {
    const t = computeOrderTotals({
      items: [],
      shippingMethodId: "express",
      province: "تهران",
      rules,
    });
    expect(t.total).toBe(0);
    expect(t.payable).toBe(0);
    expect(t.shipping).toBe(79_000);
    expect(t.finalPayable).toBe(79_000);
  });

  test("shippingAvailable — پیک فقط تهران", () => {
    expect(shippingAvailable("express", "تهران")).toBe(true);
    expect(shippingAvailable("express", "گیلان")).toBe(false);
    expect(shippingAvailable("standard", "گیلان")).toBe(true);
    expect(shippingAvailable("pickup", undefined)).toBe(true);
    expect(shippingAvailable("ناموجود", "تهران")).toBe(false);
  });
});
