/* ================================================================
   سطوح XP — ماژول خالص (قابل استفاده در کلاینت و سرور)
   ================================================================ */

export const LEVEL_TITLES = [
  "تازه‌کار", "کاوشگر", "جستجوگر", "همراه فعال", "خریدار ماهر",
  "خبره خرید", "کاشف تخفیف‌ها", "استراتژیست خرید", "خریدار حرفه‌ای", "استاد خرید",
  "نابغه خرید", "نایب قهرمان", "قهرمان دیجی‌استور", "افسانه خرید", "ستاره دیجی‌استور",
  "الماس درخشان", "افسانه دیجی‌استور", "اسطوره", "فراتر از اسطوره", "کهکشان دیجی‌استور",
];

/** XP لازم برای رسیدن به سطح n */
export function xpForLevel(level: number): number {
  if (level <= 1) return 0;
  const n = level - 1;
  return 120 * n + 30 * n * n;
}

export function maxLevel(): number {
  return LEVEL_TITLES.length;
}

export interface LevelInfo {
  level: number;
  title: string;
  currentXp: number;
  currentLevelXp: number;
  nextLevelXp: number | null;
  toNext: number | null;
  progressPct: number;
}

export function levelOf(xp: number): LevelInfo {
  let level = 1;
  for (let l = maxLevel(); l >= 1; l--) {
    if (xp >= xpForLevel(l)) { level = l; break; }
  }
  const currentLevelXp = xpForLevel(level);
  const nextLevelXp = level < maxLevel() ? xpForLevel(level + 1) : null;
  return {
    level,
    title: LEVEL_TITLES[level - 1],
    currentXp: xp,
    currentLevelXp,
    nextLevelXp,
    toNext: nextLevelXp ? nextLevelXp - xp : null,
    progressPct: nextLevelXp
      ? Math.min(100, Math.round(((xp - currentLevelXp) / (nextLevelXp - currentLevelXp)) * 100))
      : 100,
  };
}
