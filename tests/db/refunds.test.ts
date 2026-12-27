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

/* connection_limit=1: همه کوئری‌ها (تراکنش‌ها + کارهای پس‌زمینه notify/queue)
   از «یک» اتصال SQLite می‌گذرند تا رقابت قفل فایل بین اتصال‌های pool
   (P1008/P2028 و کندی ۵–۲۰ ثانیه‌ای تست‌ها) رخ ندهد. */
process.env.DATABASE_URL = `file:${join(DB_DIR, "test.db")}?connection_limit=1`;
process.env.JWT_SECRET ||= "test-jwt-secret-0123456789abcdef0123456789abcdef";
process.env.LOG_LEVEL = "error";
delete process.env.ENCRYPTION_KEY;

let db: any;
let hashPassword: (p: string) => Promise<string>;
let processGatewayRefund: (p: any) => Promise<any>;
let reconcileRefund: (p: any) => Promise<any>;
let recoverStuckRefunds: (o?: { pendingTtlMs?: number }) => Promise<any>;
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
  execSync("bunx prisma migrate deploy", {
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
  /* کارگر پس‌زمینه صف در تست‌های DB خاموش است (رقابت قفل با تراکنش‌های تست) */
  (globalThis as unknown as { __queueTimer?: unknown }).__queueTimer = 1;
  try {
    await testClient.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
    await testClient.$queryRawUnsafe("PRAGMA busy_timeout=10000;");
  } catch {}

  ({ db } = await import("../../src/lib/db"));
  ({ hashPassword } = await import("../../src/lib/password"));
  ({ processGatewayRefund, reconcileRefund, recoverStuckRefunds } = await import("../../src/lib/orders/refunds"));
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

/* ================================================================
   فاز اصلاح نهایی — Regression تست‌های دفتر دوکاناله
   (سناریوهای A تا E + اتمی بودن + Outbox/Recovery)
   ================================================================ */

async function tryReconcile(params: any): Promise<any> {
  try {
    return await reconcileRefund(params);
  } catch (e: any) {
    return { ok: false, code: e?.code || "REFUND_ERROR", message: e?.message || String(e) };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("فاز اصلاح نهایی — دفتر بازپرداخت دوکاناله (A–E)", () => {
  /* --------- سازنده درگاه با سد هم‌زمانی (هر دو رزرو قبل از پاسخ) --------- */
  function barrierGateways(gw1Result: () => Promise<any>, gw2Result: () => Promise<any>) {
    let gw2Started!: () => void;
    const gw2StartedP = new Promise<void>((r) => { gw2Started = r; });
    const gw1 = {
      ...mockGateway(async () => {
        /* صبر تا درخواست دوم هم به درگاه برسد (یعنی هر دو رزرو گرفته‌اند) */
        await Promise.race([gw2StartedP, sleep(8000)]);
        return gw1Result();
      }),
    };
    const gw2 = {
      ...mockGateway(async () => {
        gw2Started();
        return gw2Result();
      }),
    };
    return { gw1, gw2 };
  }

  test("سناریو A — دو بازپرداخت جزئی هم‌زمان؛ اولی موفق، دومی رد بانک", async () => {
    const { order, product, payment } = await makePaidVerifiedOrder(400_000, 2);
    const stockBefore = (await db.product.findUnique({ where: { id: product.id } })).stock;

    const { gw1, gw2 } = barrierGateways(
      async () => ({ ok: true, reference: "A-OK-150", message: "ok" }),
      async () => ({ ok: false, reference: null, kind: "rejected", message: "رد صریح بانک" }),
    );

    const [r1, r2] = await Promise.all([
      tryRefund({ paymentId: payment.id, amount: 150_000, gateway: gw1.gateway, actorId: "admin-a" }),
      tryRefund({ paymentId: payment.id, amount: 250_000, gateway: gw2.gateway, actorId: "admin-a" }),
    ]);

    expect(r1.ok).toBe(true);
    expect(r1.code).toBe("REFUNDED_PARTIAL");
    expect(r2.ok).toBe(false);
    expect(r2.code).toBe("REFUND_REJECTED");

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    /* رزروِ درخواست ردشده آزاد شد — فقط ۱۵۰k مواجهه ماند که همان قطعی است */
    expect(p2.refundAmount).toBe(150_000);
    expect(p2.confirmedRefundAmount).toBe(150_000); // قطعی = فقط درخواست موفق
    expect(p2.status).toBe("verified"); // هرگز refunded نشد
    expect(p2.refundedAt).toBeNull();

    const o2 = await db.order.findUnique({ where: { id: order.id } });
    expect(o2.status).toBe("paid"); // سفارش معتبر و پرداخت‌شده ماند

    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore); // موجودی آزاد نشد
  });

  test("سناریو B — دو بازپرداخت جزئی هر دو موفق → refunded + لغو + آزادسازی دقیقاً یک‌بار", async () => {
    const { order, product, payment } = await makePaidVerifiedOrder(400_000, 2);
    const stockBefore = (await db.product.findUnique({ where: { id: product.id } })).stock;

    const { gw1, gw2 } = barrierGateways(
      async () => ({ ok: true, reference: "B-1", message: "ok" }),
      async () => ({ ok: true, reference: "B-2", message: "ok" }),
    );
    const [r1, r2] = await Promise.all([
      tryRefund({ paymentId: payment.id, amount: 150_000, gateway: gw1.gateway }),
      tryRefund({ paymentId: payment.id, amount: 250_000, gateway: gw2.gateway }),
    ]);
    expect([r1.ok, r2.ok].every(Boolean)).toBe(true);

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.confirmedRefundAmount).toBe(400_000);
    expect(p2.refundAmount).toBe(400_000); // مواجهه = قطعی (رزرو باز صفر)
    expect(p2.status).toBe("refunded");

    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("cancelled");
    /* موجودی دقیقاً یک‌بار (۲ قلم) آزاد شد — نه بیشتر */
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore + 2);
  });

  test("سناریو C — موفق + Timeout → قطعی فقط اول؛ رزرو دوم تا تطبیق؛ سپس تطبیق موفق", async () => {
    const { order, product, payment } = await makePaidVerifiedOrder(300_000, 1);
    const stockBefore = (await db.product.findUnique({ where: { id: product.id } })).stock;

    const okGw = mockGateway(async () => ({ ok: true, reference: "C-1", message: "ok" }));
    const r1 = await processGatewayRefund({ paymentId: payment.id, amount: 120_000, gateway: okGw.gateway });
    expect(r1.ok).toBe(true);
    expect(r1.totalRefunded).toBe(120_000);

    const timeoutGw = mockGateway(async () => { throw new Error("socket hang up"); });
    const r2 = await processGatewayRefund({ paymentId: payment.id, amount: 180_000, gateway: timeoutGw.gateway });
    expect(r2.code).toBe("REFUND_NEEDS_RECONCILIATION");
    expect(r2.totalRefunded).toBe(120_000); // قطعی فقط درخواست اول
    expect(r2.reservedAmount).toBe(180_000); // درخواست دوم رزروشده ماند

    let p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.confirmedRefundAmount).toBe(120_000);
    expect(p2.refundAmount).toBe(300_000); // مواجهه = 120 قطعی + 180 رزرو
    expect(p2.status).toBe("verified"); // refunded نشد
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("paid"); // لغو نشد
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore); // آزاد نشد

    /* تا روشن شدن وضعیت درخواست دوم، رزرو سقف را گرفته → درخواست جدید رد */
    const blocked = await tryRefund({ paymentId: payment.id, gateway: okGw.gateway });
    expect(blocked.ok).toBe(false);

    /* تطبیق دوم موفق → قطعی تکمیل، لغو سفارش، آزادسازی یک‌بار */
    const refundRow = await db.refund.findFirst({ where: { paymentId: payment.id, status: "needs_reconciliation" } });
    const rec = await tryReconcile({
      refundId: refundRow.id, outcome: "success", actorId: "admin-c", reason: "پنل بانک تأیید کرد",
    });
    expect(rec.ok).toBe(true);
    expect(rec.code).toBe("REFUNDED_FULL");

    p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.confirmedRefundAmount).toBe(300_000);
    expect(p2.status).toBe("refunded");
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("cancelled");
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore + 1);
  });

  test("سناریو C' — موفق + Timeout → تطبیق ناموفق → رزرو آزاد، Payment همچنان verified", async () => {
    const { order, payment } = await makePaidVerifiedOrder(300_000, 1);

    const okGw = mockGateway(async () => ({ ok: true, reference: "C2-1", message: "ok" }));
    await processGatewayRefund({ paymentId: payment.id, amount: 120_000, gateway: okGw.gateway });

    const timeoutGw = mockGateway(async () => { throw new Error("ETIMEDOUT"); });
    const r2 = await processGatewayRefund({ paymentId: payment.id, amount: 180_000, gateway: timeoutGw.gateway });
    expect(r2.code).toBe("REFUND_NEEDS_RECONCILIATION");

    const refundRow = await db.refund.findFirst({ where: { paymentId: payment.id, status: "needs_reconciliation" } });
    const rec = await tryReconcile({ refundId: refundRow.id, outcome: "failed", reason: "پنل بانک: تراکنشی نبود" });
    expect(rec.ok).toBe(false);
    expect(rec.code).toBe("REFUND_RECONCILED_FAILED");

    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.refundAmount).toBe(120_000); // رزرو 180 آزاد شد
    expect(p2.confirmedRefundAmount).toBe(120_000);
    expect(p2.status).toBe("verified"); // همچنان verified
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("paid");

    /* مانده واقعی 180 دوباره قابل رزرو است */
    const okGw2 = mockGateway(async () => ({ ok: true, reference: "C2-2", message: "ok" }));
    const retry = await processGatewayRefund({ paymentId: payment.id, amount: 180_000, gateway: okGw2.gateway });
    expect(retry.ok).toBe(true);
    expect(retry.code).toBe("REFUNDED_FULL");
  });

  test("سناریو D — چند درخواست ترکیبی؛ سقف مجموع رزرو+قطعی هرگز از مبلغ پرداخت نمی‌گذرد", async () => {
    const { order, payment } = await makePaidVerifiedOrder(500_000, 1);

    const okGw = mockGateway(async () => ({ ok: true, reference: "D-OK", message: "ok" }));
    const timeoutGw = mockGateway(async () => { throw new Error("timeout"); });
    const rejectGw = mockGateway(async () => ({ ok: false, reference: null, kind: "rejected", message: "رد" }));

    /* ۲۰۰k موفق */
    expect((await tryRefund({ paymentId: payment.id, amount: 200_000, gateway: okGw.gateway })).ok).toBe(true);
    /* ۱۵۰k نامشخص → رزرو نگه‌داشته */
    const r2 = await tryRefund({ paymentId: payment.id, amount: 150_000, gateway: timeoutGw.gateway });
    expect(r2.code).toBe("REFUND_NEEDS_RECONCILIATION");

    /* مانده قابل رزرو = فقط ۱۵۰k؛ ۲۰۰k درخواست → رد */
    const over = await tryRefund({ paymentId: payment.id, amount: 200_000, gateway: okGw.gateway });
    expect(over.ok).toBe(false);
    expect(["OVER_REFUND", "REFUND_CAP_EXCEEDED", "NO_REMAINING"]).toContain(over.code);

    /* ۱۵۰k آخر موفق → مجموع قطعی ۳۵۰k (رزرو ۱۵۰k هنوز باز) */
    const r3 = await tryRefund({ paymentId: payment.id, amount: 150_000, gateway: okGw.gateway });
    expect(r3.ok).toBe(true);

    let p = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p.refundAmount).toBe(500_000); // مواجهه هرگز > 500k نشد
    expect(p.confirmedRefundAmount).toBe(350_000);
    expect(p.status).toBe("verified");

    /* تطبیق ناموفق رزرو ۱۵۰k → آزاد → دوباره قابل رزرو */
    const stuck = await db.refund.findFirst({ where: { paymentId: payment.id, status: "needs_reconciliation" } });
    await tryReconcile({ refundId: stuck.id, outcome: "failed", reason: "نبود" });
    p = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p.refundAmount).toBe(350_000);
    expect(p.confirmedRefundAmount).toBe(350_000);

    /* بازپرداخت نهایی ۱۵۰k → کامل */
    const r4 = await tryRefund({ paymentId: payment.id, amount: 150_000, gateway: okGw.gateway });
    expect(r4.ok).toBe(true);
    expect(r4.code).toBe("REFUNDED_FULL");
    p = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p.confirmedRefundAmount).toBe(500_000);
    expect(p.refundAmount).toBe(500_000);
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("cancelled");
  });

  test("سناریو E — تکرار عملیات در همه وضعیت‌ها بدون اثر مالی مضاعف", async () => {
    /* E1: ردیف success → تکرار reconcile نتیجه duplicate بدون افزایش قطعی */
    {
      const { payment } = await makePaidVerifiedOrder(200_000, 1);
      const okGw = mockGateway(async () => ({ ok: true, reference: "E1", message: "ok" }));
      const first = await processGatewayRefund({ paymentId: payment.id, amount: 200_000, gateway: okGw.gateway });
      expect(first.ok).toBe(true);
      const again = await tryReconcile({ refundId: first.refundId!, outcome: "success", reason: "تکرار" });
      expect(again.duplicate).toBe(true);
      const p = await db.payment.findUnique({ where: { id: payment.id } });
      expect(p.confirmedRefundAmount).toBe(200_000); // دقیقاً یک‌بار
      expect(okGw.calls).toBe(1); // درگاه دوباره صدا زده نشد
    }

    /* E2: ردیف pending → همان idemKey = نتیجه در جریان، بدون رزرو جدید */
    {
      const { payment } = await makePaidVerifiedOrder(150_000, 1);
      /* شبیه‌سازی درخواستی که درگاهش هنوز پاسخ نداده: ردیف pending با idemKey */
      await db.$transaction(async (tx: any) => {
        await tx.payment.update({ where: { id: payment.id }, data: { refundAmount: { increment: 150_000 } } });
        await tx.refund.create({
          data: {
            paymentId: payment.id, amount: 150_000, status: "pending",
            idemKey: "e2-pending-key", gateway: "aqaypardakht",
          },
        });
      }, { timeout: 20000, maxWait: 15000 });
      const okGw = mockGateway(async () => ({ ok: true, reference: "E2", message: "ok" }));
      const dup = await tryRefund({ paymentId: payment.id, idemKey: "e2-pending-key", gateway: okGw.gateway });
      expect(dup.duplicate).toBe(true);
      expect(dup.code).toBe("REFUND_IN_PROGRESS");
      expect(okGw.calls).toBe(0); // درگاه صدا زده نشد
      const p = await db.payment.findUnique({ where: { id: payment.id } });
      expect(p.refundAmount).toBe(150_000); // رزرو مضاعف نه
      expect((await db.refund.count({ where: { paymentId: payment.id } }))).toBe(1);
    }

    /* E3: ردیف needs_reconciliation → reconcile دو بار → قطعی دقیقاً یک‌بار */
    {
      const { payment } = await makePaidVerifiedOrder(180_000, 1);
      const timeoutGw = mockGateway(async () => { throw new Error("ETIMEDOUT"); });
      const r = await processGatewayRefund({ paymentId: payment.id, gateway: timeoutGw.gateway });
      const [a, b] = await Promise.all([
        tryReconcile({ refundId: r.refundId!, outcome: "success", reason: "تأیید بانک" }),
        sleep(30).then(() => tryReconcile({ refundId: r.refundId!, outcome: "success", reason: "تأیید بانک" })),
      ]);
      expect(a.ok || b.ok).toBe(true);
      const p = await db.payment.findUnique({ where: { id: payment.id } });
      expect(p.confirmedRefundAmount).toBe(180_000); // دقیقاً یک‌بار
      expect(p.status).toBe("refunded");
    }

    /* E4: ردیف failed → تکرار آزادسازی → رزرو دوباره کم نمی‌شود */
    {
      const { payment } = await makePaidVerifiedOrder(120_000, 1);
      const rejectGw = mockGateway(async () => ({ ok: false, reference: null, kind: "rejected", message: "رد" }));
      const r = await processGatewayRefund({ paymentId: payment.id, gateway: rejectGw.gateway });
      expect(r.code).toBe("REFUND_REJECTED");
      const p1 = await db.payment.findUnique({ where: { id: payment.id } });
      expect(p1.refundAmount).toBe(0);
      /* تکرار تصمیم روی ردیف failed → duplicate، بدون اثر */
      const again = await tryReconcile({ refundId: r.refundId!, outcome: "failed", reason: "تکرار" });
      expect(again.duplicate).toBe(true);
      const p2 = await db.payment.findUnique({ where: { id: payment.id } });
      expect(p2.refundAmount).toBe(0); // زیر صفر نرفت
      expect(p2.confirmedRefundAmount).toBe(0);
    }
  });
});

/* ================================================================
   فاز ۲ — اتمی بودن + Outbox/Recovery (قابل ادامه پس از Restart)
   ================================================================ */
describe("فاز ۲ — یکپارچگی اتمیک و بازیابی", () => {
  test("شکست بخش هماهنگی سفارش → کل تراکنش Rollback؛ نتیجه «موفق» گزارش نمی‌شود", async () => {
    const { order, payment } = await makePaidVerifiedOrder(160_000, 1);
    const timeoutGw = mockGateway(async () => { throw new Error("socket hang up"); });
    const r = await processGatewayRefund({ paymentId: payment.id, gateway: timeoutGw.gateway });
    expect(r.code).toBe("REFUND_NEEDS_RECONCILIATION");

    /* تزریق خطا داخل تراکنش نهایی‌سازی: هر orderEvent.create fail شود */
    const origTx = (db as any).$transaction.bind(db);
    let injected = 0;
    (db as any).$transaction = async (fn: any, opts: any) =>
      origTx(async (tx: any) => {
        const origCreate = tx.orderEvent.create.bind(tx);
        tx.orderEvent.create = async (...args: any[]) => {
          injected++;
          throw new Error("SIMULATED_COORDINATION_FAILURE");
        };
        void origCreate;
        return fn(tx);
      }, opts);

    let threw = false;
    try {
      await reconcileRefund({ refundId: r.refundId!, outcome: "success", actorId: "admin", reason: "بانک تأیید کرد" });
    } catch (e: any) {
      threw = true;
      expect(String(e?.message)).toContain("SIMULATED_COORDINATION_FAILURE");
    } finally {
      (db as any).$transaction = origTx;
    }
    expect(threw).toBe(true);
    expect(injected).toBeGreaterThan(0);

    /* Rollback کامل: نه قطعی، نه refunded، نه لغو سفارش */
    const p = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p.confirmedRefundAmount).toBe(0);
    expect(p.status).toBe("verified");
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("paid");
    const row = await db.refund.findUnique({ where: { id: r.refundId! } });
    expect(row.status).toBe("needs_reconciliation"); // هنوز قابل تطبیق
    expect(row.gatewayOutcome).toBe("timeout");

    /* پس از رفع خطا، همان عملیات موفق می‌شود — دقیقاً یک‌بار */
    const rec = await tryReconcile({ refundId: r.refundId!, outcome: "success", reason: "بانک تأیید کرد" });
    expect(rec.ok).toBe(true);
    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.confirmedRefundAmount).toBe(160_000);
    expect(p2.status).toBe("refunded");
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("cancelled");
  });

  test("Outbox/Recovery — کرش بین درگاه و DB: نتیجه success از پیش ثبت شده → نهایی‌سازی بدون تماس با بانک", async () => {
    const { order, product, payment } = await makePaidVerifiedOrder(220_000, 2);
    const stockBefore = (await db.product.findUnique({ where: { id: product.id } })).stock;

    /* شبیه‌سازی کرش: رزرو + ردیف pending + gatewayOutcome='success'
       (درگاه پول را برگردانده بود ولی تراکنش نهایی هرگز اجرا نشد) */
    await db.$transaction(async (tx: any) => {
      await tx.payment.update({ where: { id: payment.id }, data: { refundAmount: { increment: 220_000 } } });
      await tx.refund.create({
        data: {
          paymentId: payment.id, amount: 220_000, status: "pending",
          gateway: "aqaypardakht", gatewayOutcome: "success", gatewayRef: "CRASH-REF-1",
        },
      }, { timeout: 20000, maxWait: 15000 });
    });

    const report = await recoverStuckRefunds();
    expect(report.finalized.length).toBe(1);
    expect(report.errors.length).toBe(0);

    const p = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p.confirmedRefundAmount).toBe(220_000);
    expect(p.status).toBe("refunded");
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("cancelled");
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore + 2);

    /* اجرای مجدد Recovery (تکرار Job) → Idempotent، بدون اثر دوم */
    const report2 = await recoverStuckRefunds();
    expect(report2.finalized.length).toBe(0);
    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.confirmedRefundAmount).toBe(220_000);
    expect((await db.product.findUnique({ where: { id: product.id } })).stock).toBe(stockBefore + 2);
  });

  test("Recovery — outcome=rejected → آزادسازی رزرو؛ outcome=null+TTL → needs_reconciliation", async () => {
    /* بخش ۱: rejected */
    {
      const { payment } = await makePaidVerifiedOrder(90_000, 1);
      await db.$transaction(async (tx: any) => {
        await tx.payment.update({ where: { id: payment.id }, data: { refundAmount: { increment: 90_000 } } });
        await tx.refund.create({
          data: { paymentId: payment.id, amount: 90_000, status: "pending", gateway: "aqaypardakht", gatewayOutcome: "rejected" },
        });
      }, { timeout: 20000, maxWait: 15000 });
      const report = await recoverStuckRefunds();
      expect(report.released.length).toBe(1);
      const p = await db.payment.findUnique({ where: { id: payment.id } });
      expect(p.refundAmount).toBe(0);
      expect(p.confirmedRefundAmount).toBe(0);
      expect(p.status).toBe("verified");
    }
    /* بخش ۲: null + سن > TTL → needs_reconciliation (رزرو می‌ماند) */
    {
      const { payment } = await makePaidVerifiedOrder(70_000, 1);
      await db.$transaction(async (tx: any) => {
        await tx.payment.update({ where: { id: payment.id }, data: { refundAmount: { increment: 70_000 } } });
        const row = await tx.refund.create({
          data: { paymentId: payment.id, amount: 70_000, status: "pending", gateway: "aqaypardakht" },
        });
        await tx.refund.update({ where: { id: row.id }, data: { createdAt: new Date(Date.now() - 20 * 60_000) } });
      }, { timeout: 20000, maxWait: 15000 });
      const report = await recoverStuckRefunds({ pendingTtlMs: 15 * 60_000 });
      expect(report.markedForReconciliation.length).toBe(1);
      const row = await db.refund.findFirst({ where: { paymentId: payment.id } });
      expect(row.status).toBe("needs_reconciliation");
      const p = await db.payment.findUnique({ where: { id: payment.id } });
      expect(p.refundAmount).toBe(70_000); // رزرو تا تطبیق حفظ شد
    }
  });
});

/* ================================================================
   اصلاحیه نهایی — هماهنگی تراکنشی آزادسازی رزرو در شکست بازپرداخت
   (ممیزی: rel.count === 0 نباید به failedِ یک‌طرفه بینجامد)
   ================================================================ */
describe("اصلاحیه — ناسازگاری آزادسازی رزرو در finalizeRefundFailure", () => {
  /* ساخت درخواست needs_reconciliation با رزرو واقعی (از مسیر timeout) */
  async function makeNeedsReconciliation(amountToman: number) {
    const { order, payment } = await makePaidVerifiedOrder(amountToman, 1);
    const gw = mockGateway(async () => ({ ok: false, reference: null, kind: "timeout", message: "پاسخ درگاه نامشخص" }));
    const r = await tryRefund({ paymentId: payment.id, amount: amountToman, gateway: gw.gateway, actorId: "admin-x" });
    expect(r.code).toBe("REFUND_NEEDS_RECONCILIATION");
    const refund = await db.refund.findFirst({ where: { paymentId: payment.id } });
    expect(refund.status).toBe("needs_reconciliation");
    return { order, payment, refund };
  }

  test("۱۷ — رزرو یافت نشد → rollback کامل (نه failed، نه آزادسازی جزئی) + تلاش مجدد پس از ترمیم", async () => {
    const { order, payment, refund } = await makeNeedsReconciliation(200_000);

    /* شبیه‌سازی ناسازگاری دفتر: رزرو این درخواست در Payment نیست */
    await db.payment.update({ where: { id: payment.id }, data: { refundAmount: 0 } });

    const bad = await tryReconcile({ refundId: refund.id, outcome: "failed", reason: "تطبیق: بانک برنگردانده", actorId: "admin-y" });
    expect(bad.ok).toBe(false);
    expect(bad.code).toBe("REFUND_RELEASE_INCONSISTENT");

    /* کل تراکنش rollback شد: Refund هنوز needs_reconciliation است (نه failed) */
    const refundAfter = await db.refund.findUnique({ where: { id: refund.id } });
    expect(refundAfter.status).toBe("needs_reconciliation");
    expect(refundAfter.resolvedAt).toBeNull();
    /* Payment هم بدون تغییر نصفه: نه failed ثبت شد، نه مبلغی کم/زیاد شد */
    const pAfter = await db.payment.findUnique({ where: { id: payment.id } });
    expect(pAfter.refundAmount).toBe(0);
    expect(pAfter.confirmedRefundAmount).toBe(0);
    expect(pAfter.status).toBe("verified");
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("paid");

    /* ترمیم دفتر (بازگرداندن رزرو) → تلاش مجدد موفق: failed + آزادسازی دقیقاً یک‌بار */
    await db.payment.update({ where: { id: payment.id }, data: { refundAmount: 200_000 } });
    const good = await tryReconcile({ refundId: refund.id, outcome: "failed", reason: "تطبیق: بانک برنگردانده", actorId: "admin-y" });
    expect(good.ok).toBe(false);
    expect(good.code).toBe("REFUND_RECONCILED_FAILED");

    const refundFinal = await db.refund.findUnique({ where: { id: refund.id } });
    expect(refundFinal.status).toBe("failed");
    expect(refundFinal.resolvedAt).toBeTruthy();
    const pFinal = await db.payment.findUnique({ where: { id: payment.id } });
    expect(pFinal.refundAmount).toBe(0); /* رزرو دقیقاً یک‌بار آزاد شد */
    expect(pFinal.confirmedRefundAmount).toBe(0);
    expect(pFinal.status).toBe("verified");
    expect((await db.order.findUnique({ where: { id: order.id } })).status).toBe("paid");
  });

  test("۱۸ — تکرار نهایی‌سازی شکست → idempotent؛ هیچ آزادسازی مضاعفی", async () => {
    const { payment, refund } = await makeNeedsReconciliation(150_000);

    /* نهایی‌سازی موفق شکست */
    const first = await tryReconcile({ refundId: refund.id, outcome: "failed", reason: "تطبیق", actorId: "admin-z" });
    expect(first.code).toBe("REFUND_RECONCILED_FAILED");
    const p1 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p1.refundAmount).toBe(0);

    /* تکرار همان عملیات — دوباره (مسیر API و مسیر داخلی duplicate) */
    const again = await tryReconcile({ refundId: refund.id, outcome: "failed", reason: "تطبیق", actorId: "admin-z" });
    expect(again.ok).toBe(false);
    expect(again.duplicate).toBe(true);
    expect(again.code).toBe("REFUND_FAILED");

    /* هیچ اثر مالی مضاعف */
    const p2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p2.refundAmount).toBe(0);
    expect(p2.confirmedRefundAmount).toBe(0);
    const refundFinal = await db.refund.findUnique({ where: { id: refund.id } });
    expect(refundFinal.status).toBe("failed");
  });

  test("۱۹ — رقابت دو نهایی‌سازی شکست هم‌زمان روی یک ردیف → فقط یک‌بار آزادسازی", async () => {
    const { payment, refund } = await makeNeedsReconciliation(180_000);

    const [r1, r2] = await Promise.all([
      tryReconcile({ refundId: refund.id, outcome: "failed", reason: "رقابت ۱", actorId: "admin-r1" }),
      tryReconcile({ refundId: refund.id, outcome: "failed", reason: "رقابت ۲", actorId: "admin-r2" }),
    ]);

    /* دقیقاً یکی برنده؛ دیگری duplicate — هیچ‌کدام خطای نامشخص نمی‌دهد */
    const codes = [r1.code, r2.code].sort();
    expect(codes).toContain("REFUND_RECONCILED_FAILED");
    const winners = [r1, r2].filter((r) => r.code === "REFUND_RECONCILED_FAILED" && r.duplicate !== true).length;
    expect(winners).toBe(1);

    /* آزادسازی دقیقاً یک‌بار + وضعیت نهایی سازگار */
    const p = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p.refundAmount).toBe(0);
    expect(p.confirmedRefundAmount).toBe(0);
    expect(p.status).toBe("verified");
    const refundFinal = await db.refund.findUnique({ where: { id: refund.id } });
    expect(refundFinal.status).toBe("failed");
    expect(refundFinal.resolvedAt).toBeTruthy();
  });

  test("۲۰ — Recovery با ناسازگاری دفتر (rejected بدون رزرو) → صف تطبیق + خطای قابل مشاهده، نه failed یک‌طرفه", async () => {
    const { payment } = await makePaidVerifiedOrder(120_000, 1);
    /* شبیه‌سازی: درگاه رد داده بود (gatewayOutcome=rejected) اما رزرو در Payment نیست */
    const refundRow = await db.refund.create({
      data: { paymentId: payment.id, amount: 120_000, status: "pending", gateway: "aqaypardakht", gatewayOutcome: "rejected" },
    });
    const refundRowId = refundRow.id;

    const report = await recoverStuckRefunds();
    /* خطای ناسازگاری برای همین ردیف دیده و گزارش شد */
    expect(report.errors.some((e: any) => e.refundId === refundRowId && e.error.includes("ناسازگاری دفتر"))).toBe(true);
    /* ردیف به صف تطبیق مدیر رفت (نه failed یک‌طرفه) و نتیجه درگاه حفظ شد */
    expect(report.markedForReconciliation).toContain(refundRowId);
    const refund = await db.refund.findFirst({ where: { paymentId: payment.id } });
    expect(refund.status).toBe("needs_reconciliation");
    expect(refund.gatewayOutcome).toBe("rejected");
    /* Payment و Refund سازگار ماندند: نه مبلغی آزاد شد، نه وضعیت عوض شد */
    const p = await db.payment.findUnique({ where: { id: payment.id } });
    expect(p.refundAmount).toBe(0);
    expect(p.confirmedRefundAmount).toBe(0);
    expect(p.status).toBe("verified");
  });
});
