const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

/** Convert Latin digits in any string/number to Persian digits */
export function fa(input: string | number): string {
  return String(input).replace(/\d/g, (d) => FA_DIGITS[Number(d)]);
}

/** Format price with thousand separators + Persian digits: 89900000 -> ۸۹,۹۰۰,۰۰۰ */
export function formatPrice(n: number): string {
  return fa(n.toLocaleString("en-US").replace(/,/g, "،"));
}

/** Price after discount percent */
export function finalPrice(price: number, discount: number): number {
  if (!discount) return price;
  return Math.round((price * (100 - discount)) / 100 / 1000) * 1000;
}

/** Format date to Persian (Jalali) relative or absolute */
export function formatDate(date: string | Date): string {
  const d = new Date(date);
  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(d);
}

/** Short relative time in Persian */
export function timeAgo(date: string | Date): string {
  const diff = Date.now() - new Date(date).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${fa(Math.max(1, mins))} دقیقه پیش`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${fa(hours)} ساعت پیش`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${fa(days)} روز پیش`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${fa(weeks)} هفته پیش`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${fa(months)} ماه پیش`;
  return `${fa(Math.floor(months / 12))} سال پیش`;
}

export const IRAN_PROVINCES = [
  "تهران", "البرز", "اصفهان", "خراسان رضوی", "فارس", "آذربایجان شرقی",
  "آذربایجان غربی", "گیلان", "مازندران", "خوزستان", "کرمان", "یزد",
  "قم", "مرکزی", "هرمزگان", "کرمانشاه", "سیستان و بلوچستان", "اردبیل",
  "لرستان", "همدان", "زنجان", "قزوین", "کردستان", "بوشهر", "گلستان",
  "سمنان", "خراسان شمالی", "خراسان جنوبی", "چهارمحال و بختیاری",
  "کهگیلویه و بویراحمد", "ایلام",
];
