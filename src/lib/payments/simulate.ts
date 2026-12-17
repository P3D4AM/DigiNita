/* ================================================================
   بانک شبیه‌سازی‌شده سندباکس (Phase 3)

   هر سه درگاه در حالت simulated از این هسته استفاده می‌کنند؛
   رفتار دقیقاً مثل یک PSP واقعی است:
     - authority یکتا صادر می‌کند (Token/RefId/track_id)
     - پرداخت فقط از طریق «صفحه بانک» (API simulate) انجام می‌شود
     - نتیجه از طریق Callback امضاشده به فروشگاه برمی‌گردد
     - verify مستقل از callback است (فروشگاه باید verify کند)

   امضای HMAC-SHA256 تضمین می‌کند Callback فقط از همین سرور
   بانک شبیه‌سازی‌شده آمده باشد (قابل جعل نیست).
   ================================================================ */

import { createHmac, randomBytes, timingSafeEqual } from "crypto";

const AUTHORITY_PREFIX: Record<string, string> = {
  saderat: "SDT",
  mellat: "MLT",
  aqaypardakht: "AQY",
};

/** راز امضای callback بانک شبیه‌سازی‌شده — از JWT_SECRET مشتق می‌شود */
function simSecret(): string {
  const base = process.env.JWT_SECRET || process.env.WS_INTERNAL_SECRET || "digistore-sim-gateway";
  return `sim-gateway:${base}`;
}

/** صدور authority یکتا توسط «بانک» */
export function generateAuthority(gatewayId: string): string {
  const prefix = AUTHORITY_PREFIX[gatewayId] || "PAY";
  return `${prefix}-${randomBytes(12).toString("hex").toUpperCase()}`;
}

/** شماره مرجع بانکی پس از پرداخت موفق */
export function generateBankReference(gatewayId: string): string {
  const prefix = (AUTHORITY_PREFIX[gatewayId] || "PAY").slice(0, 2);
  return `${prefix}RF-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

/* ---------------- امضای Callback (شبیه PSP) ---------------- */

export interface SimCallbackData {
  gateway: string;
  authority: string;
  result: "success" | "failed" | "canceled";
  reference?: string | null;
  cardPan?: string | null;
  message?: string;
  /** مبلغ به تومان — داخل امضا لحاظ می‌شود (Phase 8.5: amount mismatch غیرقابل جعل) */
  amount?: number | null;
  ts: number;
}

/** ساخت امضای HMAC روی payload مرتب‌شده */
export function signSimCallback(data: SimCallbackData): string {
  const payload = [
    data.gateway,
    data.authority,
    data.result,
    data.reference ?? "",
    data.cardPan ?? "",
    data.amount != null ? String(Math.round(data.amount)) : "",
    data.ts,
  ].join("|");
  return createHmac("sha256", simSecret()).update(payload).digest("hex");
}

/** راستی‌آزمایی امضا — timing-safe؛ سن پیام ≤ ۱۰ دقیقه */
export function verifySimCallbackSignature(
  data: SimCallbackData,
  signature: string
): { ok: boolean; reason?: string } {
  if (!signature) return { ok: false, reason: "SIGNATURE_MISSING" };
  const expected = signSimCallback(data);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, reason: "SIGNATURE_INVALID" };
  }
  if (Math.abs(Date.now() - data.ts) > 10 * 60 * 1000) {
    return { ok: false, reason: "SIGNATURE_EXPIRED" };
  }
  return { ok: true };
}

/* ---------------- هسته‌های مشترک حالت simulated ---------------- */

/**
 * پاسخ createPayment در حالت simulated:
 * بانک توکن صادر می‌کند؛ صفحه پرداخت داخل اپ (دیالوگ درگاه) است،
 * بنابراین redirectUrl نمی‌دهد و کلاینت با authority به simulate API
 * می‌رود — دقیقاً مثل فرم بانک.
 */
export function simulatedCreatePayment(
  gatewayId: string
): { authority: string; redirectUrl: null } {
  return { authority: generateAuthority(gatewayId), redirectUrl: null };
}

/**
 * verify در حالت simulated:
 * بانک «پرداخت شده» را برای authority تأیید می‌کند. بخش «پرداخت»
 * در API simulate اتفاق می‌افتد؛ اینجا فقط نتیجه بانک برگردانده
 * می‌شود (در دنیای واقعی اینجا API verify بانک صدا زده می‌شود).
 */
export function simulatedVerify(input: {
  gatewayId: string;
  authority: string;
  amount: number;
}): { ok: boolean; reference: string | null; amount: number; message: string; raw: unknown } {
  return {
    ok: true,
    reference: generateBankReference(input.gatewayId),
    amount: input.amount,
    message: "تراکنش توسط بانک شبیه‌سازی‌شده تأیید شد",
    raw: { simulated: true, gateway: input.gatewayId, authority: input.authority },
  };
}

/** بازپرداخت شبیه‌سازی‌شده */
export function simulatedRefund(gatewayId: string, amount: number): RefundSim {
  return {
    ok: true,
    reference: generateBankReference(gatewayId),
    message: `بازپرداخت ${amount.toLocaleString("fa-IR")} تومان در بانک شبیه‌سازی‌شده انجام شد`,
    raw: { simulated: true, refund: true, amount },
  };
}

interface RefundSim {
  ok: boolean;
  reference: string | null;
  message: string;
  raw: unknown;
}

/* ---------------- fetch با timeout برای حالت real ---------------- */

export async function fetchWithTimeout(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {}
): Promise<Response> {
  const { timeoutMs = 12000, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...rest, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}
