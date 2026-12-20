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

import { PAYMENT_GATEWAY_IDS } from "./types";

export * from "./types";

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

/** credentials کامل از Setting DB — با کش درون‌پروسه‌ای ۶۰ ثانیه
 *  (Phase امنیتی: خواندن/نوشتن credentials فقط از لایه مرکزی
 *   credentials.ts می‌گذرد — decrypt در همان لایه) */
let credsCache: { at: number; data: Record<string, GatewayCredentials> } | null = null;
const CREDS_CACHE_TTL_MS = 60_000;

async function loadCredentials(id: string): Promise<GatewayCredentials> {
  const now = Date.now();
  if (credsCache && now - credsCache.at < CREDS_CACHE_TTL_MS && credsCache.data[id]) {
    return credsCache.data[id];
  }

  // ۱) تنظیمات ادمین از DB (اولویت دارد) — رمزنگاری‌شده/با lazy migration
  try {
    const { readGatewayCredentials } = await import("./credentials");
    const creds = await readGatewayCredentials(id);
    if (creds && typeof creds === "object" && creds.mode) {
      // mode=real فقط وقتی معتبر است که credential لازم موجود باشد
      if (creds.mode === "real") {
        const env = envCredentials(id);
        const merged = { ...env, ...creds };
        const hasNeeded =
          id === "mellat"
            ? Boolean(merged.terminalId && merged.username && merged.password)
            : id === "aqaypardakht"
              ? Boolean(merged.apiKey || merged.merchantId)
              : Boolean(merged.terminalId);
        const final = hasNeeded ? merged : { ...merged, mode: "simulated" as const };
        credsCache = { at: now, data: { ...(credsCache?.data || {}), [id]: final } };
        return final;
      }
      credsCache = { at: now, data: { ...(credsCache?.data || {}), [id]: creds } };
      return creds;
    }
  } catch (e) {
    // DB در دسترس نیست → env
    const { structLog } = await import("@/lib/logger");
    structLog("warn", "gateway_credentials_read_failed", {
      route: "payments/index",
      gateway: id,
      error: { message: (e as Error)?.message || "" },
    });
  }
  // ۲) متغیرهای محیطی
  const env = envCredentials(id);
  credsCache = { at: now, data: { ...(credsCache?.data || {}), [id]: env } };
  return env;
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

/** وضعیت همه درگاه‌ها برای UI ادمین — بدون افشای credentials
 *  (فقط مقادیر ماسک‌شده + وضعیت پیکربندی) */
export async function listGatewayStatuses(): Promise<
  {
    id: string;
    name: string;
    mode: GatewayMode;
    configured: boolean;
    masked: Record<string, string>;
    encrypted: boolean;
  }[]
> {
  const names: Record<string, string> = {
    saderat: "بانک صادرات",
    mellat: "بانک ملت",
    aqaypardakht: "آقای پرداخت",
  };
  const { maskedCredentialView } = await import("./credentials");
  const out: {
    id: string;
    name: string;
    mode: GatewayMode;
    configured: boolean;
    masked: Record<string, string>;
    encrypted: boolean;
  }[] = [];
  for (const id of PAYMENT_GATEWAY_IDS) {
    const creds = await loadCredentials(id);
    const configured =
      id === "mellat"
        ? Boolean(creds.terminalId && creds.username && creds.password)
        : id === "aqaypardakht"
          ? Boolean(creds.apiKey || creds.merchantId)
          : Boolean(creds.terminalId);
    out.push({
      id,
      name: names[id],
      mode: creds.mode,
      configured,
      /* فقط ماسک — مقدار خام هرگز به UI برنمی‌گردد */
      masked: maskedCredentialView(creds),
      encrypted: true,
    });
  }
  return out;
}

/** ابطال کش credentials (بعد از تغییر تنظیمات ادمین) */
export function invalidateGatewayCredentialsCache(): void {
  credsCache = null;
}
