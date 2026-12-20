/* ================================================================
   Phase 2.2 مالی — تست یکپارچه «چرخه سفارش/پرداخت/موجودی»
   با دیتابیس موقت SQLite + فراخوانی مستقیم route handler ها.

   سناریوهای الزامی:
     ۱) پرداخت موفق → کاهش موجودی (یک‌بار)
     ۲) پرداخت ناموفق → موجودی همچنان رزرو (طراحی: تلاش مجدد
        ممکن است) + آزادسازی از مسیر انقضا/لغو
     ۳) انقضای نشست → لغو سفارش + آزادسازی موجودی
     ۴) اجرای مکرر Cleanup → idempotent
     ۵) لغو دستی ادمین → آزادسازی + Audit Trail
     ۶) دو لغو همزمان → فقط یک آزادسازی
     ۷) دو خرید همزمانِ آخرین موجودی → دقیقاً یکی موفق
     ۸) لغو سفارش کیف‌پولی با بازگشت وجه → سازگاری دفتر کل
        + تسویه فروشنده سفارش لغوشده را نمی‌بیند
     ۹) انتقال وضعیت نامعتبر + لغو naive سفارش آنلاین paid → رد
   ================================================================ */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NextRequest } from "next/server";

const ROOT = process.cwd();
const DB_DIR = mkdtempSync(join(tmpdir(), "digi-p22-"));

/* env باید «قبل از ساخت PrismaClient» تنظیم شود */
/* connection_limit=1 — جلوگیری از رقابت قفل فایل بین اتصال‌های pool در تست‌های هم‌زمان */
process.env.DATABASE_URL = `file:${join(DB_DIR, "test.db")}?connection_limit=1`;
process.env.JWT_SECRET ||= "test-jwt-secret-0123456789abcdef0123456789abcdef";
process.env.LOG_LEVEL = "error";
delete process.env.ENCRYPTION_KEY;
process.env.SIMULATE_PAYMENTS = "true";

let db: any;
let signAccessToken: (u: { id: string; role: string }, ttl?: number) => string;
let hashPassword: (p: string) => Promise<string>;
let processPaymentCallback: (p: any) => Promise<any>;
let runUnpaidOrderCleanup: (now?: Date) => Promise<any>;
let cancelOrder: (p: any) => Promise<any>;
let computeSettlement: (sellerId: string, from: Date, to: Date) => Promise<any>;
let ordersPOST: (req: NextRequest) => Promise<Response>;
let paymentsPOST: (req: NextRequest) => Promise<Response>;
let adminOrdersPATCH: (req: NextRequest) => Promise<Response>;

let nextGatewayOrderIdSeen = 0;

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
  /* WAL — مثل instrumentation.ts در بوت سرور؛ بدون این، worker صف
     (notify → enqueue) و تست‌های همزمان روی rollback-journal قفل می‌شوند */
  try {
    await testClient.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
    await testClient.$queryRawUnsafe("PRAGMA busy_timeout=10000;");
  } catch {}

  ({ db } = await import("../../src/lib/db"));
  ({ signAccessToken } = await import("../../src/lib/jwt"));
  ({ hashPassword } = await import("../../src/lib/password"));
  ({ processPaymentCallback } = await import("../../src/lib/payments/callback"));
  ({ runUnpaidOrderCleanup } = await import("../../src/lib/orders/cleanup"));
  ({ cancelOrder } = await import("../../src/lib/orders/lifecycle"));
  ({ computeSettlement } = await import("../../src/lib/settlement"));
  const ordersRoute = await import("../../src/app/api/orders/route");
  ordersPOST = ordersRoute.POST as any;
  const paymentsRoute = await import("../../src/app/api/payments/route");
  paymentsPOST = paymentsRoute.POST as any;
  const adminOrdersRoute = await import("../../src/app/api/admin/orders/route");
  adminOrdersPATCH = adminOrdersRoute.PATCH as any;
}, 120_000);

afterAll(async () => {
  try {
    await db?.$disconnect();
  } catch {}
  (globalThis as unknown as { prisma?: unknown }).prisma = undefined;
  rmSync(DB_DIR, { recursive: true, force: true });
});

/* ---------------- ساخت داده تست ---------------- */

let userSeq = 0;
async function makeUser(opts: { role?: string; walletBalance?: number } = {}) {
  const phone = `0912${String(3000000 + ++userSeq).padStart(7, "0")}`.slice(0, 11);
  const user = await db.user.create({
    data: {
      phone,
      password: await hashPassword("TestPass1234"),
      name: "کاربر تست فاز ۲.۲",
      role: opts.role || "user",
      walletBalance: opts.walletBalance ?? 0,
      loyaltyPoints: 0,
    },
  });
  const token = signAccessToken({ id: user.id, role: user.role });
  return { id: user.id, token, phone };
}

let catSeq = 0;
async function makeCategory() {
  return db.category.create({
    data: {
      title: `دسته ${++catSeq}`,
      slug: `cat-${catSeq}-${Date.now()}`,
      image: "[]",
    },
  });
}

let prodSeq = 0;
async function makeProduct(opts: { stock: number; price?: number; sellerId?: string | null } & { categoryId: string }) {
  return db.product.create({
    data: {
      title: `کالای تست ${++prodSeq}`,
      brand: "تست",
      description: "<p>تست</p>",
      price: opts.price ?? 100_000,
      stock: opts.stock,
      images: "[]",
      categoryId: opts.categoryId,
      sellerId: opts.sellerId ?? null,
    },
  });
}

const ADDRESS = {
  receiver: "گیرنده تست",
  phone: "09120000000",
  province: "تهران",
  city: "تهران",
  address: "خیابان تست",
  postal: "1111111111",
};

function jsonHeaders(token: string, extra: Record<string, string> = {}) {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

async function placeOrder(
  user: { token: string },
  items: { productId: string; qty: number }[],
  opts: { paymentMethod?: string; gateway?: string } = {}
) {
  const req = new NextRequest("http://localhost:3000/api/orders", {
    method: "POST",
    headers: jsonHeaders(user.token),
    body: JSON.stringify({
      items,
      address: ADDRESS,
      paymentMethod: opts.paymentMethod || "cod",
      ...(opts.gateway ? { gateway: opts.gateway } : {}),
      shippingMethod: "pickup", // هزینه صفر — تمرکز روی موجودی
    }),
  });
  const res = await ordersPOST(req);
  const data: any = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function adminPatch(admin: { token: string }, body: any) {
  const req = new NextRequest("http://localhost:3000/api/admin/orders", {
    method: "PATCH",
    headers: jsonHeaders(admin.token),
    body: JSON.stringify(body),
  });
  const res = await adminOrdersPATCH(req);
  const data: any = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function retryPayment(user: { token: string }, orderId: string, gateway = "saderat") {
  const req = new NextRequest("http://localhost:3000/api/payments", {
    method: "POST",
    headers: jsonHeaders(user.token),
    body: JSON.stringify({ orderId, gateway }),
  });
  const res = await paymentsPOST(req);
  const data: any = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

/* ================================================================
   ۱) پرداخت موفق → کاهش موجودی دقیقاً یک‌بار
   ================================================================ */
describe("فاز ۲.۲ — چرخه سفارش/پرداخت/موجودی", () => {
  test("سناریو ۱: سفارش آنلاین + Callback موفق → pay یک‌بار + موجودی یک‌بار کم", async () => {
    const user = await makeUser();
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 5, categoryId: cat.id });

    // ثبت سفارش آنلاین → موجودی همان لحظه کسر می‌شود
    const placed = await placeOrder(user, [{ productId: product.id, qty: 2 }], {
      paymentMethod: "online",
      gateway: "saderat",
    });
    expect(placed.status).toBe(200);
    expect(placed.data.order.status).toBe("awaiting_payment");
    expect(placed.data.payment).toBeTruthy();
    expect(placed.data.payment.gatewayOrderId).toBeGreaterThan(0);

    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(p1.stock).toBe(3); // ۵ − ۲
    expect(p1.sold).toBe(2);

    const payment = await db.payment.findFirst({ where: { orderId: placed.data.order.id } });
    expect(payment.status).toBe("redirected");
    expect(payment.gatewayOrderId).toBe(placed.data.payment.gatewayOrderId);
    nextGatewayOrderIdSeen = Math.max(nextGatewayOrderIdSeen, payment.gatewayOrderId);

    // Callback موفق (بانک شبیه‌سازی‌شده) → verify سروری → pay
    const outcome = await processPaymentCallback({
      gateway: "saderat",
      authority: payment.authority,
      result: "success",
      amount: payment.amount,
      reference: "SDRF-TEST-1",
    });
    expect(outcome.ok).toBe(true);

    const payment2 = await db.payment.findUnique({ where: { id: payment.id } });
    const order = await db.order.findUnique({ where: { id: placed.data.order.id } });
    expect(payment2.status).toBe("verified");
    /* reference قطعی = مرجع verify سروری (شبیه‌سازی‌شده خودش مرجع می‌سازد و
       بر مرجع Callback اولویت دارد — ادعای کلاینت هرگز مبنا نیست) */
    expect(payment2.reference).toBeTruthy();
    expect(order.status).toBe("paid");
    expect(order.paymentRef).toBe(payment2.reference);

    // Callback تکراری → idempotent، هیچ عارضه دوم
    const dup = await processPaymentCallback({
      gateway: "saderat",
      authority: payment.authority,
      result: "success",
      amount: payment.amount,
      reference: "SDRF-TEST-1",
    });
    expect(dup.duplicate).toBe(true);
    const payment3 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(payment3.reference).toBe(payment2.reference); // تغییر نکرد

    const p2 = await db.product.findUnique({ where: { id: product.id } });
    expect(p2.stock).toBe(3); // دوباره کم نشد
    expect(p2.sold).toBe(2);
    const loyaltyCount = await db.loyaltyTransaction.count({ where: { orderId: order.id } });
    expect(loyaltyCount).toBeLessThanOrEqual(1); // امتیاز فقط یک‌بار
  });

  /* ================================================================
     ۲) پرداخت ناموفق → سفارش/موجودی در وضعیت درست + تلاش مجدد
     ================================================================ */
  test("سناریو ۲: پرداخت ناموفق → موجودی رزرو می‌ماند (تلاش مجدد) + نشست جدید قابل صدور است", async () => {
    const user = await makeUser();
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 4, categoryId: cat.id });

    const placed = await placeOrder(user, [{ productId: product.id, qty: 1 }], {
      paymentMethod: "online",
      gateway: "saderat",
    });
    expect(placed.status).toBe(200);
    const payment = await db.payment.findFirst({ where: { orderId: placed.data.order.id } });

    // بانک رد کرد
    const failed = await processPaymentCallback({
      gateway: "saderat",
      authority: payment.authority,
      result: "failed",
      amount: payment.amount,
      message: "رد بانک",
    });
    expect(failed.ok).toBe(false);
    expect(failed.code).toBe("PAYMENT_FAILED");

    const payment2 = await db.payment.findUnique({ where: { id: payment.id } });
    expect(payment2.status).toBe("failed");

    // سفارش همچنان در انتظار پرداخت و موجودی «رزرو» است
    const order = await db.order.findUnique({ where: { id: placed.data.order.id } });
    expect(order.status).toBe("awaiting_payment");
    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(p1.stock).toBe(3); // رزرو باقی است — رها نشد (no double-release)

    // کاربر می‌تواند نشست جدید صادر کند (attemptNo=2، gatewayOrderId جدید یکتا)
    const retry = await retryPayment(user, placed.data.order.id);
    expect(retry.status).toBe(200);
    expect(retry.data.payment.attemptNo).toBe(2);
    expect(retry.data.payment.gatewayOrderId).toBeGreaterThan(0);
    expect(retry.data.payment.gatewayOrderId).not.toBe(payment.gatewayOrderId);

    const second = await db.payment.findFirst({
      where: { orderId: order.id, attemptNo: 2 },
    });
    expect(second.status).toBe("redirected");
  });

  /* ================================================================
     ۳) انقضا → لغو + آزادسازی موجودی
     ================================================================ */
  test("سناریو ۳: انقضای نشست و سفارش پرداخت‌نشده → Cleanup لغو + موجودی برمی‌گردد", async () => {
    const user = await makeUser();
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 7, categoryId: cat.id });

    const placed = await placeOrder(user, [{ productId: product.id, qty: 3 }], {
      paymentMethod: "online",
      gateway: "saderat",
    });
    expect(placed.status).toBe(200);
    const order = await db.order.findUnique({ where: { id: placed.data.order.id } });
    const payment = await db.payment.findFirst({ where: { orderId: order.id } });

    // شبیه‌سازی گذر زمان: ایجاد سفارش و نشست هر دو «قدیمی»
    const past = new Date(Date.now() - 48 * 3600_000); // فراتر از TTL سخت ۲۴ ساعت
    await db.order.update({ where: { id: order.id }, data: { createdAt: past } });
    await db.payment.update({
      where: { id: payment.id },
      data: { createdAt: past, expiresAt: new Date(Date.now() - 47 * 3600_000) },
    });

    const now = new Date();
    const summary = await runUnpaidOrderCleanup(now);
    expect(summary.errors).toBe(0);
    expect(summary.expiredPayments).toBeGreaterThanOrEqual(1);
    expect(summary.cancelledOrders).toBeGreaterThanOrEqual(1);

    const order2 = await db.order.findUnique({ where: { id: order.id } });
    const payment2 = await db.payment.findUnique({ where: { id: payment.id } });
    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(order2.status).toBe("cancelled");
    expect(payment2.status).toBe("failed");
    expect(p1.stock).toBe(7); // برگشت
    expect(p1.sold).toBe(0); // sold هم برگشت

    // رویداد حسابرسی
    const events = await db.orderEvent.findMany({ where: { orderId: order.id } });
    expect(events.some((e: any) => e.type === "status_change" && e.toStatus === "cancelled")).toBe(true);
    expect(events.some((e: any) => e.type === "stock_release")).toBe(true);
  });

  /* ================================================================
     ۴) اجرای مکرر Cleanup → idempotent
     ================================================================ */
  test("سناریو ۴: اجرای دوباره Cleanup → هیچ عارضه دوم", async () => {
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 7, categoryId: cat.id });
    const pBefore = await db.product.findUnique({ where: { id: product.id } });

    // سفارشِ سناریو ۳ همین محصول را آزاد کرده؛ دوباره اجرا کنیم
    const summary = await runUnpaidOrderCleanup(new Date());
    expect(summary.errors).toBe(0);
    expect(summary.cancelledOrders).toBe(0); // همه قبلاً تعیین‌تکلیف شده‌اند

    const pAfter = await db.product.findUnique({ where: { id: product.id } });
    expect(pAfter.stock).toBe(pBefore.stock); // دوباره اضافه نشد
    expect(pAfter.sold).toBe(pBefore.sold);

    // لغو مجدد همان سفارش از مسیر مستقیم هم duplicate است
    const cancelledOrders = await db.order.findMany({ where: { status: "cancelled" }, take: 1 });
    if (cancelledOrders.length) {
      const r = await cancelOrder({
        orderId: cancelledOrders[0].id,
        source: "test-duplicate",
        quiet: true,
      });
      expect(r.duplicate).toBe(true);
      expect(r.code).toBe("ALREADY_CANCELLED");
    }
  });

  /* ================================================================
     ۵) لغو دستی ادمین + Audit Trail
     ================================================================ */
  test("سناریو ۵: لغو دستی ادمین → آزادسازی + ثبت عامل/علت/زمان", async () => {
    const admin = await makeUser({ role: "admin" });
    const user = await makeUser();
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 10, categoryId: cat.id });

    const placed = await placeOrder(user, [{ productId: product.id, qty: 4 }], {
      paymentMethod: "online",
      gateway: "saderat",
    });
    expect(placed.status).toBe(200);

    const r = await adminPatch(admin, {
      id: placed.data.order.id,
      status: "cancelled",
      reason: "درخواست مشتری — تست",
    });
    expect(r.status).toBe(200);
    expect(r.data.ok).toBe(true);
    expect(r.data.code).toBe("CANCELLED");

    const order = await db.order.findUnique({ where: { id: placed.data.order.id } });
    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(order.status).toBe("cancelled");
    expect(p1.stock).toBe(10);
    expect(p1.sold).toBe(0);

    // نشست باز پرداخت بسته شد
    const payments = await db.payment.findMany({ where: { orderId: order.id } });
    expect(payments.every((pm: any) => pm.status === "failed")).toBe(true);

    // Audit trail: عامل ادمین + علت + رویداد آزادسازی
    const events = await db.orderEvent.findMany({
      where: { orderId: order.id },
      orderBy: { createdAt: "asc" },
    });
    const statusChange = events.find((e: any) => e.type === "status_change" && e.toStatus === "cancelled");
    expect(statusChange).toBeTruthy();
    expect(statusChange.actorRole).toBe("admin");
    expect(statusChange.actorId).toBe(admin.id);
    expect(statusChange.reason).toContain("درخواست مشتری");
    expect(statusChange.createdAt instanceof Date).toBe(true);
    expect(events.some((e: any) => e.type === "stock_release")).toBe(true);
  });

  /* ================================================================
     ۶) دو لغو همزمان → فقط یک آزادسازی
     ================================================================ */
  test("سناریو ۶: لغو همزمان (cron + ادمین) → موجودی دقیقاً یک‌بار برمی‌گردد", async () => {
    const user = await makeUser();
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 6, categoryId: cat.id });

    const placed = await placeOrder(user, [{ productId: product.id, qty: 2 }], {
      paymentMethod: "online",
      gateway: "saderat",
    });
    expect(placed.status).toBe(200);
    const orderId = placed.data.order.id;

    const [r1, r2] = await Promise.all([
      cancelOrder({ orderId, source: "cron-test", quiet: true }),
      cancelOrder({ orderId, source: "admin-test", quiet: true }),
    ]);

    const winners = [r1, r2].filter((r) => r.ok && !r.duplicate);
    expect(winners.length).toBe(1);
    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(p1.stock).toBe(6); // یک‌بار +۲ برگشت، نه دوبار
    expect(p1.sold).toBe(0);

    const releases = await db.orderEvent.count({
      where: { orderId, type: "stock_release" },
    });
    expect(releases).toBe(1);
  });

  /* ================================================================
     ۷) دو خرید همزمان آخرین موجودی
     ================================================================ */
  test("سناریو ۷: stock=1 + دو سفارش همزمان → دقیقاً یکی موفق", async () => {
    const userA = await makeUser();
    const userB = await makeUser();
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 1, categoryId: cat.id });

    const [a, b] = await Promise.all([
      placeOrder(userA, [{ productId: product.id, qty: 1 }], { paymentMethod: "online", gateway: "saderat" }),
      placeOrder(userB, [{ productId: product.id, qty: 1 }], { paymentMethod: "online", gateway: "saderat" }),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses[0]).toBe(200);
    expect(statuses[1]).toBe(409);
    const loser = a.status === 409 ? a : b;
    const winner = a.status === 200 ? a : b;
    expect(loser.data.code).toBe("OUT_OF_STOCK");
    expect(winner.data.order.status).toBe("awaiting_payment");

    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(p1.stock).toBe(0);
    expect(p1.sold).toBe(1);
  });

  /* ================================================================
     ۸) سفارش کیف‌پولی + لغو با بازگشت وجه → سازگاری کیف پول/تسویه
     ================================================================ */
  test("سناریو ۸: لغو سفارش کیف‌پولی → بازگشت وجه یک‌بار + تسویه فروشنده سفارش لغوشده را نمی‌بیند", async () => {
    const seller = await db.seller.create({
      data: { name: "فروشنده تست ۲.۲", slug: `slr-${Date.now()}`, commission: 10, active: true },
    });
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 5, price: 200_000, sellerId: seller.id, categoryId: cat.id });

    const user = await makeUser({ walletBalance: 200_000 });
    const admin = await makeUser({ role: "admin" });

    const placed = await placeOrder(user, [{ productId: product.id, qty: 1 }], { paymentMethod: "wallet" });
    expect(placed.status).toBe(200);
    expect(placed.data.order.status).toBe("paid");

    const u1 = await db.user.findUnique({ where: { id: user.id } });
    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(u1.walletBalance).toBe(0); // پرداخت کامل
    expect(p1.stock).toBe(4);

    // لغو بدون تأیید صریح بازگشت وجه → رد (تعیین تکلیف پول)
    const rejected = await adminPatch(admin, { id: placed.data.order.id, status: "cancelled", reason: "بدون بازگشت وجه" });
    expect(rejected.status).toBe(409);
    expect(rejected.data.code).toBe("NEEDS_REFUND_DECISION");

    // لغو با refundWallet=true → وجه برمی‌گردد، موجودی آزاد می‌شود
    const r = await adminPatch(admin, {
      id: placed.data.order.id,
      status: "cancelled",
      reason: "مرجوعی تست",
      refundWallet: true,
    });
    expect(r.status).toBe(200);
    expect(r.data.code).toBe("CANCELLED_WALLET_REFUNDED");

    const u2 = await db.user.findUnique({ where: { id: user.id } });
    expect(u2.walletBalance).toBe(200_000); // کامل برگشت

    // دفتر کل: دقیقاً یک برداشت و یک بازگشت برای این سفارش
    const ledger = await db.walletTransaction.findMany({
      where: { referenceId: placed.data.order.id },
      orderBy: { createdAt: "asc" },
    });
    expect(ledger.length).toBe(2);
    const totalDelta = ledger.reduce((s: number, t: any) => s + t.amount, 0);
    expect(totalDelta).toBe(0); // بدهی/بستانکاری خالص صفر — no free money

    const p2 = await db.product.findUnique({ where: { id: product.id } });
    expect(p2.stock).toBe(5);

    // تسویه فروشنده: سفارش لغوشده حساب نمی‌شود
    const from = new Date(Date.now() - 3600_000);
    const to = new Date(Date.now() + 3600_000);
    const settlement = await computeSettlement(seller.id, from, to);
    expect(settlement.orderCount).toBe(0); // سفارش cancelled مستثنی
    expect(settlement.grossSales).toBe(0);
  });

  /* ================================================================
     ۹) انتقال‌های نامعتبر + لغو naive سفارش آنلاینِ paid
     ================================================================ */
  test("سناریو ۹: ماشین وضعیت — انتقال نامعتبر و paid دستی رد می‌شود", async () => {
    const admin = await makeUser({ role: "admin" });
    const user = await makeUser();
    const cat = await makeCategory();
    const product = await makeProduct({ stock: 5, categoryId: cat.id });

    // paid فقط از verify درگاه
    const placed = await placeOrder(user, [{ productId: product.id, qty: 1 }], {
      paymentMethod: "online",
      gateway: "saderat",
    });
    const payPatch = await adminPatch(admin, { id: placed.data.order.id, status: "paid" });
    expect(payPatch.status).toBe(409);
    expect(payPatch.data.code).toBe("PAID_VIA_VERIFY_ONLY");

    // سفارش را پرداخت‌شده کنیم (از مسیر واقعی)
    const payment = await db.payment.findFirst({ where: { orderId: placed.data.order.id } });
    await processPaymentCallback({
      gateway: "saderat",
      authority: payment.authority,
      result: "success",
      amount: payment.amount,
      reference: "SDRF-TEST-9",
    });
    const order = await db.order.findUnique({ where: { id: placed.data.order.id } });
    expect(order.status).toBe("paid");

    // لغو naive سفارش آنلاینِ پرداخت‌شده → رد؛ فقط از مسیر بازپرداخت کامل
    const naive = await adminPatch(admin, { id: order.id, status: "cancelled", reason: "لغو naive" });
    expect(naive.status).toBe(409);
    expect(naive.data.code).toBe("REQUIRES_GATEWAY_REFUND");

    // انتقال نامعتبر: paid → awaiting_payment
    const invalid = await adminPatch(admin, { id: order.id, status: "awaiting_payment" });
    expect(invalid.status).toBe(409);
    expect(invalid.data.code).toBe("INVALID_TRANSITION");

    // مسیر مجاز: paid → processing → shipped → delivered
    const proc = await adminPatch(admin, { id: order.id, status: "processing", reason: "آماده‌سازی" });
    expect(proc.status).toBe(200);
    const ship = await adminPatch(admin, { id: order.id, status: "shipped" });
    expect(ship.status).toBe(200);
    const deliv = await adminPatch(admin, { id: order.id, status: "delivered" });
    expect(deliv.status).toBe(200);

    // پایانی → هیچ انتقالی مجاز نیست
    const afterDeliv = await adminPatch(admin, { id: order.id, status: "cancelled", reason: "دیرهنگام" });
    expect(afterDeliv.status).toBe(409);
    expect(afterDeliv.data.code).toBe("NOT_CANCELLABLE");

    // موجودی در تمام این مسیر تغییر نکرد
    const p1 = await db.product.findUnique({ where: { id: product.id } });
    expect(p1.stock).toBe(4);
  });
});
