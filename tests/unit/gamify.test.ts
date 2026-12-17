/* ================================================================
   Phase 8.1 — تست واحد: گیمیفیکیشن (سطوح XP + چک‌این + دوره‌ها)
   ================================================================ */
import { describe, expect, test } from "bun:test";
import { xpForLevel, levelOf, maxLevel, LEVEL_TITLES } from "../../src/lib/levels";
import { checkInDayOf, CHECKIN_REWARDS, periodKeyFor, tehranDate } from "../../src/lib/gamify";

describe("xpForLevel — منحنی XP", () => {
  test("سطح ۱ → صفر", () => {
    expect(xpForLevel(1)).toBe(0);
  });

  test("سطح ۰ و منفی → صفر", () => {
    expect(xpForLevel(0)).toBe(0);
    expect(xpForLevel(-5)).toBe(0);
  });

  test("فرمول 120n + 30n²", () => {
    // n = level - 1
    expect(xpForLevel(2)).toBe(120 + 30); // 150
    expect(xpForLevel(3)).toBe(240 + 120); // 360
    expect(xpForLevel(5)).toBe(480 + 480); // 960
    expect(xpForLevel(10)).toBe(1080 + 2430); // 3510
  });

  test("اکرامونوتون صعودی است", () => {
    let prev = 0;
    for (let l = 1; l <= maxLevel(); l++) {
      expect(xpForLevel(l)).toBeGreaterThanOrEqual(prev);
      prev = xpForLevel(l);
    }
  });
});

describe("levelOf", () => {
  test("xp صفر → سطح ۱ تازه‌کار", () => {
    const info = levelOf(0);
    expect(info.level).toBe(1);
    expect(info.title).toBe("تازه‌کار");
    expect(info.progressPct).toBe(0);
  });

  test("مرز دقیق سطح ۲ (۱۵۰ xp)", () => {
    expect(levelOf(149).level).toBe(1);
    expect(levelOf(150).level).toBe(2);
  });

  test("سطح ۲ با ۳۰۰ xp → نصف راه سطح ۳", () => {
    const info = levelOf(300); // سطح۲: 150 → سطح۳: 360
    expect(info.level).toBe(2);
    expect(info.toNext).toBe(60);
    expect(info.progressPct).toBe(Math.round(((300 - 150) / (360 - 150)) * 100));
  });

  test("بیشترین سطح → progressPct=100 و next=null", () => {
    const info = levelOf(1_000_000);
    expect(info.level).toBe(maxLevel());
    expect(info.nextLevelXp).toBeNull();
    expect(info.progressPct).toBe(100);
  });

  test("تعداد عناوین = بیشترین سطح", () => {
    expect(LEVEL_TITLES.length).toBe(maxLevel());
    expect(maxLevel()).toBeGreaterThanOrEqual(15);
  });
});

describe("checkInDayOf — چرخه ۷ روزه چک‌این", () => {
  test("استریک ۱ تا ۷ → روز ۱ تا ۷", () => {
    for (let d = 1; d <= 7; d++) expect(checkInDayOf(d)).toBe(d);
  });

  test("استریک ۸ → دوباره روز ۱ (چرخه هفتگی)", () => {
    expect(checkInDayOf(8)).toBe(1);
    expect(checkInDayOf(14)).toBe(7);
    expect(checkInDayOf(15)).toBe(1);
  });

  test("جدول جایزه ۷ روز دارد و روز ۷ شانس گردونه می‌دهد", () => {
    expect(CHECKIN_REWARDS.length).toBe(7);
    expect(CHECKIN_REWARDS[6].spins).toBeGreaterThan(0);
    // جایزه‌ها صعودی‌اند
    for (let i = 1; i < 7; i++) {
      expect(CHECKIN_REWARDS[i].points).toBeGreaterThan(CHECKIN_REWARDS[i - 1].points);
    }
  });
});

describe("دوره‌های روزانه/هفتگی (زمان تهران)", () => {
  test("tehranDate الگوی YYYY-MM-DD", () => {
    expect(tehranDate()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("periodKeyFor روزانه با d: شروع می‌شود", () => {
    expect(periodKeyFor("daily")).toMatch(/^d:\d{4}-\d{2}-\d{2}$/);
  });

  test("periodKeyFor هفتگی با w: و شماره هفته ISO", () => {
    expect(periodKeyFor("weekly")).toMatch(/^w:\d{4}-W\d{2}$/);
  });

  test("دو فراخوانی در همان روز کلید یکسان می‌دهند", () => {
    expect(periodKeyFor("daily")).toBe(periodKeyFor("daily"));
  });
});
