import crypto from "crypto";

/* ================================================================
   JWT (JSON Web Token) — الگوریتم HS256
   پیاده‌سازی سبک با node:crypto بدون وابستگی خارجی.
   سازگار با استاندارد RFC 7519 (claims: sub, role, type, iat, exp)

   ⚠️ امنیت: JWT_SECRET باید از متغیر محیطی تنظیم شود.
   هیچ مقدار پیش‌فرض/ثابتی در کد وجود ندارد — نبودن Secret یعنی
   سرور بالا نمی‌آید (چک startup در instrumentation.ts انجام می‌شود).
   ================================================================ */

let cachedSecret: string | null = null;

/** خواندن Secret الزامی — در نبود آن با خطای واضح متوقف می‌شود */
export function getJwtSecret(): string {
  if (cachedSecret) return cachedSecret;
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error(
      "JWT_SECRET is required — سرور بدون این متغیر محیطی اجرا نمی‌شود. " +
        "یک Secret تصادفی حداقل ۳۲ بایتی بسازید (openssl rand -hex 32) و در .env قرار دهید."
    );
  }
  if (secret.length < 32) {
    throw new Error(
      "JWT_SECRET is too short — حداقل ۳۲ کاراکتر لازم است (پیشنهادی: openssl rand -hex 32)."
    );
  }
  cachedSecret = secret;
  return secret;
}

/** چک راه‌اندازی — آیا Secret معتبر تنظیم شده؟ (بدون پرتاب خطا) */
export function isJwtSecretConfigured(): boolean {
  const s = process.env.JWT_SECRET;
  return typeof s === "string" && s.length >= 32;
}

/** عمر توکن دسترسی: ۱۵ دقیقه */
export const ACCESS_TOKEN_TTL = 15 * 60;
/** عمر Refresh Token: ۳۰ روز */
export const REFRESH_TOKEN_TTL = 30 * 24 * 60 * 60;

export interface JwtPayload {
  sub: string; // شناسه کاربر
  role: string; // user | admin
  type: "access";
  iat: number;
  exp: number;
}

function b64url(input: Buffer | string): string {
  return Buffer.from(input)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function b64urlJson(obj: unknown): string {
  return b64url(JSON.stringify(obj));
}

function fromB64url(s: string): Buffer {
  return Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");
}

function hmac(data: string): string {
  return b64url(crypto.createHmac("sha256", getJwtSecret()).update(data).digest());
}

/** ساخت توکن امضا شده (HS256) */
export function signAccessToken(user: { id: string; role: string }, ttlSeconds = ACCESS_TOKEN_TTL): string {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "HS256", typ: "JWT" };
  const payload: JwtPayload = {
    sub: user.id,
    role: user.role,
    type: "access",
    iat: now,
    exp: now + ttlSeconds,
  };
  const head = b64urlJson(header);
  const body = b64urlJson(payload);
  const sig = hmac(`${head}.${body}`);
  return `${head}.${body}.${sig}`;
}

export interface VerifyResult {
  valid: boolean;
  expired: boolean;
  payload: JwtPayload | null;
}

/** اعتبارسنجی امضا و انقضا */
export function verifyAccessToken(token: string): VerifyResult {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return { valid: false, expired: false, payload: null };
    const [head, body, sig] = parts;
    const expected = hmac(`${head}.${body}`);
    // مقایسه زمان-ثابت برای جلوگیری از حمله timing
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, expired: false, payload: null };
    }
    const payload = JSON.parse(fromB64url(body).toString("utf8")) as JwtPayload;
    if (!payload || payload.type !== "access" || !payload.sub) {
      return { valid: false, expired: false, payload: null };
    }
    const now = Math.floor(Date.now() / 1000);
    if (payload.exp <= now) {
      return { valid: false, expired: true, payload };
    }
    return { valid: true, expired: false, payload };
  } catch {
    return { valid: false, expired: false, payload: null };
  }
}

/** خواندن توکن Bearer از هدر درخواست */
export function bearerToken(headers: Headers): string | null {
  const auth = headers.get("authorization") || headers.get("Authorization");
  if (!auth) return null;
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/* ---------- Refresh Token (نامشف + hash در DB) ---------- */

/** ساخت Refresh Token تصادفی ۲۵۶ بیتی */
export function generateRefreshToken(): string {
  return "dgr_" + crypto.randomBytes(32).toString("hex");
}

/** hash توکن برای ذخیره امن در DB (توکن خام هرگز ذخیره نمی‌شود) */
export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** ساخت راز Webhook (HMAC) */
export function generateWebhookSecret(): string {
  return "whsec_" + crypto.randomBytes(24).toString("hex");
}

/** امضای HMAC-SHA256 برای Webhook — الگوی استاندارد Stripe/GitHub */
export function webhookSignature(secret: string, timestamp: number, payload: string): string {
  const mac = crypto.createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  return `t=${timestamp},v1=${mac}`;
}

/** ساخت API Key */
export function generateApiKey(): string {
  return "dk_" + crypto.randomBytes(20).toString("hex");
}
