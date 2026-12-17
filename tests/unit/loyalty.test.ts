/* ================================================================
   Phase 8.1 — تست واحد: باشگاه مشتریان (Loyalty)
   ================================================================ */
import { describe, expect, test } from "bun:test";
import {
  LOYALTY_TIERS,
  DEFAULT_LOYALTY_RULES,
  tierOf,
  nextTierOf,
  computeEarned,
  maxRedeemable,
  pointsToToman,
} from "../../src/lib/loyalty";

const R = DEFAULT_LOYALTY_RULES; // 10,000 تومان/امتیاز، ۱۰۰ تومان ارزش، سقف ۲۰٪، حداقل ۱۰ امتیاز

describe("tierOf — سطوح باشگاه", () => {
  const cases: [number, string][] = [
    [0, "member"],
    [499, "member"],
    [500, "bronze"],
    [1999, "bronze"],
    [2000, "silver"],
    [4999, "silver"],
    [5000, "gold"],
    [11999, "gold"],
    [12000, "platinum"],
    [24999, "platinum"],
    [25000, "diamond"],
    [999999, "diamond"],
  ];
  for (const [pts, tier] of cases) {
    test(`${pts} امتیاز → ${tier}`, () => {
      expect(tierOf(pts).id).toBe(tier);
    });
  }

  test("سطوح صعودی‌اند", () => {
    let prev = -1;
    for (const t of LOYALTY_TIERS) {
      expect(t.min).toBeGreaterThan(prev);
      prev = t.min;
    }
  });
});

describe("nextTierOf", () => {
  test("عضو → برنزی", () => {
    expect(nextTierOf(0)?.id).toBe("bronze");
  });
  test("برنزی → نقره‌ای", () => {
    expect(nextTierOf(500)?.id).toBe("silver");
  });
  test("الماس → null (آخرین سطح)", () => {
    expect(nextTierOf(25000)).toBeNull();
    expect(nextTierOf(100000)).toBeNull();
  });
});

describe("computeEarned — امتیاز خرید با ضریب سطح", () => {
  test("عضو (×۱): هر ۱۰ هزار تومان ۱ امتیاز", () => {
    // 1,000,000 تومان → 100 امتیاز
    expect(computeEarned(1_000_000, 0, R)).toBe(100);
  });

  test("برنزی (×۱.۱)", () => {
    expect(computeEarned(1_000_000, 500, R)).toBe(110);
  });

  test("الماس (×۲)", () => {
    expect(computeEarned(1_000_000, 25000, R)).toBe(200);
  });

  test("خرید کوچک زیر ۱۰ هزار → ۰ امتیاز (floor)", () => {
    expect(computeEarned(9_999, 0, R)).toBe(0);
  });

  test("اعشار جمع نمی‌شود — همیشه صحیح", () => {
    // نقره‌ای: 9,999,999 / 10,000 × 1.25 = 1249.99 → 1249
    expect(computeEarned(9_999_999, 2000, R)).toBe(1249);
  });
});

describe("maxRedeemable — سقف مصرف امتیاز", () => {
  test("سقف ۲۰٪ مبلغ", () => {
    // 1,000,000 × 20% = 200,000 تومان = 2,000 امتیاز
    expect(maxRedeemable(1_000_000, 100_000, R)).toBe(2_000);
  });

  test("موجودی کاربر کمتر از سقف → موجودی ملاک است", () => {
    expect(maxRedeemable(10_000_000, 300, R)).toBe(300);
  });

  test("امتیاز صفر → صفر (نه منفی)", () => {
    expect(maxRedeemable(1_000_000, 0, R)).toBe(0);
  });
});

describe("pointsToToman", () => {
  test("ارزش هر امتیاز ۱۰۰ تومان", () => {
    expect(pointsToToman(1000, R)).toBe(100_000);
    expect(pointsToToman(0, R)).toBe(0);
  });
});
