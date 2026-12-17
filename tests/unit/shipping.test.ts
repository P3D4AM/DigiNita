/* ================================================================
   Phase 8.1 — تست واحد: حمل و نقل (Shipping)
   ================================================================ */
import { describe, expect, test } from "bun:test";
import {
  computeShippingCost,
  estimateDelivery,
  getShippingMethod,
  generateTrackingCode,
} from "../../src/lib/shipping";

describe("computeShippingCost", () => {
  test("پیک تهران — هزینه پایه ۷۹,۰۰۰، بدون سقف رایگان", () => {
    expect(computeShippingCost("express", 100_000_000, "تهران", 1)).toBe(79_000);
    // حتی خرید خیلی زیاد → پیک رایگان نمی‌شود (freeAbove=0)
    expect(computeShippingCost("express", 999_999_999, "تهران", 1)).toBe(79_000);
  });

  test("ارسال عادی تهران — زیر سقف رایگان", () => {
    expect(computeShippingCost("standard", 1_000_000, "تهران", 1)).toBe(49_000);
  });

  test("ارسال عادی تهران — بالای سقف ۵ میلیون → رایگان", () => {
    expect(computeShippingCost("standard", 5_000_000, "تهران", 1)).toBe(0);
    expect(computeShippingCost("standard", 4_999_999, "تهران", 1)).toBe(49_000);
  });

  test("شهرستان: عادی +۲۰,۰۰۰ — اقتصادی +۲۰,۰۰۰", () => {
    expect(computeShippingCost("standard", 1_000_000, "خراسان رضوی", 1)).toBe(69_000);
    expect(computeShippingCost("economy", 1_000_000, "فارس", 1)).toBe(49_000);
  });

  test("پیک برای شهرستان هزینه اضافه ندارد (مسیر سفارش اجازه نمی‌دهد)", () => {
    // express فقط تهران است؛ اگر مستقیم صدا زده شود +۲۰,۰۰۰ نمی‌گیرد
    expect(computeShippingCost("express", 500_000, "یزد", 1)).toBe(79_000);
  });

  test("تحویل حضوری همیشه رایگان", () => {
    expect(computeShippingCost("pickup", 0, "تهران", 50)).toBe(0);
  });

  test("کالای حجیم: تا ۵ قلم بدون اضافه، بعدش هر ۵ قلم +۱۵,۰۰۰", () => {
    expect(computeShippingCost("standard", 1_000_000, "تهران", 5)).toBe(49_000);
    expect(computeShippingCost("standard", 1_000_000, "تهران", 6)).toBe(64_000);
    expect(computeShippingCost("standard", 1_000_000, "تهران", 10)).toBe(64_000);
    expect(computeShippingCost("standard", 1_000_000, "تهران", 11)).toBe(79_000);
  });

  test("شهرستان + حجیم با هم جمع می‌شوند", () => {
    // 49,000 + 20,000 + 2×15,000 = 99,000 برای ۱۲ قلم
    expect(computeShippingCost("standard", 1_000_000, "آذربایجان شرقی", 12)).toBe(99_000);
  });

  test("روش ناموجود → پیش‌فرض ۴۹,۰۰۰", () => {
    expect(computeShippingCost("teleport", 1_000_000, "تهران", 1)).toBe(49_000);
  });
});

describe("estimateDelivery", () => {
  test("عادی تهران با ۲ روز آماده‌سازی → ۴ تا ۶ روز کاری", () => {
    const e = estimateDelivery("standard", 2, "تهران");
    expect(e.minDays).toBe(4);
    expect(e.maxDays).toBe(6);
  });

  test("عادی شهرستان با ۰ روز آماده‌سازی → ۳ تا ۵ روز کاری", () => {
    const e = estimateDelivery("standard", 0, "کرمان");
    expect(e.minDays).toBe(3);
    expect(e.maxDays).toBe(5);
  });

  test("پیک تهران: امروز تا فردا (min=0)", () => {
    const e = estimateDelivery("express", 0, "تهران");
    expect(e.minDays).toBe(0);
    expect(e.label).toContain("امروز");
  });

  test("روش ناموجود → پیش‌فرض ۲ تا ۴", () => {
    const e = estimateDelivery("ناموجود", 0);
    expect(e.minDays).toBe(2);
    expect(e.maxDays).toBe(4);
  });
});

describe("متفرقه", () => {
  test("getShippingMethod چهار روش دارد", () => {
    for (const id of ["express", "standard", "economy", "pickup"]) {
      expect(getShippingMethod(id)?.id).toBe(id);
    }
    expect(getShippingMethod("nope")).toBeUndefined();
  });

  test("generateTrackingCode الگوی شرکت حمل را می‌سازد", () => {
    const code = generateTrackingCode("post_express");
    expect(code).toBeTruthy();
    expect(code.length).toBeGreaterThanOrEqual(10);
  });
});
