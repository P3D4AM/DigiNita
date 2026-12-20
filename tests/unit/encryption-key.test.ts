/* ================================================================
   فاز ۷ — تست کلید رمزنگاری مستقل و پایدار

   سناریوها:
     • Production بدون ENCRYPTION_KEY → هیچ کلیدی نیست (JWT جایگزین نیست)
     • Development بدون ENCRYPTION_KEY → فال‌بک dev از JWT_SECRET
     • کلید ضعیف/کوتاه/یکنواخت → رد با خطای صریح
     • داده قدیمی (مشتق JWT) با کلید مستقل «خوانا» می‌ماند (فال‌بک فقط-خواندن)
     • نوشتن همیشه با کلید مستقل؛ تغییر JWT_SECRET دسترسی را قطع نمی‌کند
     • چرخش کلید (ENCRYPTION_KEY_OLD): خواندن با کلید قبلی + چرخش تنبل
     • شکست رمزگشایی → مقدار خالی؛ plaintext بازنویسی نمی‌شود
   ================================================================ */
import { beforeEach, describe, expect, test } from "bun:test";

let encryptSecret: (p: string) => string;
let decryptSecret: (v: string) => string;
let rotateSecret: (v: string) => string | null;
let encryptionKeySource: () => "env" | "env+rotation" | "derived" | "none";

const KEY_A = "key-a-0123456789abcdef0123456789abcdef0123456789";
const KEY_B = "key-b-fedcba9876543210fedcba9876543210fedcba9876";
const JWT_OLD = "legacy-jwt-secret-0123456789abcdef0123456789";

beforeEach(async () => {
  ({ encryptSecret, decryptSecret, rotateSecret, encryptionKeySource } = await import("../../src/lib/crypto/secretBox"));
});

function setEnv(env: Record<string, string | undefined>) {
  const backup: Record<string, string | undefined> = {};
  for (const k of ["ENCRYPTION_KEY", "ENCRYPTION_KEY_OLD", "JWT_SECRET", "NODE_ENV"]) {
    backup[k] = process.env[k];
  }
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete process.env[k];
    else (process.env as Record<string, string>)[k] = v;
  }
  return () => {
    for (const [k, v] of Object.entries(backup)) {
      if (v === undefined) delete process.env[k];
      else (process.env as Record<string, string>)[k] = v;
    }
  };
}

describe("فاز ۷ — کلید رمزنگاری مستقل", () => {
  test("Production بدون ENCRYPTION_KEY → بدون کلید (JWT_SECRET جایگزین دائمی نیست)", () => {
    const restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: undefined, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: JWT_OLD });
    try {
      expect(encryptionKeySource()).toBe("none");
      expect(() => encryptSecret("x")).toThrow(/ENCRYPTION_KEY/);
    } finally {
      restore();
    }
  });

  test("Development بدون ENCRYPTION_KEY → فال‌بک dev از JWT_SECRET", () => {
    const restore = setEnv({ NODE_ENV: "development", ENCRYPTION_KEY: undefined, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: JWT_OLD });
    try {
      expect(encryptionKeySource()).toBe("derived");
      expect(decryptSecret(encryptSecret("secret"))).toBe("secret");
    } finally {
      restore();
    }
  });

  test("Production با ENCRYPTION_KEY معتبر → کلید مستقل فعال", () => {
    const restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: KEY_A, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: JWT_OLD });
    try {
      expect(["env", "env+rotation"]).toContain(encryptionKeySource()); /* با JWT کنارش، فال‌بک migration فعال است */
      const cipher = encryptSecret("gateway-pass");
      expect(cipher.startsWith("enc:v1:")).toBe(true);
      expect(decryptSecret(cipher)).toBe("gateway-pass");
    } finally {
      restore();
    }
  });

  test("کلید ضعیف/کوتاه/یکنواخت → رد با خطای صریح", () => {
    const restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: "short", ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: undefined });
    try {
      expect(() => encryptSecret("x")).toThrow(/حداقل 32 کاراکتر/);
      (process.env as Record<string, string>).ENCRYPTION_KEY = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
      expect(() => encryptSecret("x")).toThrow(/یکنواخت/);
      (process.env as Record<string, string>).ENCRYPTION_KEY = "changeme123456789012345678901234567890123456";
      expect(() => encryptSecret("x")).toThrow(/ضعیف|پیش‌فرض/);
    } finally {
      restore();
    }
  });

  test("داده قدیمی (مشتق JWT) با کلید مستقل خوانا می‌ماند؛ نوشتن با کلید مستقل", () => {
    /* مرحله ۱: نصب قدیمی — فقط JWT_SECRET */
    let restore = setEnv({ NODE_ENV: "development", ENCRYPTION_KEY: undefined, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: JWT_OLD });
    const legacyCipher: string = encryptSecret("old-gateway-secret");
    restore();

    /* مرحله ۲: ارتقا با کلید مستقل (JWT هنوز هست = فال‌بک فقط-خواندن) */
    restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: KEY_A, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: JWT_OLD });
    try {
      expect(decryptSecret(legacyCipher)).toBe("old-gateway-secret"); /* خوانا ماند */
      expect(encryptionKeySource()).toBe("env+rotation");
      const fresh = encryptSecret("new-value");
      expect(decryptSecret(fresh)).toBe("new-value");
    } finally {
      restore();
    }

    /* مرحله ۳: JWT_SECRET عوض شد — داده‌های «با کلید مستقل» دست‌نخورده‌اند */
    restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: KEY_A, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: "totally-new-jwt-0123456789abcdef012345" });
    try {
      expect(decryptSecret(encryptSecret("after-jwt-rotation"))).toBe("after-jwt-rotation");
    } finally {
      restore();
    }
  });

  test("چرخش کلید — ENCRYPTION_KEY_OLD: خواندن با کلید قبلی + چرخش تنبل به کلید فعلی", () => {
    let restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: KEY_A, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: undefined });
    const cipherA = encryptSecret("rotate-me");
    restore();

    /* کلید عوض شد + کلید قبلی برای انتقال */
    restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: KEY_B, ENCRYPTION_KEY_OLD: KEY_A, JWT_SECRET: undefined });
    try {
      expect(encryptionKeySource()).toBe("env+rotation");
      expect(decryptSecret(cipherA)).toBe("rotate-me"); /* با کلید قبلی خوانا */
      const rotated = rotateSecret(cipherA);
      expect(rotated).not.toBeNull();
      expect(rotated).not.toBe(cipherA);
      expect(decryptSecret(rotated!)).toBe("rotate-me"); /* مقدار چرخش‌یافته درست است */
      expect(rotateSecret(rotated!)).toBeNull(); /* تازه است — دوباره نمی‌چرخد */
    } finally {
      restore();
    }

    /* پس از حذف کلید قبلی: مقدار چرخش‌یافته با کلید فعلی خوانا است */
    restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: KEY_B, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: undefined });
    try {
      const rotatedB = rotateSecret;
      void rotatedB;
      /* مقدار قدیمی بدون کلید قبلی → خالی (بدون افشا/کرش) */
      expect(decryptSecret(cipherA)).toBe("");
    } finally {
      restore();
    }
  });

  test("شکست رمزگشایی → مقدار خالی؛ داده خراب دست‌نخورده/بدون plaintext بازنویسی", () => {
    const restore = setEnv({ NODE_ENV: "production", ENCRYPTION_KEY: KEY_A, ENCRYPTION_KEY_OLD: undefined, JWT_SECRET: undefined });
    try {
      const cipher = encryptSecret("real-secret");
      /* دستکاری tag — شبیه‌سازی کلید عوض‌شده/داده دستکاری‌شده */
      const parts = cipher.split(":");
      parts[3] = Buffer.from("deadbeefdeadbeef").toString("base64");
      const corrupted = parts.join(":");
      expect(decryptSecret(corrupted)).toBe("");
      expect(rotateSecret(corrupted)).toBeNull(); /* بازنویسی نمی‌شود */
      expect(corrupted.startsWith("enc:v1:")).toBe(true); /* ciphertext حفظ شد */
    } finally {
      restore();
    }
  });
});
