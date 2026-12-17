import argon2 from "argon2";

/* ================================================================
   Hashing رمز عبور — Argon2id (استاندارد OWASP 2024)
   - argon2id: ترکیب مقاومت در برابر حملات side-channel و GPU
   - پارامترها بر اساس توصیه OWASP:
     memoryCost=19456 (19 MiB), timeCost=2, parallelism=1
   - رمزهای عبور هرگز به‌صورت plaintext ذخیره نمی‌شوند.
   ================================================================ */

export const ARGON2_OPTIONS: Parameters<typeof argon2.hash>[1] = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

/** ساخت hash امن از رمز عبور خام */
export async function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

/** راستی‌آزمایی رمز عبور خام در برابر hash ذخیره‌شده */
export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

/**
 * تشخیص اینکه رشته ذخیره‌شده از قبل hash شده است یا plaintext قدیمی.
 * الگو: $argon2id$v=19$m=...,p=...,t=...$salt$hash
 */
export function isPasswordHash(stored: string | null | undefined): boolean {
  return typeof stored === "string" && /^\$argon2(id|i|d)\$/.test(stored);
}

/**
 * راستی‌آزمایی رمز با پشتیبانی از مهاجرت تنبل (lazy migration):
 * - اگر ذخیره‌شده hash بود → argon2.verify
 * - اگر plaintext قدیمی بود → مقایسه مستقیم (برای migration موقت)
 */
export async function verifyPasswordWithLegacy(
  stored: string,
  plain: string
): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (isPasswordHash(stored)) {
    return { ok: await verifyPassword(stored, plain), needsRehash: false };
  }
  // رمز plaintext قدیمی — فقط برای مهاجرت؛ بلافاصله باید rehash شود
  return { ok: stored === plain, needsRehash: stored === plain };
}
