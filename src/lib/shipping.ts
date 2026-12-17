/* ================================================================
   ماژول حمل و نقل پیشرفته — کتابخانه خالص (قابل استفاده در سرور و کلاینت)
   شامل: روش‌های ارسال، شرکت‌های حمل، محاسبه هزینه و زمان تحویل
   ================================================================ */

export interface ShippingMethod {
  id: string;
  title: string;
  desc: string;
  icon: string;
  baseCost: number;
  /** [حداقل، حداکثر] روز کاری برای تهران */
  tehranDays: [number, number];
  /** روز کاری برای شهرستان */
  otherDays: [number, number];
  /** فقط تهران (پیک) */
  tehranOnly: boolean;
  /** ارسال رایگان برای این روش در سقف خرید مشخص (۰ = هرگز) */
  freeAbove: number;
}

export const SHIPPING_METHODS: ShippingMethod[] = [
  {
    id: "express",
    title: "ارسال فوری (پیک دیجی‌استور)",
    desc: "تحویل همان روز یا روز بعد — فقط تهران",
    icon: "⚡",
    baseCost: 79000,
    tehranDays: [0, 1],
    otherDays: [0, 1],
    tehranOnly: true,
    freeAbove: 0,
  },
  {
    id: "standard",
    title: "ارسال عادی (پست پیشتاز / تیپاکس)",
    desc: "پرکاربردترین روش ارسال با پوشش سراسری",
    icon: "🚚",
    baseCost: 49000,
    tehranDays: [2, 4],
    otherDays: [3, 5],
    tehranOnly: false,
    freeAbove: 5000000,
  },
  {
    id: "economy",
    title: "ارسال اقتصادی (پست معمولی)",
    desc: "اقتصادی‌ترین روش برای خریدهای غیرعجله",
    icon: "🐌",
    baseCost: 29000,
    tehranDays: [4, 7],
    otherDays: [5, 9],
    tehranOnly: false,
    freeAbove: 0,
  },
  {
    id: "pickup",
    title: "تحویل حضوری از انبار",
    desc: "دریافت از انبار مرکزی تهران — بدون هزینه",
    icon: "🏬",
    baseCost: 0,
    tehranDays: [1, 2],
    otherDays: [1, 2],
    tehranOnly: false,
    freeAbove: 0,
  },
];

export function getShippingMethod(id: string): ShippingMethod | undefined {
  return SHIPPING_METHODS.find((m) => m.id === id);
}

export const SHIPPING_METHOD_LABELS: Record<string, string> = {
  express: "ارسال فوری (پیک)",
  standard: "ارسال عادی (پیشتاز)",
  economy: "ارسال اقتصادی",
  pickup: "تحویل حضوری",
};

/* ---------- شرکت‌های حمل ---------- */
export interface Carrier {
  id: string;
  name: string;
  company: string;
  color: string;
  logo: string;
  desc: string;
  trackingUrl: string; // الگوی پیگیری
}

export const CARRIERS: Carrier[] = [
  { id: "post_express", name: "پست پیشتاز", company: "شرکت ملی پست", color: "#0ea5e9", logo: "📮", desc: "پوشش سراسری، ۲ تا ۵ روز کاری", trackingUrl: "https://tracking.post.ir/?code={code}" },
  { id: "post", name: "پست معمولی", company: "شرکت ملی پست", color: "#16a34a", logo: "✉️", desc: "اقتصادی، ۴ تا ۹ روز کاری", trackingUrl: "https://tracking.post.ir/?code={code}" },
  { id: "tipax", name: "تیپاکس", company: "Tpax Co.", color: "#f59e0b", logo: "📦", desc: "حمل سریع بین‌شهری، ۲ تا ۴ روز کاری", trackingUrl: "https://tipax.ir/track/{code}" },
  { id: "chapar", name: "چاپار", company: "Chapar", color: "#8b5cf6", logo: "🚛", desc: "حمل جاده‌ای با بیمه، ۲ تا ۵ روز کاری", trackingUrl: "https://chapar.ir/trace/{code}" },
  { id: "peyk", name: "پیک دیجی‌استور", company: "DigiExpress", color: "#ef4056", logo: "🛵", desc: "پیک موتوری تهران — همان روز", trackingUrl: "" },
];

export function getCarrier(id: string): Carrier | undefined {
  return CARRIERS.find((c) => c.id === id);
}

/* ---------- وضعیت‌های مرسوله ---------- */
export const SHIPMENT_STATUSES: { id: string; label: string; color: string; icon: string }[] = [
  { id: "registered", label: "ثبت مرسوله", color: "text-muted-foreground bg-secondary", icon: "📋" },
  { id: "packed", label: "بسته‌بندی شد", color: "text-violet-600 bg-violet-500/10", icon: "📦" },
  { id: "picked_up", label: "تحویل به پیک/پست", color: "text-blue-500 bg-blue-500/10", icon: "🚚" },
  { id: "in_transit", label: "در مسیر", color: "text-amber-600 bg-amber-500/10", icon: "🛣️" },
  { id: "out_for_delivery", label: "تحویل به پیک محلی", color: "text-orange-500 bg-orange-500/10", icon: "🛵" },
  { id: "delivered", label: "تحویل شد", color: "text-success bg-success/10", icon: "✅" },
  { id: "failed", label: "ناموفق", color: "text-digi bg-digi/10", icon: "⚠️" },
];

export function shipmentStatusInfo(id: string) {
  return SHIPMENT_STATUSES.find((s) => s.id === id) || SHIPMENT_STATUSES[0];
}

/** ترتیب طبیعی چرخه وضعیت برای تایم‌لاین */
export const SHIPMENT_FLOW = ["registered", "packed", "picked_up", "in_transit", "out_for_delivery", "delivered"];

/* ---------- محاسبه هزینه ارسال ---------- */
export function computeShippingCost(
  methodId: string,
  payable: number,
  province?: string,
  itemCount = 1
): number {
  const method = getShippingMethod(methodId);
  if (!method) return 49000;
  if (method.id === "pickup") return 0;
  if (method.freeAbove > 0 && payable >= method.freeAbove) return 0;
  let cost = method.baseCost;
  // شهرستان: افزودن هزینه ارسال به استان (+۲۰هزار برای روش عادی و اقتصادی)
  if (province && province !== "تهران" && method.id !== "express") cost += 20000;
  // کالاهای حجیم: هر ۵ قلم اضافه +۱۵ هزار
  if (itemCount > 5) cost += Math.ceil((itemCount - 5) / 5) * 15000;
  return cost;
}

/* ---------- تخمین زمان تحویل ---------- */
export interface DeliveryEstimate {
  minDays: number; // روز کاری از امروز (شامل آماده‌سازی)
  maxDays: number;
  label: string; // مثلاً «۳ تا ۵ روز کاری»
}

export function estimateDelivery(
  methodId: string,
  preparationDays: number,
  province?: string
): DeliveryEstimate {
  const method = getShippingMethod(methodId);
  if (!method) return { minDays: 2, maxDays: 4, label: "۲ تا ۴ روز کاری" };
  const isTehran = !province || province === "تهران";
  const [tMin, tMax] = isTehran ? method.tehranDays : method.otherDays;
  const min = method.tehranOnly && !isTehran ? tMin : preparationDays + tMin;
  const max = preparationDays + tMax;
  return {
    minDays: min,
    maxDays: max,
    label: min === 0 ? `امروز تا ${fa(max + 1)} روز کاری` : `${fa(min)} تا ${fa(max)} روز کاری`,
  };
}

/* ---------- بازه‌های ساعتی تحویل ---------- */
export const DELIVERY_SLOTS: { id: string; label: string; extra: number }[] = [
  { id: "9-13", label: "۹ صبح تا ۱۳", extra: 0 },
  { id: "13-17", label: "۱۳ تا ۱۷", extra: 0 },
  { id: "17-21", label: "۱۷ تا ۲۱", extra: 0 },
  { id: "morning-early", label: "ساعت ۹ صبح (فوری)", extra: 25000 },
];

export function getSlotLabel(id?: string | null): string {
  return DELIVERY_SLOTS.find((s) => s.id === id)?.label || id || "";
}

/* ---------- تولید کد رهگیری ---------- */
export function generateTrackingCode(carrierId: string): string {
  const prefix = getCarrier(carrierId)?.company.slice(0, 2).toUpperCase() || "DS";
  const n = Date.now().toString().slice(-9) + Math.floor(Math.random() * 90 + 10);
  return `${prefix}${n}`;
}

/* ---------- تاریخ‌های قابل انتخاب تحویل (۶ روز آینده) ---------- */
export function nextDeliveryDates(count = 6): { iso: string; weekday: string; dayLabel: string; monthLabel: string }[] {
  const fmt = new Intl.DateTimeFormat("fa-IR", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Tehran" });
  const out: { iso: string; weekday: string; dayLabel: string; monthLabel: string }[] = [];
  for (let i = 1; i <= count; i++) {
    const d = new Date();
    d.setDate(d.getDate() + i);
    const parts = fmt.formatToParts(d);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    out.push({
      iso: d.toISOString(),
      weekday: get("weekday"),
      dayLabel: get("day"),
      monthLabel: get("month"),
    });
  }
  return out;
}

/* ---------- عدد فارسی (بدون وابستگی، برای این فایل خالص) ---------- */
function fa(n: number | string): string {
  return String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
}
