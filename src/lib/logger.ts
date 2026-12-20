/* ================================================================
   Phase 7.4 — Structured Logging + باکس‌بندی امن Route Handlerها

   قواعد:
     • همه لاگ‌ها «یک خط JSON» در stdout اند (قابل جمع‌آوری با
       Loki/Datadog/CloudWatch/Fluentd بدون پارس متنی)
     • هر خط: ts, level, event, requestId, userId?, route?,
       method?, status?, durationMs?, error?{message, stack?, cause?}
     • در Production جزئیات Exception هرگز به Client نمی‌رود —
       فقط { error: "خطای داخلی سرور", code: "INTERNAL" } + requestId
       (کلاینت requestId را برای پیگیری به پشتیبانی می‌دهد؛ stack
        فقط در لاگ سرور می‌ماند)
     • در Development پیام خطا برای دیباگ سریع پاس داده می‌شود.

   استفاده در Route:
     export const GET = withApi("/api/x", async (req) => { ... })
   ================================================================ */

import { NextRequest } from "next/server";
import { verifyAccessToken, bearerToken } from "@/lib/jwt";

/* ---------------- سطح‌بندی ---------------- */

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 } as const;
export type LogLevel = keyof typeof LEVELS;

function configuredLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL || "").trim().toLowerCase();
  if (raw === "debug" || raw === "info" || raw === "warn" || raw === "error") return raw;
  return process.env.NODE_ENV === "production" ? "info" : "debug";
}

function shouldLog(level: LogLevel): boolean {
  return LEVELS[level] >= LEVELS[configuredLevel()];
}

/* ================================================================
   فاز ۵ — Redaction مرکزی (هم Production هم Development)
   هیچ Secret خامی در خروجی Log ظاهر نمی‌شود؛ اطلاعات عیب‌یابی
   (requestId، مسیر، method، کد خطا، Stack پاک‌سازی‌شده) حفظ می‌شود.
   ================================================================ */

/** توکن‌های نام فیلد حساس — پس از tokenize نام کلید */
const SENSITIVE_KEY_TOKENS = new Set([
  "password", "passwd", "passphrase", "pwd", "secret", "secrets",
  "token", "tokens", "authorization", "auth", "cookie", "cookies",
  "session", "apikey", "accesskey", "privatekey", "encryption",
  "encryptionkey", "encrypt", "credential", "credentials",
  "webhooksecret", "signature", "bearer", "pgpassword",
  "databaseurl", "connectionstring", "refreshtoken", "accesstoken",
]);

/** آیا «نام فیلد» حساس است؟ (camelCase/snake/kebab به توکن می‌شکند) */
function isSensitiveKey(key: string): boolean {
  const tokens = String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .split(/[^a-zA-Z0-9]+/)
    .map((t) => t.toLowerCase())
    .filter(Boolean);
  const has = (t: string) => tokens.includes(t);
  if (tokens.some((t) => SENSITIVE_KEY_TOKENS.has(t))) return true;
  /* ترکیب‌ها: x-api-key، sessionKey، webhookKey، encryptionKey، privateKey…
     (کلیدهای عملیاتی مثل idemKey عمداً مستثنی‌اند) */
  if (has("key") && (has("api") || has("access") || has("private") || has("public") === false && false)) return true;
  if (has("key") && (has("session") || has("webhook") || has("encryption") || has("secret") || has("sign") || has("license"))) return true;
  return false;
}

/* الگوهای مقدار در متن آزاد (Error Message / Stack / مقدار رشته‌ای) */
const VALUE_PATTERNS: [RegExp, string][] = [
  /* Connection String با credential — postgres://user:pass@…، redis://:pass@… */
  [/([a-zA-Z][a-zA-Z0-9+.-]{1,30}):\/\/([^:@/\s"']+):([^@/\s"']+)@/g, "$1://$2:***@"],
  [/([a-zA-Z][a-zA-Z0-9+.-]{1,30}):\/\/:([^@/\s"']+)@/g, "$1://:***@"],
  /* هدر Authorization */
  [/\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/=]{6,}/gi, "$1 ***"],
  /* SecretBox رمزنگاری‌شده (ciphertext هم ارزش لاگی ندارد) */
  [/enc:v1:[A-Za-z0-9+/=:-]+/g, "enc:v1:***"],
  /* JWT (eyJ…) */
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g, "***JWT***"],
  /* «کلید: مقدار» / «کلید=مقدار» در متن آزاد */
  [/\b(password|passwd|passphrase|secret|token|api[-_ ]?key|access[-_ ]?key|private[-_ ]?key|credentials?)\b(\s*[:=]\s*)(?![*]{3})("[^"]{3,}"|'[^']{3,}'|[^\s;,{}"']{3,})/gi, "$1$2***"],
  /* «password is xyz» (پیام‌های خطای رایج DB/درایور) */
  [/\b(password|passwd|passphrase|secret)\b(\s+(?:is|was|are)\s+)(\S{3,})/gi, "$1$2***"],
];

/** پاک‌سازی یک رشته با الگوهای مقدار */
export function redactString(input: string): string {
  if (!input) return input;
  let out = input;
  for (const [re, replacement] of VALUE_PATTERNS) {
    try {
      out = out.replace(re, replacement);
    } catch {
      /* الگو مشکل داشت — رشته دست‌نخورده می‌ماند (بهتر از کرش لاگر) */
    }
  }
  return out;
}

/** مقدار حساس بر اساس نام فیلد — با حفظ طول برای عیب‌یابی (نه محتوا) */
function maskForField(key: string, value: unknown): unknown {
  if (value == null) return value;
  const s = String(value);
  return `***(${s.length})`;
}

const MAX_DEPTH = 6;

/** Redaction عمیق — آبجکت/آرایه/خطا/رشته؛ ناشناخته‌ها دست‌نخورده.
 *  forceMask: داخل زیردرختِ یک کلید حساس (مثل credentials) — همه
 *  رشته‌ها ماسک می‌شوند ولی «ساختار» برای عیب‌یابی حفظ می‌شود. */
export function redactValue(value: unknown, depth = 0, keyHint?: string, forceMask = false): unknown {
  if (value == null) return value;
  if (typeof value === "string") {
    if (forceMask || (keyHint && isSensitiveKey(keyHint))) return maskForField(keyHint || "sensitive", value);
    return redactString(value);
  }
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return value;
  if (typeof value === "function" || typeof value === "symbol") return undefined;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: forceMask ? "***" : redactString(value.message || ""),
      stack: forceMask ? undefined : value.stack ? redactString(value.stack) : undefined,
    };
  }
  if (Array.isArray(value)) {
    if (depth >= MAX_DEPTH) return "[…]";
    return value.map((v) => redactValue(v, depth + 1, keyHint, forceMask));
  }
  if (typeof value === "object") {
    if (depth >= MAX_DEPTH) return "[…]";
    if (value instanceof Date) return value.toISOString();
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (forceMask || isSensitiveKey(k)) {
        out[k] = redactValue(v, depth + 1, k, true);
      } else {
        out[k] = redactValue(v, depth + 1, k, false);
      }
    }
    return out;
  }
  return value;
}

/** Redaction فیلدهای یک رویداد ساختاریافته (پیش از JSON.stringify) */
function redactFields(fields: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (isSensitiveKey(k)) out[k] = redactValue(v, 0, k, true);
    else out[k] = redactValue(v, 0, k, false);
  }
  return out;
}

/* ---------------- خروجی ساختاریافته ---------------- */

export interface LogFields {
  requestId?: string;
  userId?: string | null;
  route?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  error?: {
    message: string;
    stack?: string;
  };
  [key: string]: unknown;
}

/** یک رویداد ساختاریافته — JSON تک‌خطی در stdout */
export function structLog(level: LogLevel, event: string, fields: LogFields = {}): void {
  if (!shouldLog(level)) return;
  /* فاز ۵ — Redaction مرکزی: در Production «و» Development اعمال می‌شود */
  const line: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    event,
    ...redactFields(fields as Record<string, unknown>),
  };
  try {
    process.stdout.write(JSON.stringify(line) + "\n");
  } catch {
    /* stdout بسته شده — هیچ‌کاری نکنیم */
  }
}

/** شناسه یکتای درخواست */
export function newRequestId(): string {
  return globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36);
}

/** لاگ خطای داخل catch مسیرها (جایگزین ساختاریافته console.error) */
export function logRouteError(route: string, e: unknown, extra: LogFields = {}): void {
  structLog("error", "api_error", { route, error: errorInfo(e), ...extra });
}

/* ---------------- استخراج امن خطا ---------------- */

/** پیام خطا بدون نشت داده حساس (stack جدا برگردانده می‌شود) */
export function errorInfo(e: unknown): { message: string; stack?: string } {
  if (e instanceof Error) {
    return { message: e.message || e.constructor.name, stack: e.stack };
  }
  return { message: String(e)?.slice(0, 500) || "unknown error" };
}

/** userId به‌صورت best-effort از Bearer (فقط decode رمزنگاری‌شده — بدون DB) */
function userIdFromRequest(req: NextRequest | Request): string | null {
  try {
    const token = bearerToken(req.headers);
    if (!token) return null;
    const v = verifyAccessToken(token);
    return v.valid && v.payload ? v.payload.sub : null;
  } catch {
    return null;
  }
}

/* ---------------- باکس‌بندی Route Handler ---------------- */

type Handler<Args extends unknown[]> = (
  req: NextRequest,
  ...args: Args
) => Promise<Response> | Response;

/**
 * پوشش استاندارد برای Route Handlerهای API:
 *   ۱) requestId تولید/بازپخش می‌کند (هدر x-request-id)
 *   ۲) زمان اجرا + وضعیت پاسخ را لاگ می‌کند
 *   ۳) Exception را می‌بلعد → در Production پیام عمومی، در Development پیام واقعی
 *      (جزئیات خطا همیشه در لاگ سرور کامل ثبت می‌شود)
 */
export function withApi<Args extends unknown[]>(
  route: string,
  handler: Handler<Args>
): Handler<Args> {
  return async (req: NextRequest, ...args: Args): Promise<Response> => {
    const requestId = newRequestId();
    const start = Date.now();
    const method = req.method || "GET";
    const userId = userIdFromRequest(req);

    let res: Response;
    try {
      res = await handler(req, ...args);
    } catch (e) {
      const info = errorInfo(e);
      const durationMs = Date.now() - start;
      structLog("error", "api_error", {
        requestId,
        userId,
        route,
        method,
        status: 500,
        durationMs,
        error: info,
      });
      const isProd = process.env.NODE_ENV === "production";
      const body: Record<string, unknown> = isProd
        ? { error: "خطای داخلی سرور", code: "INTERNAL", requestId }
        : { error: `خطای داخلی سرور: ${info.message}`, code: "INTERNAL", requestId };
      res = Response.json(body, {
        status: 500,
        headers: { "x-request-id": requestId, "cache-control": "no-store" },
      });
      return res;
    }

    const durationMs = Date.now() - start;
    /* لاگ دسترسی — فقط warning به بالا یا درخواست‌های کند */
    const status = res.status;
    if (status >= 500 || durationMs > 3000) {
      structLog("warn", "api_request", { requestId, userId, route, method, status, durationMs });
    } else {
      structLog("debug", "api_request", { requestId, userId, route, method, status, durationMs });
    }

    /* بازپخش requestId در پاسخ (بدون تخریب Responseهای استریمی) */
    try {
      const headers = new Headers(res.headers);
      headers.set("x-request-id", requestId);
      return new Response(res.body, { status, statusText: res.statusText, headers });
    } catch {
      return res;
    }
  };
}
