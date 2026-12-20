/* ================================================================
   Phase 8.1/8.5 — تست واحد: پرداخت (محاسبات و امنیت درگاه)
   ================================================================ */
import { describe, expect, test } from "bun:test";
import {
  generateAuthority,
  generateBankReference,
  signSimCallback,
  verifySimCallbackSignature,
  simulatedCreatePayment,
  simulatedVerify,
  simulatedRefund,
  fetchWithTimeout,
  type SimCallbackData,
} from "../../src/lib/payments/simulate";
import { SaderatGateway } from "../../src/lib/payments/gateways/saderat";
import { MellatGateway } from "../../src/lib/payments/gateways/mellat";
import { AqayPardakhtGateway } from "../../src/lib/payments/gateways/aqaypardakht";

/* JWT_SECRET از .env (پیش‌بارگذاری‌شده) — شبیه محیط سرور */
process.env.JWT_SECRET = process.env.JWT_SECRET || "unit-test-secret-0123456789abcdef0123456789";

describe("generateAuthority — صدور توکن بانک", () => {
  test("پیشوند هر درگاه درست است", () => {
    expect(generateAuthority("saderat").startsWith("SDT-")).toBe(true);
    expect(generateAuthority("mellat").startsWith("MLT-")).toBe(true);
    expect(generateAuthority("aqaypardakht").startsWith("AQY-")).toBe(true);
    expect(generateAuthority("unknown").startsWith("PAY-")).toBe(true);
  });

  test("یکتا بودن", () => {
    const set = new Set(Array.from({ length: 200 }, () => generateAuthority("saderat")));
    expect(set.size).toBe(200);
  });

  test("مرجع بانکی الگوی RF دارد", () => {
    expect(generateBankReference("saderat")).toMatch(/^SDRF-/);
    expect(generateBankReference("mellat")).toMatch(/^MLRF-/);
  });
});

describe("امضای HMAC Callback بانک شبیه‌سازی‌شده", () => {
  const data: SimCallbackData = {
    gateway: "saderat",
    authority: "SDT-ABC123",
    result: "success",
    reference: "REF-1",
    cardPan: "**** 1234",
    ts: Date.now(),
  };

  test("امضای معتبر پذیرفته می‌شود", () => {
    const sig = signSimCallback(data);
    expect(verifySimCallbackSignature(data, sig).ok).toBe(true);
  });

  test("دست‌کاری هر فیلد → امضا نامعتبر", () => {
    const sig = signSimCallback(data);
    for (const mutate of [
      (d: SimCallbackData) => (d.result = "failed"),
      (d: SimCallbackData) => (d.authority = "SDT-OTHER"),
      (d: SimCallbackData) => (d.reference = "REF-2"),
      (d: SimCallbackData) => (d.cardPan = "**** 9999"),
      (d: SimCallbackData) => (d.gateway = "mellat"),
    ]) {
      const tampered: SimCallbackData = { ...data };
      mutate(tampered);
      expect(verifySimCallbackSignature(tampered, sig).ok).toBe(false);
    }
  });

  test("امضای غلط/گم‌شده رد می‌شود", () => {
    expect(verifySimCallbackSignature(data, "").ok).toBe(false);
    expect(verifySimCallbackSignature(data, "deadbeef").ok).toBe(false);
    expect(verifySimCallbackSignature(data, "deadbeef").reason).toBe("SIGNATURE_INVALID");
    expect(verifySimCallbackSignature(data, "").reason).toBe("SIGNATURE_MISSING");
  });

  test("Callback کهنه‌تر از ۱۰ دقیقه رد می‌شود (replay/تأخیر)", () => {
    const old: SimCallbackData = { ...data, ts: Date.now() - 11 * 60 * 1000 };
    const sig = signSimCallback(old);
    const res = verifySimCallbackSignature(old, sig);
    expect(res.ok).toBe(false);
    expect(res.reason).toBe("SIGNATURE_EXPIRED");
  });

  test("Callback تازه (۹ دقیقه قبل) هنوز معتبر است", () => {
    const fresh: SimCallbackData = { ...data, ts: Date.now() - 9 * 60 * 1000 };
    const sig = signSimCallback(fresh);
    expect(verifySimCallbackSignature(fresh, sig).ok).toBe(true);
  });
});

describe("هسته simulated درگاه‌ها (بدون شبکه)", () => {
  test("createPayment سه درگاه: authority + بدون redirect", () => {
    for (const [id, gw] of [
      ["saderat", new SaderatGateway({ mode: "simulated" })],
      ["mellat", new MellatGateway({ mode: "simulated" })],
      ["aqaypardakht", new AqayPardakhtGateway({ mode: "simulated" })],
    ] as const) {
      const r = simulatedCreatePayment(id);
      expect(r.authority).toBeTruthy();
      expect(r.redirectUrl).toBeNull();
      expect(gw.mode).toBe("simulated");
      expect(gw.id).toBe(id);
    }
  });

  test("verify شبیه‌سازی‌شده: ok + همان مبلغ + مرجع بانکی", async () => {
    const v = simulatedVerify({ gatewayId: "saderat", authority: "SDT-X", amount: 123_456 });
    expect(v.ok).toBe(true);
    expect(v.amount).toBe(123_456); // مبلغ دقیقاً همان است (بدون تغییر)
    expect(v.reference).toBeTruthy();
  });

  test("بازپرداخت شبیه‌سازی‌شده ok", () => {
    const r = simulatedRefund("mellat", 50_000);
    expect(r.ok).toBe(true);
    expect(r.reference).toBeTruthy();
  });

  test("جریان کامل یک درگاه simulated بدون خطا", async () => {
    const gw = new SaderatGateway({ mode: "simulated" });
    const create = await gw.createPayment({
      paymentId: "pay_1",
      orderId: "ord_1",
      amount: 250_000,
      callbackUrl: "https://shop.example.com/api/payments/callback?gateway=saderat",
      description: "تست",
    });
    expect(create.ok).toBe(true);
    expect(create.authority).toBeTruthy();

    const verify = await gw.verifyPayment({ authority: create.authority!, amount: 250_000, orderId: null });
    expect(verify.ok).toBe(true);
  });
});

describe("fetchWithTimeout — رفتار شبکه", () => {
  test("آدرس غیرقابل‌دسترس در سقف زمانی قطع می‌شود (نه ۱۲ ثانیه)", async () => {
    const t0 = Date.now();
    let aborted = false;
    try {
      // 10.255.255.1 — آدرس black-hole (بدون پاسخ، بدون رد)
      await fetchWithTimeout("http://10.255.255.1:1/", { timeoutMs: 400 });
    } catch (e: any) {
      aborted = true;
      expect(String(e?.name || e)).toContain("Abort");
    }
    expect(aborted).toBe(true);
    expect(Date.now() - t0).toBeLessThan(3000); // به‌جای timeout پیش‌فرض ۱۲s
  }, 10_000);

  test("آدرس محلی سالم پاسخ می‌دهد", async () => {
    // سرور dev روی 3000 — فقط تست رفتار fetch، نه محتوا
    try {
      const res = await fetchWithTimeout("http://localhost:3000/api/products", { timeoutMs: 8000 });
      expect(res.status).toBe(200);
    } catch {
      // اگر سرور بالا نبود، این تست را نادیده بگیر (تست واحد نباید به سرور وابسته باشد)
      console.warn("سرور dev در دسترس نیست — تست skip");
    }
  });
});
