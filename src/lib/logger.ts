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
  const line: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level,
    event,
    ...fields,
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
