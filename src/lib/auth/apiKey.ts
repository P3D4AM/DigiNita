import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rateLimit";

/* ================================================================
   API Key (Phase 6.1 + 6.2)
   • ذخیره فقط SHA-256 هش — کلید خام فقط هنگام ساخت نمایش داده
     می‌شود (show once) و دیگر هرگز بازگردانی نمی‌شود.
   • Scope واقعاً اعمال می‌شود:
       requireApiKey(req, "read")  → GETها
       requireApiKey(req, "write") → POST/PATCH/DELETEها
     401 = کلید نامعتبر/غیرفعال | 403 = scope کافی نیست
   ================================================================ */

export const API_KEY_PREFIX = "dk_";
export const API_SCOPES = ["read", "write"] as const;
export type ApiScope = (typeof API_SCOPES)[number];

/** ساخت کلید خام (فقط یک‌بار به مدیر نمایش داده می‌شود) */
export function generateRawApiKey(): string {
  return API_KEY_PREFIX + crypto.randomBytes(20).toString("hex");
}

/** هش SHA-256 کلید — تنها چیزی که در DB ذخیره می‌شود */
export function hashApiKey(rawKey: string): string {
  return crypto.createHash("sha256").update(rawKey.trim()).digest("hex");
}

/** پیشوند نمایشی برای ماسک (مثلاً dk_a1b2c3d4e5…) */
export function apiKeyDisplayPrefix(rawKey: string): string {
  return rawKey.slice(0, 10);
}

export function maskApiKey(prefix: string): string {
  return prefix ? `${prefix}…` : "dk_…";
}

export interface ApiKeyRecord {
  id: string;
  name: string;
  scopes: string[];
  active: boolean;
}

export interface RequireApiKeyResult {
  ok: boolean;
  /** 401 (کلید نامعتبر) / 403 (scope ناکافی) — آماده return */
  response?: NextResponse;
  key?: ApiKeyRecord;
}

/**
 * اعتبارسنجی و اعمال scope.
 * @param scope نیازمندی این endpoint — "read" یا "write"
 * @param options.optional اگر true، نبودِ هدر کلید خطا نیست (endpoint عمومی) —
 *        ولی کلید موجود حتماً معتبر و دارای scope باید باشد.
 */
export async function requireApiKey(
  req: NextRequest,
  scope: ApiScope,
  options: { optional?: boolean } = {}
): Promise<RequireApiKeyResult> {
  const raw = req.headers.get("x-api-key");

  if (!raw) {
    if (options.optional) return { ok: true, key: undefined };
    return {
      ok: false,
      response: NextResponse.json(
        { error: "هدر X-API-Key الزامی است", code: "API_KEY_REQUIRED" },
        { status: 401 }
      ),
    };
  }

  const record = await db.apiKey.findUnique({ where: { key: hashApiKey(raw) } });

  /* سازگاری: کلیدهای plaintext قدیمی (قبل از Phase 6.1) — تطبیق مستقیم + مهاجرت تنبل */
  const legacy =
    !record &&
    raw.startsWith(API_KEY_PREFIX) &&
    (await db.apiKey.findUnique({ where: { key: raw } }).catch(() => null));
  const k = record ?? legacy;
  if (!k || !k.active) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "API Key نامعتبر یا غیرفعال است", code: "INVALID_API_KEY" },
        { status: 401 }
      ),
    };
  }

  /* مهاجرت تنبل plaintext → hash (یک‌بار) */
  if (legacy && legacy.key === raw) {
    await db.apiKey
      .update({
        where: { id: legacy.id },
        data: { key: hashApiKey(raw), keyPrefix: apiKeyDisplayPrefix(raw) },
      })
      .catch(() => {});
  }

  const scopes = (k.scopes || "read").split(",").map((s: string) => s.trim()).filter(Boolean);
  if (!scopes.includes(scope)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: `این کلید دسترسی «${scope}» ندارد (scopeهای مجاز کلید: ${scopes.join(", ")})`,
          code: "INSUFFICIENT_SCOPE",
        },
        { status: 403 }
      ),
    };
  }

  /* ثبت آخرین استفاده — fire and forget */
  db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } }).catch(() => {});

  return { ok: true, key: { id: k.id, name: k.name, scopes, active: k.active } };
}

/** Rate-limit مخصوص API Key (100/min/key) — بعد از اعتبارسنجی کلید صدا زده شود */
export async function apiKeyRateLimit(req: NextRequest, keyId: string): Promise<NextResponse | null> {
  const r = await rateLimit(req, "api", { apiKey: keyId });
  if (r.allowed) return null;
  return NextResponse.json(
    { error: "سقف مصرف API Key پر شده است. کمی بعد تلاش کنید.", code: "RATE_LIMITED" },
    {
      status: 429,
      headers: {
        "Retry-After": String(r.retryAfter),
        "X-RateLimit-Limit": String(r.limit),
        "X-RateLimit-Remaining": "0",
      },
    }
  );
}
