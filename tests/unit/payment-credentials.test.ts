/* ================================================================
   فاز امنیتی — تست واحد: رمزنگاری credentials درگاه‌ها
   سناریوها:
   • ذخیره: فقط AES-256-GCM (enc:v1:) — plaintext در JSON نیست
   • خواندن: رمزگشایی همان مقادیر را برمی‌گرداند
   • plaintext قدیمی خوانده می‌شود (compat) و برای مهاجرت علامت می‌خورد
   • کلید رمزنگاری نیست → ذخیره plaintext رد می‌شود (fail-closed)
   • رمزگشایی خراب → مقدار خالی، بدون کرش و بدون افشا
   • ماسک: مقدار خام هرگز در خروجی نیست
   ================================================================ */
import { describe, expect, test } from "bun:test";
import {
  serializeCredentials,
  parseCredentials,
  maskedCredentialView,
  maskCredential,
  encryptionAvailable,
} from "../../src/lib/payments/credentials";

describe("serializeCredentials — ذخیره رمزنگاری‌شده", () => {
  test("فیلدهای حساس با enc:v1 ذخیره می‌شوند و plaintext نیست", () => {
    const stored = serializeCredentials({
      mode: "real",
      terminalId: "12345678",
      username: "behpardakht-user",
      password: "S3cret-Pass!",
      apiKey: "aqay-key-123",
    });
    expect(stored).toContain("enc:v1:");
    expect(stored).not.toContain("behpardakht-user");
    expect(stored).not.toContain("S3cret-Pass!");
    expect(stored).not.toContain("aqay-key-123");
    expect(JSON.parse(stored).mode).toBe("real");
  });

  test("حجم محدود رمزنگاری معتبر است (round-trip)", () => {
    const creds = { mode: "real" as const, terminalId: "99998888", username: "mellat-u", password: "mellat-p" };
    const { creds: parsed } = parseCredentials(serializeCredentials(creds));
    expect(parsed).toEqual(creds);
  });
});

describe("parseCredentials — خواندن و مهاجرت", () => {
  test("plaintext قدیمی خوانده می‌شود و legacyFields پر می‌شود", () => {
    const legacy = JSON.stringify({ mode: "real", terminalId: "12345", password: "plain-pass" });
    const { creds, legacyFields } = parseCredentials(legacy);
    expect(creds.terminalId).toBe("12345");
    expect(creds.password).toBe("plain-pass");
    expect(legacyFields).toContain("terminalId");
    expect(legacyFields).toContain("password");
  });

  test("مقدار رمزنگاری‌شده با کلید اشتباه → corrupt بدون کرش/افشا", () => {
    const stored = serializeCredentials({ mode: "real", password: "the-real-secret" });
    /* شبیه‌سازی tag خراب (کلید عویض/داده دست‌کاری‌شده) */
    const record = JSON.parse(stored) as Record<string, string>;
    const parts = record.password.split(":");
    parts[3] = Buffer.from("deadbeefdeadbeef").toString("base64");
    record.password = parts.join(":");
    const corrupted = JSON.stringify(record);

    const { creds, corruptFields } = parseCredentials(corrupted);
    expect(creds.password).toBeUndefined();
    expect(corruptFields).toContain("password");
    expect(creds.mode).toBe("real");
  });

  test("رشته خراب JSON → بدون کرش، simulated", () => {
    const { creds } = parseCredentials("not-json{{");
    expect(creds.mode).toBe("simulated");
  });

  test("null/خالی → simulated", () => {
    expect(parseCredentials(null).creds.mode).toBe("simulated");
    expect(parseCredentials("").creds.mode).toBe("simulated");
  });
});

describe("maskCredential — نمایش فقط ماسک", () => {
  test("مقدار خام در ماسک نیست", () => {
    const masked = maskedCredentialView({
      mode: "real",
      terminalId: "12345678",
      password: "SuperSecretPass",
      apiKey: "aqay-abcdef123456",
    });
    expect(masked.terminalId).toBe("12••••");
    expect(masked.password).toBe("Super••••Pass");
    expect(masked.apiKey).toBe("aqay-••••3456");
    const all = JSON.stringify(masked);
    expect(all).not.toContain("SuperSecretPass");
    expect(all).not.toContain("aqay-abcdef123456");
  });

  test("مقدار کوتاه به‌شدت ماسک می‌شود", () => {
    expect(maskCredential("abc")).toBe("ab••••");
    expect(maskCredential("")).toBe("");
    expect(maskCredential(undefined)).toBe("");
  });
});

describe("encryptionAvailable — بدون کلید، ذخیره رد", () => {
  test("بدون ENCRYPTION_KEY/JWT_SECRET → serializeCredentials خطا می‌دهد (نه ذخیره plaintext)", () => {
    const savedEnc = process.env.ENCRYPTION_KEY;
    const savedJwt = process.env.JWT_SECRET;
    delete process.env.ENCRYPTION_KEY;
    delete process.env.JWT_SECRET;

    try {
      expect(encryptionAvailable()).toBe(false);
      let threw = false;
      try {
        serializeCredentials({ mode: "real", password: "no-key" });
      } catch (e: any) {
        threw = true;
        expect(String(e?.message)).toContain("ENCRYPTION_KEY_MISSING");
      }
      expect(threw).toBe(true);
    } finally {
      if (savedEnc !== undefined) process.env.ENCRYPTION_KEY = savedEnc;
      if (savedJwt !== undefined) process.env.JWT_SECRET = savedJwt;
    }
    expect(encryptionAvailable()).toBe(true);
  });
});
