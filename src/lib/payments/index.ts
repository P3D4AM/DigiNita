/* ================================================================
   رجیستری درگاه‌های پرداخت (Phase 3.1)

   - credentials هر درگاه از Setting DB (کلید payment:<id>) خوانده
     می‌شود؛ اگر نبود از متغیرهای محیطی (استقرار VPS).
   - اگر credentials کامل و mode=real باشد → implementation واقعی؛
     در غیر این صورت بانک شبیه‌سازی‌شده سندباکس.
   - UI (gateways.ts) صرفاً متادیتای نمایشی است؛ همه رفتار مالی
     از همین رجیستری می‌گذرد.
   ================================================================ */

import type { PaymentGateway, GatewayCredentials, GatewayMode } from "./types";
import { SaderatGateway } from "./gateways/saderat";
import { MellatGateway } from "./gateways/mellat";
import { AqayPardakhtGateway } from "./gateways/aqaypardakht";

export * from "./types";

export const PAYMENT_GATEWAY_IDS = ["saderat", "mellat", "aqaypardakht"] as const;
export type PaymentGatewayId = (typeof PAYMENT_GATEWAY_IDS)[number];

/** ساخت URL مطلق Callback فروشگاه برای یک درگاه */
export function paymentCallbackUrl(gatewayId: string, baseUrl?: string): string {
  const root = baseUrl || process.env.APP_BASE_URL || process.env.NEXT_PUBLIC_APP_URL || "";
  if (root) return `${root.replace(/\/$/, "")}/api/payments/callback?gateway=${gatewayId}`;
  // در سندباکس/پشت Caddy — مسیر نسبی توسط reverse proxy همان هاست است
  return `/api/payments/callback?gateway=${gatewayId}`;
}

/** credentials پیش‌فرض از متغیرهای محیطی (VPS) */
function envCredentials(id: string): GatewayCredentials {
  switch (id) {
    case "saderat":
      return {
        mode: process.env.SADERAT_TERMINAL_ID ? "real" : "simulated",
        terminalId: process.env.SADERAT_TERMINAL_ID,
      };
    case "mellat": {
      const complete = Boolean(process.env.MELLAT_TERMINAL_ID && process.env.MELLAT_USERNAME && process.env.MELLAT_PASSWORD);
      return {
        mode: complete ? "real" : "simulated",
        terminalId: process.env.MELLAT_TERMINAL_ID,
        username: process.env.MELLAT_USERNAME,
        password: process.env.MELLAT_PASSWORD,
      };
    }
    case "aqaypardakht":
      return {
        mode: process.env.AQAYPARDAKHT_API_KEY ? "real" : "simulated",
        apiKey: process.env.AQAYPARDAKHT_API_KEY,
      };
    default:
      return { mode: "simulated" };
  }
}

/** credentials کامل از Setting DB — با کش درون‌پروسه‌ای ۶۰ ثانیه */
let credsCache: { at: number; data: Record<string, GatewayCredentials> } | null = null;

async function loadCredentials(id: string): Promise<GatewayCredentials> {
  // ۱) تنظیمات ادمین از DB (اولویت دارد)
  try {
    const { db } = await import("../db");
    const row = await db.setting.findUnique({ where: { key: `payment:${id}` } });
    if (row) {
      const parsed = JSON.parse(row.value) as GatewayCredentials;
      if (parsed && typeof parsed === "object" && parsed.mode) {
        // mode=real فقط وقتی معتبر است که credential لازم موجود باشد
        if (parsed.mode === "real") {
          const env = envCredentials(id);
          const merged = { ...env, ...parsed };
          const hasNeeded =
            id === "mellat"
              ? Boolean(merged.terminalId && merged.username && merged.password)
              : id === "aqaypardakht"
                ? Boolean(merged.apiKey || merged.merchantId)
                : Boolean(merged.terminalId);
          if (!hasNeeded) return { ...merged, mode: "simulated" };
        }
        return parsed;
      }
    }
  } catch {
    // DB در دسترس نیست → env
  }
  // ۲) متغیرهای محیطی
  return envCredentials(id);
}

export async function getPaymentGateway(id: string | null | undefined): Promise<PaymentGateway | null> {
  if (!id) return null;
  switch (id) {
    case "saderat":
      return new SaderatGateway(await loadCredentials("saderat"));
    case "mellat":
      return new MellatGateway(await loadCredentials("mellat"));
    case "aqaypardakht":
      return new AqayPardakhtGateway(await loadCredentials("aqaypardakht"));
    default:
      return null;
  }
}

/** وضعیت همه درگاه‌ها برای UI ادمین (بدون افشای credentials) */
export async function listGatewayStatuses(): Promise<
  { id: string; name: string; mode: GatewayMode; configured: boolean }[]
> {
  const names: Record<string, string> = {
    saderat: "بانک صادرات",
    mellat: "بانک ملت",
    aqaypardakht: "آقای پرداخت",
  };
  const out: { id: string; name: string; mode: GatewayMode; configured: boolean }[] = [];
  for (const id of PAYMENT_GATEWAY_IDS) {
    const creds = await loadCredentials(id);
    const configured =
      id === "mellat"
        ? Boolean(creds.terminalId && creds.username && creds.password)
        : id === "aqaypardakht"
          ? Boolean(creds.apiKey || creds.merchantId)
          : Boolean(creds.terminalId);
    out.push({ id, name: names[id], mode: creds.mode, configured });
  }
  return out;
}

/** ابطال کش credentials (بعد از تغییر تنظیمات ادمین) */
export function invalidateGatewayCredentialsCache(): void {
  credsCache = null;
}
