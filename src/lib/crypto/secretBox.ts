import crypto from "crypto";

/* ================================================================
   SecretBox — رمزنگاری در سکون (Encryption at Rest) — Phase 6.5
   برای رازهایی که برای «امضا» به مقدار خام نیاز دارند (مثل
   Webhook Secret) و بنابراین هش مناسب نیستند.

   الگوریتم: AES-256-GCM
   کلید: ENCRYPTION_KEY (۳۲ بایت+) یا مشتق HKDF از JWT_SECRET
   قالب:  enc:v1:<iv_b64>:<tag_b64>:<ciphertext_b64>
   سازگاری: مقادیر بدون پیشوند enc:v1: plaintext قدیمی فرض
   می‌شوند (مهاجرت تنبل در نقطه خواندن/نوشتن).
   ================================================================ */

const PREFIX = "enc:v1:";
const ALGO = "aes-256-gcm";

let cachedKey: Buffer | null = null;

function deriveKey(): Buffer {
  if (cachedKey) return cachedKey;

  const explicit = process.env.ENCRYPTION_KEY;
  if (explicit && explicit.length >= 32) {
    cachedKey = crypto.createHash("sha256").update(explicit).digest();
    return cachedKey;
  }

  /* HKDF از JWT_SECRET — JWT_SECRET اجباری است (Phase 0.2) */
  const jwtSecret = process.env.JWT_SECRET || "";
  if (!jwtSecret) {
    throw new Error("ENCRYPTION_KEY یا JWT_SECRET برای رمزنگاری رازها لازم است");
  }
  const derived = crypto.hkdfSync("sha256", jwtSecret, "digistore-salt-v1", "digistore:secretbox:v1", 32);
  cachedKey = Buffer.from(derived as unknown as Uint8Array);
  return cachedKey;
}

export function isEncrypted(value: string): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/** رمزنگاری مقدار خام → رشته enc:v1:… */
export function encryptSecret(plain: string): string {
  if (!plain || isEncrypted(plain)) return plain;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, deriveKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}

/** رمزگشایی — مقادیر plaintext قدیمی بدون تغییر برمی‌گردند */
export function decryptSecret(value: string): string {
  if (!value || !isEncrypted(value)) return value;
  try {
    /* قالب: enc:v1:<iv>:<tag>:<ct> → دو جزء اول باید رد شوند */
    const parts = value.split(":");
    const ivB64 = parts[2];
    const tagB64 = parts[3];
    const ctB64 = parts[4];
    const decipher = crypto.createDecipheriv(ALGO, deriveKey(), Buffer.from(ivB64, "base64"));
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const pt = Buffer.concat([decipher.update(Buffer.from(ctB64, "base64")), decipher.final()]);
    return pt.toString("utf8");
  } catch {
    /* کلید عویض شده یا داده خراب — راز قابل استفاده نیست */
    return "";
  }
}

/** ماسک نمایشی برای UI ادمین — مقدار خام آشکار نمی‌شود */
export function maskSecret(value: string): string {
  const plain = decryptSecret(value);
  if (!plain) return "••••••••";
  if (plain.length <= 8) return `${plain.slice(0, 2)}••••`;
  return `${plain.slice(0, 5)}••••${plain.slice(-4)}`;
}

/** آیا کلید رمزنگاری از ENCRYPTION_KEY مستقل آمده؟ (برای گزارش وضعیت) */
export function encryptionKeySource(): "env" | "derived" | "none" {
  if (process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.length >= 32) return "env";
  if (process.env.JWT_SECRET) return "derived";
  return "none";
}
