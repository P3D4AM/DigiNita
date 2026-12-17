/* ================================================================
   Phase 2.2 مالی — تست واحد «منطق واحد شناسه‌ها» درگاه ملت

   bpPayRequest.orderId           = Payment.gatewayOrderId (عدد یکتا)
   bpVerifyRequest.orderId/saleOrderId = همان gatewayOrderId
   bpVerifyRequest.saleReferenceId    = Payment.reference (از Callback)
   bpReversalRequest.*                = همان دو شناسه

   قواعد اثبات‌شونده:
     ۱) Pay بدون gatewayOrderId → رد صریح (Payment.id cuid ارسال نمی‌شود)
     ۲) Pay درخواست SOAP با orderId عددی صحیح می‌سازد
     ۳) Verify همان gatewayOrderId + saleReferenceId را می‌فرستد؛
        RefId (authority) هرگز جای SaleReferenceId نمی‌نشیند
     ۴) Verify بدون gatewayOrderId یا بدون reference → رد (حدس زده نمی‌شود)
     ۵) Reversal جزئی → رد صریح (bpReversalRequest مبلغ نمی‌گیرد)
     ۶) Reversal همان جفت شناسه را می‌فرستد و مرجع درست برمی‌گرداند
     ۷) مرجع بازگشتی موفق = saleReferenceId (نه authority)

   حالت real با mock شبکه (fetch ساختگی) — هیچ درخواست واقعی
   به بانک ارسال نمی‌شود (سندباکس ملت در CI موجود نیست).
   ================================================================ */
import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { MellatGateway } from "../../src/lib/payments/gateways/mellat";

const REAL_CREDS = {
  mode: "real" as const,
  terminalId: "12345678",
  username: "testuser",
  password: "testpass",
};

/** SOAP ساختگی — متن body درخواست را ضبط می‌کند */
interface Captured {
  url: string;
  body: string;
  action: string;
}
let captured: Captured[] = [];

function soapReturn(code: string) {
  return `<soap:Envelope><soap:Body><ns1:Response><return>${code}</return></ns1:Response></soap:Body></soap:Envelope>`;
}

const originalFetch = globalThis.fetch;

function installSoapMock(returnCode = "0") {
  captured = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    captured.push({ url: String(url), body: String(init?.body || ""), action: "" });
    return new Response(soapReturn(returnCode), {
      status: 200,
      headers: { "Content-Type": "text/xml" },
    });
  };
}

function restoreFetch() {
  (globalThis as any).fetch = originalFetch;
}

beforeEach(() => restoreFetch());
afterEach(() => restoreFetch());

function installSoapMock(returnValue = "0") {
  captured = [];
  (globalThis as any).fetch = async (url: string, init: any) => {
    captured.push({ url: String(url), body: String(init?.body || ""), action: "" });
    return new Response(soapReturn(returnValue), {
      status: 200,
      headers: { "Content-Type": "text/xml" },
    });
  };
}

/** استخراج مقدار یک فیلد XML از body ضبط‌شده (پیشوند namespace اختیاری) */
function xmlField(body: string, tag: string): string | null {
  const m = body.match(new RegExp(`<(?:[\\w]+:)?${tag}>([^<]*)</(?:[\\w]+:)?${tag}>`));
  return m ? m[1] : null;
}

describe("ملت — منطق واحد شناسه‌ها (حالت real با SOAP ساختگی)", () => {
  test("۱) bpPayRequest بدون gatewayOrderId رد می‌شود — Payment.id عددی نیست و حدس زده نمی‌شود", async () => {
    installSoapMock("0");
    const gw = new MellatGateway(REAL_CREDS);
    const out = await gw.createPayment({
      paymentId: "clxxxxpaymentid",
      orderId: "clxxxorder",
      amount: 100_000,
      callbackUrl: "https://shop.example/api/payments/callback?gateway=mellat",
    });
    expect(out.ok).toBe(false);
    expect(out.message).toContain("gatewayOrderId");
    expect(captured.length).toBe(0); // هیچ درخواستی به بانک نرفت
  });

  test("۲) bpPayRequest دقیقاً orderId = gatewayOrderId عددی می‌فرستد", async () => {
    installSoapMock("0,REF987654"); // پاسخ ملت: "ResCode,RefId"
    const gw = new MellatGateway(REAL_CREDS);
    const out = await gw.createPayment({
      paymentId: "pay-1",
      orderId: "order-1",
      amount: 250_000,
      callbackUrl: "https://shop.example/api/payments/callback?gateway=mellat",
      gatewayOrderId: 100_001,
    });
    expect(out.ok).toBe(true);
    expect(out.authority).toBe("REF987654");
    expect(captured.length).toBe(1);
    const body = captured[0].body;
    expect(xmlField(body, "orderId")).toBe("100001");
    // terminal/credentials هم ارسال می‌شوند
    expect(xmlField(body, "terminalId")).toBe("12345678");
    // raw حاوی gatewayOrderId برای رسیدرسی
    expect((out.raw as any)?.gatewayOrderId).toBe(100_001);
  });

  test("۳) Verify: orderId/saleOrderId = gatewayOrderId و saleReferenceId = reference (نه authority)", async () => {
    installSoapMock("0");
    const gw = new MellatGateway(REAL_CREDS);
    const out = await gw.verifyPayment({
      authority: "MLT-REFID-ABC", // RefId بانک — فقط برای جستجو، نه برای Verify
      amount: 250_000,
      orderId: "order-1",
      paymentId: "pay-1",
      gatewayOrderId: 100_001,
      reference: "123456789", // SaleReferenceId از Callback
    });
    expect(out.ok).toBe(true);
    expect(out.reference).toBe("123456789"); // مرجع برگشتی = SaleReferenceId
    const body = captured[0].body;
    expect(xmlField(body, "orderId")).toBe("100001");
    expect(xmlField(body, "saleOrderId")).toBe("100001");
    expect(xmlField(body, "saleReferenceId")).toBe("123456789");
    // authority هرگز در هیچ فیلدی نیست
    expect(body).not.toContain("MLT-REFID-ABC");
  });

  test("۴) Verify بدون gatewayOrderId یا بدون saleReferenceId رد می‌شود", async () => {
    installSoapMock("0");
    const gw = new MellatGateway(REAL_CREDS);

    const noOrder = await gw.verifyPayment({
      authority: "A", amount: 1, orderId: null, reference: "123",
    });
    expect(noOrder.ok).toBe(false);
    expect(noOrder.message).toContain("gatewayOrderId");

    const noRef = await gw.verifyPayment({
      authority: "A", amount: 1, orderId: "o", gatewayOrderId: 100_001, reference: null,
    });
    expect(noRef.ok).toBe(false);
    expect(noRef.message).toContain("SaleReferenceId");
    expect(captured.length).toBe(0); // هیچ فراخوانی بانک
  });

  test("۵) Reversal جزئی رد می‌شود — bpReversalRequest مبلغ ندارد", async () => {
    installSoapMock("0");
    const gw = new MellatGateway(REAL_CREDS);
    const out = await gw.refundPayment({
      authority: "MLT-X",
      reference: "123456789",
      amount: 100_000,
      orderId: "order-1",
      paymentId: "pay-1",
      gatewayOrderId: 100_001,
      fullAmount: 250_000, // کمتر از کل → جزئی
    });
    expect(out.ok).toBe(false);
    expect(out.message).toContain("بازگشت «کل»");
    expect(captured.length).toBe(0);
  });

  test("۶/۷) Reversal کامل: جفت شناسه صحیح + مرجع = SaleReferenceId", async () => {
    installSoapMock("0");
    const gw = new MellatGateway(REAL_CREDS);
    const out = await gw.refundPayment({
      authority: "MLT-REFID-ABC",
      reference: "123456789",
      amount: 250_000,
      orderId: "order-1",
      paymentId: "pay-1",
      gatewayOrderId: 100_001,
      fullAmount: 250_000,
    });
    expect(out.ok).toBe(true);
    expect(out.reference).toBe("123456789");
    const body = captured[0].body;
    expect(xmlField(body, "orderId")).toBe("100001");
    expect(xmlField(body, "saleOrderId")).toBe("100001");
    expect(xmlField(body, "saleReferenceId")).toBe("123456789");
    expect(body).not.toContain("MLT-REFID-ABC");
    // bpReversalRequest مبلغ ندارد
    expect(xmlField(body, "amount")).toBeNull();
  });

  test("۸) رد صریح بانک (ResCode != 0) → ok=false با kind=rejected", async () => {
    installSoapMock("31"); // کد خطای بانک
    const gw = new MellatGateway(REAL_CREDS);
    const out = await gw.refundPayment({
      authority: "A", reference: "123456789", amount: 250_000, orderId: "o",
      paymentId: "p", gatewayOrderId: 100_001, fullAmount: 250_000,
    });
    expect(out.ok).toBe(false);
    expect(out.kind).toBe("rejected");
  });

  test("۹) خطای شبکه در Reversal → kind=timeout (نه rejected)", async () => {
    (globalThis as any).fetch = async () => {
      throw new Error("socket hang up");
    };
    const gw = new MellatGateway(REAL_CREDS);
    const out = await gw.refundPayment({
      authority: "A", reference: "123456789", amount: 250_000, orderId: "o",
      paymentId: "p", gatewayOrderId: 100_001, fullAmount: 250_000,
    });
    expect(out.ok).toBe(false);
    expect(out.kind).toBe("timeout");
  });

  test("۱۰) Reversal بدون gatewayOrderId / بدون SaleReferenceId رد می‌شود (شناسه حدس‌زده نمی‌شود)", async () => {
    installSoapMock("0");
    const gw = new MellatGateway(REAL_CREDS);

    const noOrder = await gw.refundPayment({
      authority: "A", reference: "123", amount: 250_000, orderId: "o", fullAmount: 250_000,
    });
    expect(noOrder.ok).toBe(false);
    expect(noOrder.message).toContain("gatewayOrderId");

    const noRef = await gw.refundPayment({
      authority: "A", reference: null, amount: 250_000, orderId: "o",
      paymentId: "p", gatewayOrderId: 100_001, fullAmount: 250_000,
    });
    expect(noRef.ok).toBe(false);
    expect(noRef.message).toContain("SaleReferenceId");
    expect(captured.length).toBe(0);
  });
});

describe("ملت — حالت simulated (سندباکس)", () => {
  test("create/verify/refund شبیه‌سازی‌شده بدون شبکه کار می‌کنند", async () => {
    const gw = new MellatGateway({ mode: "simulated" });
    expect(gw.mode).toBe("simulated");

    const created = await gw.createPayment({
      paymentId: "p", orderId: "o", amount: 1000,
      callbackUrl: "https://x/cb", gatewayOrderId: 555,
    });
    expect(created.ok).toBe(true);
    expect(created.authority).toBeTruthy();

    const verified = await gw.verifyPayment({
      authority: created.authority!, amount: 1000, orderId: "o",
      paymentId: "p", gatewayOrderId: 555, reference: "REF777",
    });
    expect(verified.ok).toBe(true);

    const refunded = await gw.refundPayment({
      authority: created.authority!, reference: "REF777", amount: 1000,
      orderId: "o", paymentId: "p", gatewayOrderId: 555, fullAmount: 1000,
    });
    expect(refunded.ok).toBe(true);
  });
});
