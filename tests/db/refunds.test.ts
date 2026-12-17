/* ================================================================
   Phase 2.2 مالی — تست «دفتر بازپرداخت» (Refund Ledger)

   سناریوهای الزامی:
     ۱۰) بازپرداخت کامل → Payment=refunded + لغو سفارش + آزادسازی موجودی
     ۱۱) بازپرداخت جزئی → سفارش paid می‌ماند + سقف کنترل می‌شود
     ۱۲) دو درخواست بازپرداخت همزمان → فقط یکی در سقف جا می‌شود
     ۱۳) درخواست تکراری با همان Idempotency-Key → همان نتیجه بدون پول دوم
     ۱۴) Timeout درگاه → needs_reconciliation + رزرو نگه‌داشته +
          تطبیق مدیر (هر دو مسیر موفق/ناموفق)
     ۱۵) بازپرداخت شارژ کیف پول → رد (ناخالصی دفتر کل)
     ۱۶) مغایرت شناسه پذیرنده در Callback → رد کامل (GATEWAY_ORDER_MISMATCH)
   درگاه: mock تزریقی (بدون فراخوانی شبکه) — تست درگاه واقعی ملت
   در tests/unit/mellat-ids.test.ts با SOAP ساختگی بررسی می‌شود.
   ================================================================ */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = process.cwd();
const DB_DIR = mkdtempSync(join(tmpdir(), "digi-p22r-"));

process.env.DATABASE_URL = `file:${join(DB_DIR, "test.db")}`;
process.env.JWT_SECRET ||= "test-jwt-secret-0123456789abcdef0123456789abcdef";
process.env.LOG_LEVEL = "error";
delete process.env.ENCRYPTION_KEY;

let db: any;
let hashPassword: (p: string) => Promise<string>;
let processGatewayRefund: (p: any) => Promise<any>;
let reconcileRefund: (p: any) => Promise<any>;
let processPaymentCallback: (p: any) => Promise<any>;

/* فراخوانی «امن» — خطاهای دامنه RefundError مثل مسیر API به
   خروجی ساختاریافته { ok:false, code } تبدیل می‌شوند (۴۰۹ واقعی) */
async function tryRefund(params: any): Promise<any> {
  try {
    return await processGatewayRefund(params);
  } catch (e: any) {
    return { ok: false, code: e?.code || "REFUND_ERROR", message: e?.message || String(e) };
  }
}

/* ---------- درگاه mock — رفتار بازپرداخت قابل برنامه‌ریزی ---------- */
type RefundBehavior = (
  input: any
) => Promise<{ ok: boolean; reference: string | null; message: string; raw?: unknown; kind?: "rejected" | "timeout" }>;

function mockGateway(refundBehavior: RefundBehavior) {
  let refundCalls = 0;
  const seenInputs: any[] = [];
  return {
    gateway: {
      id: "aqaypardakht" as const,
      name: "آقای پرداخت (mock)",
      mode: "simulated" as const,
      createPayment: async () => ({ ok: true, authority: "MOCK", redirectUrl: null, message: "mock" }),
      verifyPayment: async () => ({ ok: true, reference: "MOCKREF", amount: 0, message: "mock", raw: {} }),
      refundPayment: async (input: any) => {
        refundCalls++;
        seenInputs.push(input);
        return refundBehavior(input);
      },
    },
    get calls() {
      return refundCalls;
    },
    inputs: seenInputs,
  };
}

beforeAll(async () => {
  execSync("bunx prisma db push --skip-generate --accept-data-loss", {
    cwd: ROOT,
    env: { ...process.env },
    stdio: "pipe",
  });

  const { PrismaClient } = await import("@prisma/client");
  const testClient = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL } },
    log: ["error"],
  });
  (globalThis as unknown as { prisma?: unknown }).prisma = testClient;
  try {
    await testClient.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
    await testClient.$queryRawUnsafe("PRAGMA busy_timeout=10000;");
  } catch {}

  ({ db } = await import("../../src/lib/db"));
  ({ hashPassword } = await import("../../src/lib/password"));
  ({ processGatewayRefund, reconcileRefund } = await import("../../src/lib/orders/refunds"));
  ({ processPaymentCallback } = await import("../../src/lib/payments/callback"));
}, 120_000);

afterAll(async () => {
  try {
    await db?.$disconnect();
  } catch {}
  (globalThis as unknown as { prisma?: unknown }).prisma = undefined;
  rmSync(DB_DIR, { recursive: true, force: true });
});

/* ---------------- سازنده‌های داده تست ---------------- */

let seq = 0;
async function makeUser() {
  const user = await db.user.create({
    data: {
      phone: `0935${String(7000000 + ++seq).padStart(7, "0")}`.slice(0, 11),
      password: await hashPassword("TestPass1234"),
      name: "کاربر تست بازپرداخت",
    },
  });
  return user;
}

let catSeq = 0;
async function makeCategory() {
  return db.category.create({
    data: { title: `دسته بازپرداخت ${++catSeq}`, slug: `rcat-${catSeq}-${Date.now()}`, image: "[]" },
  });
}

let prodSeq = 0;
async function makeProduct(categoryId: string, stock: number) {
  return db.product.create({
    data: {
      title: `کالای بازپرداخت ${++prodSeq}`,
      brand: "تست",
      description: "تست",
      price: 100_000,
      stock,
      images: "[]",
      categoryId,
    },
  });
}

/** سفارش پرداخت‌شدهٔ آنلاین + Payment verified — از مسیر واقعی callback */
async function makePaidVerifiedOrder(amountToman: number, productQty = 2) {
  const user = await makeUser();
  const cat = await makeCategory();
  const product = await makeProduct(cat.id, productQty + 3);
  const order = await db.order.create({
    data: {
      userId: user.id,
      items: JSON.stringify([{ productId: product.id, qty: productQty }]),
      total: amountToman,
      payable: amountToman,
      status: "awaiting_payment",
      paymentMethod: "online",
      gateway: "aqaypardakht",
      address: "{}",
      shippingMethod: "pickup",
      shippingCost: 0,
    },
  });
  await db.orderItem.create({
    data: {
      orderId: order.id,
      productId: product.id,
      title: product.title,
      image: "",
      brand: product.brand,
      unitPrice: product.price,
      discount: 0,
      finalPrice: product.price,
      qty: productQty,
      total: amountToman,
      freeShipping: false,
      preparationDays: 0,
    },
  });
  const payment = await db.payment.create({
    data: {
      userId: user.id,
      orderId: order.id,
      purpose: "order",
      gateway: "aqaypardakht",
      amount: amountToman,
      status: "pending",
      attemptNo: 1,
      authority: `AQY-TEST-${++seq}`,
      expiresAt: new Date(Date.now() + 30 * 60_000),
      gatewayOrderId: 100_000 + seq,
    },
  });
  // موجودی مثل ثبت سفارش واقعی کسر شده
  await db.product.update({
    where: { id: product.id },
    data: { stock: { decrement: productQty }, sold: { increment: productQty } },
  });

  // مسیر واقعی: callback موفق → verify سروری (درگاه simulated پیش‌فرض)
  const outcome = await processPaymentCallback({
    gateway: "aqaypardakht",
    authority: payment.authority,
    result: "success",
    amount: amountToman,
    reference: `AQYRF-${seq}`,
  });
  expect(outcome.ok).toBe(true);

  const paymentVerified = await db.payment.findUnique({ where: { id: payment.id } });
  expect(paymentVerified.status).toBe("verified");

  return { user, order, product, payment: paymentVerified };
}

/* ================================================================ */

describe("فاز ۲.۲ — دفتر بازپرداخت", () => {
  test("سناریو ۱۰: بازپرداخت کامل → refunded + لغو سفارش + آزادسازی موجودی", async () => {
    const { order, product, payment } = await makePaidVerifiedOrder(500_000, 2);
    const stockBefore = (await db.product.findUnique({ where: { id: product.id } })).stock; // 5-2=3

    const okGw = mockGateway(async () => ({
      ok: true,
      reference: "MOCK-REF-FULL",
      message: "بازگشت کامل ثبت شد",
    }));

    const out = await processGatewayRefund({
      paymentId: payment.id,
      actorId: "admin-test",
      reason: "مرجوعی کامل",
      gateway: okGw.gateway,
    });
    expect(out.ok).toBe(true);
    expect(out.code).toBe("REFUNDED_FULL");
    expect(out.fullyRefunded).toBe(true);
    expect(okGw.calls).toBe(1);
    // ورودی درگاه: شناسه‌های واحد پاس شده‌اند
    expect(okGw.inputs[0].paymentId).toBe(payment.id);
    expect(okGw.inputs[0].gatewayOrderId).toBe(payment.gatewayOrderId);
    expect(okGw.inputs[0].fullAmount).toBe(payment.amount);

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.status).toBe("refunded");
    expect(p2.refundAmount).toBe(500_000);
    expect(p2.refundedAt).toBeTruthy();

    const o2 = await db.order.findUnique({ where: { id: order.id } });
    expect(o2.status).toBe("cancelled");

    const stockAfter = (await db.product.findUnique({ where: { id: product.id } })).stock;
    expect(stockAfter).toBe(stockBefore + 2); // آزاد شد

    const refundRow = await db.refund.findFirst({ where: { paymentId: payment.id } });
    expect(refundRow.status).toBe("success");
    expect(refundRow.gatewayRef).toBe("MOCK-REF-FULL");
    expect(refundRow.actorId).toBe("admin-test");
    expect(refundRow.reason).toContain("مرجوعی");

    // رویداد حسابرسی سفارش
    const events = await db.orderEvent.findMany({ where: { orderId: order.id, type: "return_refund" } });
    expect(events.length).toBeGreaterThanOrEqual(1);

    // بازپرداخت دوباره → رد قطعی
    const again = await tryRefund({ paymentId: payment.id, gateway: okGw.gateway });
    expect(again.ok).toBe(false);
    expect(again.code).toBe("ALREADY_FULLY_REFUNDED");
  });

  test("سناریو ۱۱: بازپرداخت جزئی → سفارش paid می‌ماند + سقف دقیق", async () => {
    const { order, product, payment } = await makePaidVerifiedOrder(400_000, 1);
    const stockBefore = (await db.product.findUnique({ where: { id: product.id } })).stock;

    const okGw = mockGateway(async () => ({ ok: true, reference: "MOCK-REF-P1", message: "جزئی" }));

    const part1 = await processGatewayRefund({
      paymentId: payment.id,
      amount: 150_000,
      gateway: okGw.gateway,
      actorId: "admin-test",
    });
    expect(part1.ok).toBe(true);
    expect(part1.code).toBe("REFUNDED_PARTIAL");

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    const o2 = await db.order.findUnique({ where: { id: order.id } });
    expect(p2.status).toBe("verified"); // هنوز کامل برگشته
    expect(p2.refundAmount).toBe(150_000);
    expect(o2.status).toBe("paid"); // سفارش قائم است
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore); // موجودی نگه داشته

    // باقی‌مانده = دقیقاً ۲۵۰۰۰۰ — مبلغ بیشتر رد می‌شود
    const over = await tryRefund({
      paymentId: payment.id,
      amount: 300_000,
      gateway: okGw.gateway,
    });
    expect(over.ok).toBe(false);
    expect(over.code).toBe("OVER_REFUND");

    // فراتر از کل مبلغ → غیرممکن
    const part2 = await processGatewayRefund({
      paymentId: payment.id,
      amount: 250_000,
      gateway: okGw.gateway,
    });
    expect(part2.ok).toBe(true);
    expect(part2.code).toBe("REFUNDED_FULL");
    expect(part2.fullyRefunded).toBe(true);

    const p3 = await db.payment.findUnique({ where: { id: payment.id } });
    const o3 = await db.order.findUnique({ where: { id: order.id } });
    expect(p3.refundAmount).toBe(400_000);
    expect(p3.status).toBe("refunded");
    expect(o3.status).toBe("cancelled");
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore + 1);

    // جمع رزرو+قطعی هرگز از مبلغ پرداخت больше نشد
    const refunds = await db.refund.findMany({ where: { paymentId: payment.id, status: "success" } });
    const sum = refunds.reduce((s: number, r: any) => s + r.amount, 0);
    expect(sum).toBe(400_000);
  });

  test("سناریو ۱۲: دو درخواست بازپرداخت همزمانِ کامل → فقط یکی موفق", async () => {
    const { payment } = await makePaidVerifiedOrder(300_000, 1);

    const okGw = mockGateway(async () => ({ ok: true, reference: "MOCK-RACE", message: "ok" }));

    const [a, b] = await Promise.all([
      tryRefund({ paymentId: payment.id, gateway: okGw.gateway, actorId: "a1" }),
      tryRefund({ paymentId: payment.id, gateway: okGw.gateway, actorId: "a2" }),
    ]);

    const winners = [a, b].filter((r) => r.ok);
    const losers = [a, b].filter((r) => !r.ok);
    expect(winners.length).toBe(1);
    expect(losers.length).toBe(1);
    /* برنده که تمام شد، بازنده در یکی از دو گام رد می‌شود:
       رزرو (CAP_EXCEEDED) یا اعتبارسنجی پس از refunded شدن (NOT_VERIFIED/ALREADY) */
    expect(["REFUND_CAP_EXCEEDED", "NOT_VERIFIED", "ALREADY_FULLY_REFUNDED"]).toContain(losers[0].code);

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.refundAmount).toBe(300_000); // دوباره رزرو نشد

    // فقط یک فراخوانی درگاه انجام شد — پول یک‌بار برگشت
    expect(okGw.calls).toBe(1);

    const successRows = await db.refund.count({ where: { paymentId: payment.id, status: "success" } });
    expect(successRows).toBe(1);
  });

  test("سناریو ۱۳: تکرار درخواست با همان Idempotency-Key → همان نتیجه، پول دوباره نه", async () => {
    const { payment } = await makePaidVerifiedOrder(200_000, 1);

    const okGw = mockGateway(async () => ({ ok: true, reference: "MOCK-IDEM", message: "ok" }));
    const idemKey = "refund-idem-key-0001";

    const first = await processGatewayRefund({
      paymentId: payment.id,
      idemKey,
      gateway: okGw.gateway,
      actorId: "admin-test",
    });
    expect(first.ok).toBe(true);
    expect(first.refundId).toBeTruthy();

    const second = await tryRefund({
      paymentId: payment.id,
      idemKey,
      gateway: okGw.gateway,
    });
    expect(second.duplicate).toBe(true);
    expect(second.refundId).toBe(first.refundId);
    expect(second.code).toBe("REFUND_SUCCEEDED");

    // درگاه فقط یک‌بار صدا زده شد
    expect(okGw.calls).toBe(1);

    // کلید متفاوت اما سقف پر → رد
    const third = await tryRefund({
      paymentId: payment.id,
      idemKey: "refund-idem-key-0002",
      gateway: okGw.gateway,
    });
    expect(third.ok).toBe(false);
    expect(third.code).toBe("ALREADY_FULLY_REFUNDED");

    const rows = await db.refund.findMany({ where: { paymentId: payment.id } });
    expect(rows.length).toBe(1); // فقط یک ردیف در دفتر
  });

  test("سناریو ۱۴a: Timeout درگاه → needs_reconciliation + رزرو نگه‌داشته + تطبیق موفق", async () => {
    const { order, product, payment } = await makePaidVerifiedOrder(250_000, 2);
    const stockBefore = (await db.product.findUnique({ where: { id: product.id } })).stock;

    /* شبیه‌سازی وقفه شبکه — promise که با throw می‌شکند (fetch timeout) */
    const timeoutGw = mockGateway(async () => {
      throw new Error("socket hang up");
    });

    const out = await processGatewayRefund({
      paymentId: payment.id,
      gateway: timeoutGw.gateway,
      actorId: "admin-test",
    });
    expect(out.ok).toBe(false);
    expect(out.code).toBe("REFUND_NEEDS_RECONCILIATION");

    const refundRow = await db.refund.findFirst({ where: { paymentId: payment.id } });
    expect(refundRow.status).toBe("needs_reconciliation");

    // رزرو نگه‌داشته شد → سقف پر → درخواست جدید تا روشن شدن وضعیت رد می‌شود
    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.refundAmount).toBe(250_000);
    const blocked = await tryRefund({
      paymentId: payment.id,
      gateway: timeoutGw.gateway,
    });
    expect(blocked.ok).toBe(false);
    expect(["NO_REMAINING", "REFUND_CAP_EXCEEDED", "NOT_VERIFIED", "ALREADY_FULLY_REFUNDED"]).toContain(blocked.code);

    // سفارش/موجودی دست‌نخورده تا قطعی شدن
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("paid");
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore);

    // مدیر از پنل بانک تأیید کرد که پول برگشته → قطعی موفق
    const rec = await reconcileRefund({
      refundId: refundRow.id,
      outcome: "success",
      actorId: "admin-test",
      reason: "پنل بانک: تراکنش Reversal موفق بوده",
      gatewayRef: "BANK-CONFIRM-1",
    });
    expect(rec.ok).toBe(true);
    expect(rec.code).toBe("REFUNDED_FULL");

    const p3 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p3.status).toBe("refunded");
    expect(p3.refundAmount).toBe(250_000); // همان رزرو قطعی شد — نه بیشتر

    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("cancelled");
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore + 2);

    const refundRow2 = await db.refund.findUnique({ where: { id: refundRow.id } });
    expect(refundRow2.status).toBe("success");
    expect(refundRow2.gatewayRef).toBe("BANK-CONFIRM-1");
    expect(refundRow2.resolvedAt).toBeTruthy();
  });

  test("سناریو ۱۴b: تطبیق ناموفق → آزادسازی رزرو + امکان بازپرداخت مجدد", async () => {
    const { payment } = await makePaidVerifiedOrder(180_000, 1);

    const timeoutGw = mockGateway(async () => {
      throw new Error("ETIMEDOUT");
    });
    const out = await processGatewayRefund({ paymentId: payment.id, gateway: timeoutGw.gateway });
    expect(out.code).toBe("REFUND_NEEDS_RECONCILIATION");
    expect((await db.payment.findUnique({ where: { id: payment.id } })).refundAmount).toBe(180_000);

    // بانک: تراکنشی وجود نداشت → پول نرفته → رزرو آزاد
    const rec = await reconcileRefund({
      refundId: out.refundId,
      outcome: "failed",
      actorId: "admin-test",
      reason: "پنل بانک: چنین تراکنشی ثبت نیست",
    });
    expect(rec.ok).toBe(false);
    expect(rec.code).toBe("REFUND_RECONCILED_FAILED");

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.refundAmount).toBe(0); // رزرو آزاد شد
    expect(p2.status).toBe("verified"); // قابل بازپرداخت مجدد

    // تلاش مجدد این بار موفق
    const okGw = mockGateway(async () => ({ ok: true, reference: "MOCK-RETRY", message: "ok" }));
    const retry = await processGatewayRefund({ paymentId: payment.id, gateway: okGw.gateway });
    expect(retry.ok).toBe(true);
    expect(retry.code).toBe("REFUNDED_FULL");

    // مجموع پول برگشتی = دقیقاً مبلغ پرداخت (نه بیشتر)
    const p3 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p3.refundAmount).toBe(180_000);
    expect(okGw.calls).toBe(1);
  });

  test("سناریو ۱۵: بازپرداخت پرداختِ شارژ کیف پول → رد (ناخالصی دفتر کل)", async () => {
    const user = await makeUser();
    const payment = await db.payment.create({
      data: {
        userId: user.id,
        orderId: null,
        purpose: "wallet_topup",
        gateway: "aqaypardakht",
        amount: 100_000,
        status: "verified",
        attemptNo: 1,
        authority: `AQY-TOPUP-${++seq}`,
        reference: `AQYRF-TOPUP-${seq}`,
        verifiedAt: new Date(),
        gatewayOrderId: 200_000 + seq,
      },
    });

    const okGw = mockGateway(async () => ({ ok: true, reference: "X", message: "x" }));
    const out = await tryRefund({ paymentId: payment.id, gateway: okGw.gateway });
    expect(out.ok).toBe(false);
    expect(out.code).toBe("REFUND_NOT_APPLICABLE");
    expect(okGw.calls).toBe(0); // درگاه هرگز صدا زده نشد
    expect((await db.payment.findUnique({ where: { id: payment.id } })).refundAmount).toBe(0);
    expect(await db.refund.count({ where: { paymentId: payment.id } })).toBe(0);
  });

  test("سناریو ۱۶: Callback با شناسه پذیرندهٔ ناهمخوان → رد کامل GATEWAY_ORDER_MISMATCH", async () => {
    const { payment } = await makePaidVerifiedOrder(120_000, 1);
    // در این لحظه payment verified است؛ callback دیرهنگامِ «همان authority» با
    // saleOrderId متفاوت باید رد شود — نه verify مجدد و نه تغییر وضعیت.
    const before = await db.payment.findUnique({ where: { id: payment.id } });

    const out = await processPaymentCallback({
      gateway: "aqaypardakht",
      authority: payment.authority,
      result: "success",
      amount: payment.amount,
      reference: "FAKE-REF",
      gatewayOrderId: 999_999_999, // شناسه متفاوت با payment.gatewayOrderId
    });
    expect(out.ok).toBe(false);
    expect(out.code).toBe("GATEWAY_ORDER_MISMATCH");

    const after = await db.payment.findUnique({ where: { id: payment.id } });
    expect(after.status).toBe(before.status);
    expect(after.refundAmount).toBe(before.refundAmount);
  });

  test("بازپرداخت رد صریح بانک → رزرو آزاد می‌شود (پول حرکت نکرده)", async () => {
    const { payment } = await makePaidVerifiedOrder(90_000, 1);

    const rejectGw = mockGateway(async () => ({
      ok: false,
      reference: null,
      kind: "rejected",
      message: "بانک: مبلغ قابل بازگشت نیست",
    }));

    const out = await processGatewayRefund({ paymentId: payment.id, gateway: rejectGw.gateway });
    expect(out.ok).toBe(false);
    expect(out.code).toBe("REFUND_REJECTED");

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.refundAmount).toBe(0); // رزرو آزاد شد — چون بانک رد صریح داد
    expect(p2.status).toBe("verified");

    const refundRow = await db.refund.findFirst({ where: { paymentId: payment.id } });
    expect(refundRow.status).toBe("failed");
    expect(refundRow.resolvedAt).toBeTruthy();
  });
});
