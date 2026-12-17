import { db } from "@/lib/db";

/* ================================================================
   سیستم امتیاز Loyalty — باشگاه مشتریان دیجی‌استور
   قواعد پیش‌فرض (قابل ویرایش از پنل ادمین → ذخیره در Setting)
   ================================================================ */

export interface LoyaltyRules {
  /** هر چند تومان خرید = ۱ امتیاز (پیش‌فرض: هر ۱۰,۰۰۰ تومان) */
  spendPerPoint: number;
  /** ارزش هر امتیاز به تومان (پیش‌فرض: ۱۰۰ تومان) */
  pointValue: number;
  /** حداکثر درصد مبلغ سفارش که می‌توان با امتیاز پرداخت کرد */
  maxRedeemPercent: number;
  /** حداقل امتیاز قابل استفاده در هر سفارش */
  minRedeemPoints: number;
}

export const DEFAULT_LOYALTY_RULES: LoyaltyRules = {
  spendPerPoint: 10000,
  pointValue: 100,
  maxRedeemPercent: 20,
  minRedeemPoints: 10,
};

/** سطوح باشگاه مشتریان — ۶ سطح VIP به سبق برندهای جهانی */
export interface LoyaltyTier {
  id: string;
  name: string;
  min: number;
  multiplier: number; // ضریب کسب امتیاز
  color: string;
  icon: string;
  benefits: string[];
}

export const LOYALTY_TIERS: LoyaltyTier[] = [
  {
    id: "member",
    name: "عضو",
    min: 0,
    multiplier: 1,
    color: "#78716c",
    icon: "User",
    benefits: ["کسب ۱ امتیاز به ازای هر ۱۰ هزار تومان خرید", "استفاده از امتیاز در پرداخت سفارش‌ها", "دسترسی به گردونه شانس و ماموریت‌های روزانه"],
  },
  {
    id: "bronze",
    name: "برنزی",
    min: 500,
    multiplier: 1.1,
    color: "#b45309",
    icon: "Medal",
    benefits: ["۱۰٪ امتیاز بیشتر از سطح عضو", "اطلاع‌رسانی زودتر از تخفیف‌ها", "۱ شانس رایگان گردونه در پایان هفته"],
  },
  {
    id: "silver",
    name: "نقره‌ای",
    min: 2000,
    multiplier: 1.25,
    color: "#64748b",
    icon: "Shield",
    benefits: ["۲۵٪ امتیاز بیشتر از سطح عضو", "هدیه تولد", "پیش‌نمایش فروش‌های ویژه قبل از عموم"],
  },
  {
    id: "gold",
    name: "طلایی",
    min: 5000,
    multiplier: 1.5,
    color: "#d97706",
    icon: "Crown",
    benefits: ["۵۰٪ امتیاز بیشتر از سطح عضو", "ارسال رایگان سفارش‌ها", "پشتیبانی اختصاصی", "دسترسی زودهنگام به فروش‌های ویژه"],
  },
  {
    id: "platinum",
    name: "پلاتینیوم",
    min: 12000,
    multiplier: 1.75,
    color: "#0d9488",
    icon: "Gem",
    benefits: ["۷۵٪ امتیاز بیشتر از سطح عضو", "ارسال رایگان اکسپرس", "پشتیبانی ویژه ۲۴/۷", "کد تخفیف اختصاصی ماهانه", "لغو مرجوعی رایگان"],
  },
  {
    id: "diamond",
    name: "الماس",
    min: 25000,
    multiplier: 2,
    color: "#0891b2",
    icon: "Diamond",
    benefits: ["۲ برابر امتیاز هر خرید", "ارسال رایگان سریع", "مدیر حساب شخصی", "کد تخفیف اختصاصی ماهانه", "دعوت به رویدادهای ویژه", "اولویت خرید در فروش‌های محدود"],
  },
];

/** کاتالوگ راه‌های کسب امتیاز — متدهای روز باشگاه‌های مشتریان جهانی */
export const EARN_CATALOG: { icon: string; title: string; points: string; xp: string }[] = [
  { icon: "🛒", title: "خرید از فروشگاه", points: "۱ امتیاز هر ۱۰ هزار تومان (× ضریب سطح)", xp: "+XP به نسبت مبلغ" },
  { icon: "⭐", title: "ثبت دیدگاه محصول", points: "+۵۰ امتیاز", xp: "+۳۰ XP" },
  { icon: "❓", title: "پرسش درباره کالا", points: "+۲۰ امتیاز", xp: "+۱۵ XP" },
  { icon: "🗳", title: "مشارکت در نظرسنجی", points: "+۱۰ امتیاز", xp: "+۵ XP" },
  { icon: "🔥", title: "حضور روزانه", points: "تا ۲۰۰ امتیاز در روز ۷", xp: "+۵ تا +۵۰ XP" },
  { icon: "🎯", title: "کامل کردن ماموریت‌ها", points: "تا ۱۰۰ امتیاز", xp: "+XP و شانس گردونه" },
  { icon: "🏆", title: "کسب نشان‌ها", points: "تا ۵۰۰ امتیاز", xp: "+XP" },
  { icon: "🎡", title: "گردونه شانس", points: "تا ۵۰۰ امتیاز", xp: "+XP و کد تخفیف" },
  { icon: "🤝", title: "معرفی دوستان", points: "+۲۰۰ امتیاز به ازای هر دوست", xp: "+۵۰ XP و ۱ شانس گردونه" },
];

export function tierOf(points: number): LoyaltyTier {
  let tier = LOYALTY_TIERS[0];
  for (const t of LOYALTY_TIERS) if (points >= t.min) tier = t;
  return tier;
}

export function nextTierOf(points: number): LoyaltyTier | null {
  return LOYALTY_TIERS.find((t) => t.min > points) ?? null;
}

/** امتیاز کسب‌شده از یک خرید با احتساب ضریب سطح کاربر */
export function computeEarned(payable: number, points: number, rules: LoyaltyRules): number {
  const tier = tierOf(points);
  return Math.floor((payable / rules.spendPerPoint) * tier.multiplier);
}

/** حداکثر امتیاز قابل استفاده در یک سفارش */
export function maxRedeemable(payable: number, points: number, rules: LoyaltyRules): number {
  const byPercent = Math.floor((payable * rules.maxRedeemPercent) / 100 / rules.pointValue);
  return Math.max(0, Math.min(points, byPercent));
}

/** ارزش ریالی امتیازها */
export function pointsToToman(points: number, rules: LoyaltyRules): number {
  return points * rules.pointValue;
}

/** بارگذاری قواعد از دیتابیس (با fallback به پیش‌فرض) */
export async function getLoyaltyRules(): Promise<LoyaltyRules> {
  try {
    const row = await db.setting.findUnique({ where: { key: "loyalty" } });
    if (!row) return DEFAULT_LOYALTY_RULES;
    const parsed = JSON.parse(row.value);
    return {
      spendPerPoint: Number(parsed.spendPerPoint) || DEFAULT_LOYALTY_RULES.spendPerPoint,
      pointValue: Number(parsed.pointValue) || DEFAULT_LOYALTY_RULES.pointValue,
      maxRedeemPercent: Number(parsed.maxRedeemPercent) || DEFAULT_LOYALTY_RULES.maxRedeemPercent,
      minRedeemPoints: Number(parsed.minRedeemPoints) || DEFAULT_LOYALTY_RULES.minRedeemPoints,
    };
  } catch {
    return DEFAULT_LOYALTY_RULES;
  }
}

export async function saveLoyaltyRules(rules: LoyaltyRules) {
  await db.setting.upsert({
    where: { key: "loyalty" },
    update: { value: JSON.stringify(rules) },
    create: { key: "loyalty", value: JSON.stringify(rules) },
  });
}
