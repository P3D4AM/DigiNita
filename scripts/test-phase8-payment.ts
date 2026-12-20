/**
 * Phase 8.5 — تست پرداخت: ۱۰ سناریوی خطا و لبه
 * -----------------------------------------------------------------
 *  ۱) success              — مسیر اصلی موفق
 *  ۲) failed + retry       — رد بانک، سپس موفق با تلاش دوم
 *  ۳) callback duplicate   — سه Callback همزمان → یک پردازش
 *  ۴) callback delayed     — Callback دیرهنگام (بعد از انقضا) → هنوز معتبر
 *  ۵) browser closed       — کاربر برگشت؛ انقضای تنبل → retry موفق
 *  ۶) gateway timeout      — درگاه واقعی غیرقابل‌دسترس → failed تمیز + retry
 *  ۷) amount mismatch      — مبلغ Callback ≠ نشست → رد کامل
 *  ۸) wrong authority      — شناسه ناموجود → PAYMENT_NOT_FOUND
 *  ۹) already paid         — پرداخت دوباره سفارش paid → 409
 * ۱۰) forged signature     — امضای جعلی → 401 بدون هیچ اثری
 *
 * اجرا: bun scripts/test-phase8-payment.ts
 */
import { PrismaClient } from "@prisma/client";
import { signSimCallback } from "../src/lib/payments/simulate";
import { hashPassword } from "../src/lib/password";
import { signAccessToken } from "../src/lib/jwt";
import { loadProjectEnv } from "../src/lib/env";

loadProjectEnv();
const B = process.env.TEST_BASE_URL || "http://localhost:3000";
const db = new PrismaClient();

let passCount = 0, failCount = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`);
  if (ok) passCount++; else failCount++;
}

const JSONH = { "Content-Type": "application/json" };
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, ...JSONH });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SUFFIX = Math.random().toString(36).slice(2, 8);

async function j(url: string, init?: RequestInit) {
  const res = await fetch(B + url, init);
  const text = await res.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 150) }; }
  return { status: res.status, data };
}

/** کاربر تستی مستقیم در DB + توکن محلی (بدون rate-limit لاگین) */
async function makeAdmin() {
  const user = await db.user.create({
    data: { phone: "0917" + String(Math.floor(10000000 + Math.random() * 89999999)).slice(0, 8) + "0", password: await hashPassword("Adm1234!" + SUFFIX), name: `تست پرداخت-ادمین ${SUFFIX}`, role: "admin" },
  });
  return { id: user.id, token: signAccessToken({ id: user.id, role: user.role }) };
}

async function makeUser() {
  const user = await db.user.create({
    data: { phone: "0916" + String(Math.floor(10000000 + Math.random() * 89999999)).slice(0, 8) + "0", password: await hashPassword("Pay1234!"), name: `تست پرداخت ${SUFFIX}` },
  });
  return { id: user.id, token: signAccessToken({ id: user.id, role: user.role }) };
}

const cleanupIds: { users: string[]; products: string[]; orders: string[]; paymentIds: string[] } = { users: [], products: [], orders: [], paymentIds: [] };

async function cleanup() {
  try {
    for (const pid of cleanupIds.paymentIds) await db.payment.deleteMany({ where: { id: pid } });
    for (const oid of cleanupIds.orders) {
      await db.payment.deleteMany({ where: { orderId: oid } });
      await db.orderItem.deleteMany({ where: { orderId: oid } });
      await db.orderShippingAddress.deleteMany({ where: { orderId: oid } });
      await db.loyaltyTransaction.deleteMany({ where: { orderId: oid } });
      await db.orderRequest.deleteMany({ where: { orderId: oid } });
      await db.order.deleteMany({ where: { id: oid } });
    }
    for (const pid of cleanupIds.products) {
      await db.orderItem.deleteMany({ where: { productId: pid } });
      await db.product.deleteMany({ where: { id: pid } });
    }
    for (const uid of cleanupIds.users) {
      await db.walletTransaction.deleteMany({ where: { userId: uid } });
      await db.loyaltyTransaction.deleteMany({ where: { userId: uid } });
      await db.notification.deleteMany({ where: { userId: uid } });
      await db.refreshToken.deleteMany({ where: { userId: uid } });
      await db.orderRequest.deleteMany({ where: { userId: uid } });
      await db.userBadge.deleteMany({ where: { userId: uid } });
      await db.missionProgress.deleteMany({ where: { userId: uid } });
      await db.payment.deleteMany({ where: { userId: uid } });
      await db.user.deleteMany({ where: { id: uid } });
    }
    // تنظیمات درگاه را به حالت اولیه برگردان (اگر عوض شده)
    const row = await db.setting.findUnique({ where: { key: "payment:saderat" } });
    if (row && row.value.includes("p8-timeout-test")) {
      await db.setting.delete({ where: { key: "payment:saderat" } }).catch(() => {});
    }
  } catch (e) {
    console.log("  (پاکسازی ناقص — بی‌خطر):", (e as any)?.message?.slice(0, 100));
  }
}

async function makeProduct(price = 800_000, stock = 20) {
  const category = await db.category.findFirstOrThrow();
  const p = await db.product.create({
    data: {
      title: `کالای پرداخت ${SUFFIX}-${Math.random().toString(36).slice(2, 6)}`, brand: "PayTest",
      price, discount: 0, stock, description: "تست پرداخت",
      images: JSON.stringify(["/placeholder.svg"]), categoryId: category.id,
    },
  });
  cleanupIds.products.push(p.id);
  return p;
}

/** سفارش آنلاین + نشست پرداخت اولیه */
async function startPayment(user: { id: string; token: string }, product: { id: string; price: number }, gateway = "saderat") {
  const order = await j("/api/orders", {
    method: "POST",
    headers: { ...auth(user.token), "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({
      items: [{ productId: product.id, qty: 1 }],
      address: { receiver: "تست", phone: "09160000000", province: "تهران", city: "تهران", address: "تست", postal: "" },
      paymentMethod: "online", gateway, shippingMethod: "pickup",
    }),
  });
  const orderId = order.data?.order?.id as string;
  if (!orderId) throw new Error("سفارش ساخته نشد: " + JSON.stringify(order.data).slice(0, 150));
  cleanupIds.orders.push(orderId);
  const payment = await db.payment.findFirst({ where: { orderId }, orderBy: { attemptNo: "desc" } });
  if (!payment) throw new Error("نشست پرداخت ساخته نشد");
  cleanupIds.paymentIds.push(payment.id);
  return { orderId, payment };
}

/** فرم بانک شبیه‌سازی‌شده */
async function payAtBank(token: string, authority: string, card: string, cvv = "123", otp = "12345") {
  return j("/api/payments/simulate", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ authority, card: { num: card, month: "12", year: "28", cvv }, otp }),
  });
}

/** Callback امضاشده HTTP (مثل بانک واقعی) */
async function bankCallback(d: {
  gateway: string; authority: string; result: "success" | "failed" | "canceled";
  reference?: string | null; cardPan?: string | null; amount?: number | null;
}) {
  const ts = Date.now();
  const signature = signSimCallback({ ...d, ts });
  return j(`/api/payments/callback?gateway=${d.gateway}`, {
    method: "POST",
    headers: JSONH,
    body: JSON.stringify({ ...d, ts, signature }),
  });
}

async function main() {
  console.log("══════════ Phase 8.5 — Payment: ۱۰ سناریو ══════════\n");
  const user = await makeUser();
  cleanupIds.users.push(user.id);
  const GOOD_CARD = "6037991122334455";

  /* ========== ۱) success — مسیر اصلی ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    const sim = await payAtBank(user.token, payment.authority!, GOOD_CARD);
    const pay = await db.payment.findUnique({ where: { id: payment.id } });
    const order = await db.order.findUnique({ where: { id: orderId } });
    check("۱. success: بانک تأیید + verify سروری", sim.data?.ok === true && pay?.status === "verified" && order?.status === "paid");
    check("۱. success: مرجع + کارت ماسک‌شده", !!pay?.reference && pay.cardPan === "**** 4455");
  }

  /* ========== ۲) failed + retry ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    const decline = await payAtBank(user.token, payment.authority!, "6037990000000000"); // منتهی به 0000
    let pay = await db.payment.findUnique({ where: { id: payment.id } });
    let order = await db.order.findUnique({ where: { id: orderId } });
    check("۲. failed: رد بانک → Payment=failed", decline.status === 200 && decline.data?.ok === false && pay?.status === "failed",
      decline.data?.message?.slice(0, 50) || "");
    check("۲. failed: سفارش هنوز awaiting_payment", order?.status === "awaiting_payment");

    const retry = await j("/api/payments", {
      method: "POST",
      headers: auth(user.token),
      body: JSON.stringify({ orderId, gateway: "saderat" }),
    });
    const pay2 = await db.payment.findFirst({ where: { orderId }, orderBy: { attemptNo: "desc" } });
    cleanupIds.paymentIds.push(pay2!.id);
    check("۲. retry: نشست دوم (attemptNo=2)", retry.status === 200 && retry.data?.payment?.attemptNo === 2);
    const sim2 = await payAtBank(user.token, retry.data.payment.authority, GOOD_CARD);
    pay = await db.payment.findUnique({ where: { id: pay2!.id } });
    order = await db.order.findUnique({ where: { id: orderId } });
    check("۲. retry: تلاش دوم موفق", sim2.data?.ok === true && pay?.status === "verified" && order?.status === "paid");
  }

  /* ========== ۳) callback duplicate — سه بار همزمان ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    const before = await db.user.findUnique({ where: { id: user.id }, select: { loyaltyPoints: true } });
    const [c1, c2, c3] = await Promise.all([
      bankCallback({ gateway: "saderat", authority: payment.authority!, result: "success", reference: "REF-DUP", cardPan: "**** 1111", amount: payment.amount }),
      bankCallback({ gateway: "saderat", authority: payment.authority!, result: "success", reference: "REF-DUP", cardPan: "**** 1111", amount: payment.amount }),
      bankCallback({ gateway: "saderat", authority: payment.authority!, result: "success", reference: "REF-DUP", cardPan: "**** 1111", amount: payment.amount }),
    ]);
    const outcomes = [c1, c2, c3].map((c) => c.data);
    const processed = outcomes.filter((o) => o?.ok === true && o?.duplicate === false).length;
    const duplicates = outcomes.filter((o) => o?.duplicate === true).length;
    const after = await db.user.findUnique({ where: { id: user.id }, select: { loyaltyPoints: true } });
    const loyaltyRows = await db.loyaltyTransaction.count({ where: { orderId } });
    check("۳. duplicate: دقیقاً ۱ پردازش از ۳ Callback", processed === 1 && duplicates === 2, `${processed} پردازش / ${duplicates} تکراری`);
    check("۳. duplicate: امتیاز فقط یک‌بار", loyaltyRows === 1, `${loyaltyRows} ردیف امتیاز`);
  }

  /* ========== ۴) callback delayed — بعد از انقضای نشست ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    /* شبیه‌سازی تأخیر بانک: نشست از نظر زمانی منقضی اما هنوز pending
       (پول مشتری گرفته شده — باید شرف رفتار شود) */
    await db.payment.update({ where: { id: payment.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    const late = await bankCallback({
      gateway: "saderat", authority: payment.authority!, result: "success",
      reference: "REF-LATE", cardPan: "**** 2222", amount: payment.amount,
    });
    const pay = await db.payment.findUnique({ where: { id: payment.id } });
    const order = await db.order.findUnique({ where: { id: orderId } });
    check("۴. delayed: Callback دیرهنگامِ معتبر پردازش می‌شود",
      late.data?.ok === true && pay?.status === "verified" && order?.status === "paid",
      late.data?.code || "");

    /* حالت مقابل: نشست قبلاً lazy-expire شده (failed) → Callback = ALREADY_PROCESSED، بدون عارضه */
    const p2 = await makeProduct();
    const s2 = await startPayment(user, p2);
    await db.payment.update({ where: { id: s2.payment.id }, data: { expiresAt: new Date(Date.now() - 120_000) } });
    const poll = await j(`/api/payments/${s2.payment.id}`, { headers: auth(user.token) });
    check("۴b. lazy-expiry: poll بعد از انقضا → failed", poll.data?.payment?.status === "failed", poll.data?.payment?.message?.slice(0, 40) || "");
    const late2 = await bankCallback({ gateway: "saderat", authority: s2.payment.authority!, result: "success", reference: "REF-L2", amount: s2.payment.amount });
    const order2 = await db.order.findUnique({ where: { id: s2.orderId } });
    const pay2 = await db.payment.findUnique({ where: { id: s2.payment.id } });
    check("۴b. Callback دیرهنگام برای نشست منقضی → پول شرف رفتار می‌شود",
      late2.data?.ok === true && pay2?.status === "verified" && order2?.status === "paid",
      `code=${late2.data?.code}`);
  }

  /* ========== ۵) user closes browser — بدون simulate ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    /* کاربر تب را بست: هیچ بانکی صدا زده نمی‌شود → انقضای تنبل */
    await db.payment.update({ where: { id: payment.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    const poll = await j(`/api/payments/${payment.id}`, { headers: auth(user.token) });
    check("۵. browser-closed: انقضای تنبل → failed", poll.data?.payment?.status === "failed");

    /* simulate روی نشست بسته → 409 SESSION_CLOSED */
    const closed = await payAtBank(user.token, payment.authority!, GOOD_CARD);
    check("۵b. simulate روی نشست بسته → 409", closed.status === 409 && closed.data?.code === "SESSION_CLOSED", `status=${closed.status}`);

    /* کاربر برمی‌گردد و دوباره اقدام می‌کند → موفق */
    const retry = await j("/api/payments", {
      method: "POST", headers: auth(user.token),
      body: JSON.stringify({ orderId, gateway: "mellat" }),
    });
    const pay2 = retry.data?.payment;
    if (pay2?.id) cleanupIds.paymentIds.push(pay2.id);
    const sim = await payAtBank(user.token, pay2.authority, GOOD_CARD);
    const order = await db.order.findUnique({ where: { id: orderId } });
    check("۵c. بازگشت کاربر → retry با درگاه دیگر موفق", sim.data?.ok === true && order?.status === "paid");
  }

  /* ========== ۶) gateway timeout — درگاه واقعی غیرقابل‌دسترس ========== */
  {
    const p = await makeProduct();
    const { orderId } = await startPayment(user, p, "saderat");
    await db.orderItem.deleteMany({ where: { orderId } }).catch(() => {});
    /* درگاه را واقعی با terminal ساختگی کن → آدرس شاپراک در سندباکس غیرقابل‌دسترس.
       از مسیر رسمی ادمین می‌نویسیم (رمزنگاری + ابطال کش credentials) تا تست
       قطعی باشد — نوشتن مستقیم DB کش ۶۰ثانیه‌ای سرور را کهنه نگه می‌داشت. */
    const admin6 = await makeAdmin();
    cleanupIds.users.push(admin6.id);
    const save6 = await j("/api/admin/payments", {
      method: "POST", headers: auth(admin6.token),
      body: JSON.stringify({ action: "save-config", gateway: "saderat", config: { mode: "real", terminalId: "p8-timeout-test-123" } }),
    });
    check("۶-pre. ذخیره پیکربندی real از مسیر ادمین موفق", save6.status === 200 && save6.data?.ok === true, `status=${save6.status}`);
    const t0 = Date.now();
    const boom = await j("/api/payments", {
      method: "POST", headers: auth(user.token),
      body: JSON.stringify({ orderId, gateway: "saderat" }),
    });
    const dt = Date.now() - t0;
    const pay = await db.payment.findFirst({ where: { orderId }, orderBy: { attemptNo: "desc" } });
    if (pay?.id) cleanupIds.paymentIds.push(pay.id);
    const order = await db.order.findUnique({ where: { id: orderId } });
    check("۶. gateway-timeout: 502 GATEWAY_CREATE_FAILED", boom.status === 502 && boom.data?.code === "GATEWAY_CREATE_FAILED",
      `status=${boom.status} در ${dt}ms`);
    check("۶b. نشست failed با پیام خطای شبکه", pay?.status === "failed" && !!pay?.message?.includes("برقرار نشد"),
      pay?.message?.slice(0, 60) || "");
    check("۶c. سفارش سالم ماند (awaiting_payment)", order?.status === "awaiting_payment");
    check("۶d. سقف زمانی fetchWithTimeout رعایت شد", dt < 20_000, `${(dt / 1000).toFixed(1)}s`);

    /* برگرداندن به simulated و retry موفق — از همان مسیر ادمین (ابطال کش) */
    await j("/api/admin/payments", {
      method: "POST", headers: auth(admin6.token),
      body: JSON.stringify({ action: "save-config", gateway: "saderat", config: { mode: "simulated" } }),
    });
    const retry = await j("/api/payments", {
      method: "POST", headers: auth(user.token),
      body: JSON.stringify({ orderId, gateway: "saderat" }),
    });
    const pay3 = await db.payment.findFirst({ where: { orderId }, orderBy: { attemptNo: "desc" } });
    if (pay3?.id) cleanupIds.paymentIds.push(pay3.id);
    const sim = await payAtBank(user.token, retry.data?.payment?.authority, GOOD_CARD);
    const orderAfter = await db.order.findUnique({ where: { id: orderId } });
    check("۶e. بعد از رفع درگاه → retry موفق", sim.data?.ok === true && orderAfter?.status === "paid");
  }

  /* ========== ۷) amount mismatch ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    const wrong = await bankCallback({
      gateway: "saderat", authority: payment.authority!, result: "success",
      reference: "REF-FAKE-AMT", amount: payment.amount - 123_456, // مبلغ دست‌کاری‌شده!
    });
    const pay = await db.payment.findUnique({ where: { id: payment.id } });
    const order = await db.order.findUnique({ where: { id: orderId } });
    check("۷. amount-mismatch: رد کامل", wrong.data?.ok === false && wrong.data?.code === "AMOUNT_MISMATCH", `code=${wrong.data?.code}`);
    check("۷b. هیچ تغییری در وضعیت (هنوز باز)", pay?.status === "redirected" && order?.status === "awaiting_payment");
    /* Callback درست بعدش می‌رسد → پردازش عادی */
    const right = await bankCallback({
      gateway: "saderat", authority: payment.authority!, result: "success",
      reference: "REF-RIGHT", amount: payment.amount,
    });
    const order2 = await db.order.findUnique({ where: { id: orderId } });
    check("۷c. Callback صحیح بعدی پذیرفته می‌شود", right.data?.ok === true && order2?.status === "paid");
  }

  /* ========== ۸) wrong authority ========== */
  {
    const wrongAuth = await bankCallback({
      gateway: "saderat", authority: "SDT-DOES-NOT-EXIST-0000", result: "success", amount: 1000,
    });
    check("۸. wrong-authority: PAYMENT_NOT_FOUND", wrongAuth.data?.code === "PAYMENT_NOT_FOUND", `code=${wrongAuth.data?.code}`);
    const p = await makeProduct();
    const { payment } = await startPayment(user, p);
    const otherGateway = await bankCallback({
      gateway: "mellat", authority: payment.authority!, result: "success", amount: payment.amount,
    });
    check("۸b. Callback با درگاه متفاوت → GATEWAY_MISMATCH", otherGateway.data?.code === "GATEWAY_MISMATCH", `code=${otherGateway.data?.code}`);
    const payStill = await db.payment.findUnique({ where: { id: payment.id } });
    check("۸c. نشست دست‌نخورده ماند", payStill?.status === "redirected");
  }

  /* ========== ۹) already paid ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    await payAtBank(user.token, payment.authority!, GOOD_CARD);
    const again = await j("/api/payments", {
      method: "POST", headers: auth(user.token),
      body: JSON.stringify({ orderId, gateway: "saderat" }),
    });
    check("۹. already-paid: شروع پرداخت جدید → 409", again.status === 409 && again.data?.code === "NOT_AWAITING_PAYMENT",
      `status=${again.status} code=${again.data?.code}`);
    const again2 = await payAtBank(user.token, payment.authority!, GOOD_CARD);
    check("۹b. simulate روی نشست verified → 409", again2.status === 409 && again2.data?.code === "SESSION_CLOSED", `status=${again2.status}`);
    const payCount = await db.payment.count({ where: { orderId, status: "verified" } });
    check("۹c. فقط یک نشست verified", payCount === 1);
  }

  /* ========== ۱۰) forged signature ========== */
  {
    const p = await makeProduct();
    const { orderId, payment } = await startPayment(user, p);
    /* بدون امضا */
    const noSig = await j(`/api/payments/callback?gateway=saderat`, {
      method: "POST", headers: JSONH,
      body: JSON.stringify({ gateway: "saderat", authority: payment.authority!, result: "success", ts: Date.now() }),
    });
    /* امضای غلط */
    const badSig = await j(`/api/payments/callback?gateway=saderat`, {
      method: "POST", headers: JSONH,
      body: JSON.stringify({ gateway: "saderat", authority: payment.authority!, result: "success", ts: Date.now(), signature: "deadbeef" }),
    });
    /* امضای معتبر اما روی داده دست‌کاری‌شده (amount داخل امضا → جعل ممکن نیست) */
    const forged = await j(`/api/payments/callback?gateway=saderat`, {
      method: "POST", headers: JSONH,
      body: JSON.stringify({
        gateway: "saderat", authority: payment.authority!, result: "success",
        amount: 1000, ts: Date.now(),
        signature: signSimCallback({ gateway: "saderat", authority: payment.authority!, result: "success", ts: Date.now(), amount: payment.amount }),
      }),
    });
    const pay = await db.payment.findUnique({ where: { id: payment.id } });
    const order = await db.order.findUnique({ where: { id: orderId } });
    check("۱۰. بدون امضا → 401", noSig.status === 401, `status=${noSig.status}`);
    check("۱۰b. امضای غلط → 401", badSig.status === 401, `status=${badSig.status}`);
    check("۱۰c. امضای معتبر + amount دست‌کاری → 401", forged.status === 401, `status=${forged.status}`);
    check("۱۰d. هیچ اثری روی داده (هنوز باز)", pay?.status === "redirected" && order?.status === "awaiting_payment");
  }

  console.log(`\n══════════ نتیجه فاز ۸.۵: ${passCount} سبز / ${failCount} قرمز ══════════`);
  await cleanup();
  await db.$disconnect();
  process.exit(failCount ? 1 : 0);
}

main().catch(async (e) => {
  console.error("💥 خطا:", e);
  await cleanup();
  await db.$disconnect();
  process.exit(1);
});
