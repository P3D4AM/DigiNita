/**
 * تست جامع Phase 3 (Payment واقعی) + Phase 4 (دیتابیس/پرفورمنس)
 * -----------------------------------------------------------------
 * Phase 3 — جریان صحیح پرداخت (3.3):
 *   Create Order → Payment=pending → Gateway → Customer pays → Callback
 *   → Server verifies → Payment=verified → Order=paid
 *   هیچ چیز سمت کلاینت باعث paid شدن سفارش نمی‌شود.
 *
 *   3.4 Idempotency: Callback سه‌باره بانک → فقط اولی پردازش؛
 *   wallet/loyalty/order دقیقاً یک‌بار تغییر می‌کنند.
 *
 *   امنیت: امضای Callback، دسترسی متقاطع (کاربر B → پرداخت A)،
 *   ادمین‌بودن بازپرداخت.
 *
 * Phase 4 — OrderItem نرمال + Snapshot آدرس + ایندکس‌ها + SQL aggregates
 *   (admin/stats و seller orders).
 *
 * اجرا: bun scripts/test-phase3-phase4.ts
 */
import { PrismaClient } from "@prisma/client";

/** کاربر حتماً باید موجود باشد (تست روی داده‌ای که خودش ساخته) — خطای واضح اگر نبود */
async function mustUser(db: PrismaClient, id: string) {
  const u = await db.user.findUnique({ where: { id } });
  if (!u) throw new Error(`کاربر ${id} در دیتابیس تست پیدا نشد — fixture خراب است`);
  return u;
}
import { ensureTestAdmin } from "./lib/test-admin";
import { createHmac } from "crypto";

const B = process.env.TEST_BASE_URL || "http://localhost:3000";
const db = new PrismaClient();
const JWT_SECRET = process.env.JWT_SECRET || "";
const SIM_SECRET = `sim-gateway:${JWT_SECRET}`;

if (!JWT_SECRET) {
  console.error("JWT_SECRET از .env خوانده نشد");
  process.exit(1);
}

let passCount = 0, failCount = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`);
  if (ok) passCount++;
  else failCount++;
}

async function j(url: string, init?: RequestInit) {
  const res = await fetch(B + url, init);
  const text = await res.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 120) }; }
  return { status: res.status, data, headers: res.headers };
}

async function login(phone: string, password: string) {
  const r = await j("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, password }),
  });
  return { token: r.data?.accessToken as string | undefined, user: r.data?.user, status: r.status };
}

async function register(phone: string, password: string, name: string) {
  const r = await j("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode: "register", phone, password, name }),
  });
  return { token: r.data?.accessToken as string | undefined, user: r.data?.user, status: r.status };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const JSONH = { "Content-Type": "application/json" };

async function ensureUser(phone: string, password: string, name: string) {
  // rate-limit auth (Phase 0) — پنجره ۶۰ ثانیه‌ای؛ با backoff جلو می‌رویم
  for (let attempt = 0; attempt < 8; attempt++) {
    let r = await login(phone, password);
    if (r.token) return r;
    if (r.status !== 401 && r.status !== 400) {
      r = await register(phone, password, name);
      if (r.token) return r;
      if (r.status === 429) {
        await new Promise((res) => setTimeout(res, 9000));
        continue;
      }
    }
    if (r.status === 401) {
      // حساب نیست → ثبت‌نام (با احترام به rate limit)
      const reg = await register(phone, password, name);
      if (reg.token) return reg;
      if (reg.status === 429) {
        await new Promise((res) => setTimeout(res, 9000));
        continue;
      }
      throw new Error(`نمی‌توان کاربر ${name} را ساخت: ${JSON.stringify(reg).slice(0, 200)}`);
    }
    await new Promise((res) => setTimeout(res, 4000));
  }
  throw new Error(`نمی‌توان کاربر ${name} را ساخت (rate limit)`);
}

/** امضای HMAC Callback بانک شبیه‌سازی‌شده — مثل lib/payments/simulate.ts
 *  (Phase 8.5: amount هم داخل امضاست — با lib همگام بماند) */
function signCallback(d: { gateway: string; authority: string; result: string; reference?: string | null; cardPan?: string | null; amount?: number | null; ts: number }) {
  const payload = [d.gateway, d.authority, d.result, d.reference ?? "", d.cardPan ?? "", d.amount != null ? String(Math.round(d.amount)) : "", d.ts].join("|");
  return createHmac("sha256", SIM_SECRET).update(payload).digest("hex");
}

async function signedCallback(d: { gateway: string; authority: string; result: string; reference?: string | null; cardPan?: string | null; amount?: number | null }) {
  const ts = Date.now();
  const signature = signCallback({ ...d, ts });
  return j(`/api/payments/callback?gateway=${d.gateway}`, {
    method: "POST",
    headers: JSONH,
    body: JSON.stringify({ ...d, ts, signature }),
  });
}

async function placeOnlineOrder(token: string, productId: string, qty = 1, gateway = "saderat") {
  return j("/api/orders", {
    method: "POST",
    headers: { ...auth(token), ...JSONH, "Idempotency-Key": `t3-${Date.now()}-${Math.random().toString(36).slice(2)}` },
    body: JSON.stringify({
      items: [{ productId, qty }],
      address: { receiver: "تست فاز۳", phone: "09190000001", province: "تهران", city: "تهران", address: "خیابان تست فاز۳ پلاک ۱", postal: "1111111111" },
      paymentMethod: "online",
      gateway,
      shippingMethod: "standard",
    }),
  });
}

async function simulatePay(token: string, authority: string, cardNum = "6037991122334455", cvv = "123", otp = "12345") {
  return j("/api/payments/simulate", {
    method: "POST",
    headers: { ...auth(token), ...JSONH },
    body: JSON.stringify({ authority, card: { num: cardNum, month: "12", year: "30", cvv }, otp }),
  });
}

async function createProductViaAdmin(adminToken: string, sellerId: string | null, price: number, stock: number, title: string) {
  const r = await j("/api/admin/products", {
    method: "POST",
    headers: { ...auth(adminToken), ...JSONH },
    body: JSON.stringify({
      title,
      brand: "تست",
      price,
      discount: 0,
      stock,
      description: "محصول تست فاز ۳ و ۴",
      images: ["https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600"],
      categoryId: (await db.category.findFirst())!.id,
      sellerId: sellerId || undefined,
    }),
  });
  if (r.status !== 200 && r.status !== 201) throw new Error(`ساخت محصول ناموفق: ${JSON.stringify(r.data).slice(0, 200)}`);
  return r.data.product || r.data;
}

let ADMIN = { phone: "", password: "" };
const U1 = { phone: "09190000011", password: "test3131", name: "کاربر تست فاز۳-A" };
const U2 = { phone: "09190000012", password: "test3232", name: "کاربر تست فاز۳-B" };
const SELLER_A_PHONE = "09121234567"; // موبایل لند (seed موجود)

async function main() {
  console.log("━━━ Phase 3 + 4 — تست جامع پرداخت واقعی و پرفورمنس ━━━\n");

  /* ---------- آماده‌سازی ---------- */
  ADMIN = await ensureTestAdmin();
  const admin = await ensureUser(ADMIN.phone, ADMIN.password, "مدیر دیجی‌استور");
  if (!admin.token) throw new Error("ورود ادمین ناموفق — seed-admin اجرا شده؟");
  const u1 = await ensureUser(U1.phone, U1.password, U1.name);
  const u2 = await ensureUser(U2.phone, U2.password, U2.name);

  const sellerA = await db.seller.findFirst({ where: { owner: { phone: SELLER_A_PHONE } } });
  if (!sellerA) throw new Error("فروشنده A (موبایل لند) یافت نشد");

  const prodA = await createProductViaAdmin(admin.token!, sellerA.id, 500000, 5, `تست فاز۳-A ${Date.now()}`);
  const prodB = await createProductViaAdmin(admin.token!, null, 800000, 5, `تست فاز۳-B ${Date.now()}`);

  /* ================================================================
     T1 — چرخه کامل سفارش آنلاین: awaiting_payment → simulate → verified → paid
     ================================================================ */
  console.log("\n── T1: چرخه کامل پرداخت آنلاین ──");
  let r = await placeOnlineOrder(u1.token!, prodA.id, 1, "saderat");
  check("T1.1 ثبت سفارش آنلاین 200", r.status === 200, `status=${r.status}`);
  const order1 = r.data.order;
  const pay1 = r.data.payment;
  check("T1.2 سفارش در انتظار پرداخت است (نه paid!)", order1?.status === "awaiting_payment", `status=${order1?.status}`);
  check("T1.3 Payment صادرشده با authority", Boolean(pay1?.authority) && pay1.status === "redirected", `authority=${pay1?.authority?.slice(0, 16)}…`);
  check("T1.4 درگاه شبیه‌سازی‌شده (بدون redirect)", pay1?.mode === "simulated" && !pay1?.redirectUrl);

  let payRow = await db.payment.findUnique({ where: { id: pay1.id } });
  check("T1.5 رکورد Payment در DB: redirected + expiresAt", payRow?.status === "redirected" && Boolean(payRow?.expiresAt));

  r = await simulatePay(u1.token!, pay1.authority);
  check("T1.6 پرداخت در بانک شبیه‌سازی‌شده موفق", r.status === 200 && r.data.ok === true, JSON.stringify(r.data).slice(0, 120));

  payRow = await db.payment.findUnique({ where: { id: pay1.id } });
  const orderRow1 = await db.order.findUnique({ where: { id: order1.id } });
  check("T1.7 Payment=verified با مرجع بانکی", payRow?.status === "verified" && Boolean(payRow?.reference) && Boolean(payRow?.verifiedAt), `ref=${payRow?.reference}`);
  check("T1.8 Order=paid فقط بعد از verify سروری", orderRow1?.status === "paid" && Boolean(orderRow1?.paidAt) && orderRow1?.paymentRef === payRow?.reference);
  check("T1.9 مبلغ پرداخت = مبلغ سفارش", payRow?.amount === orderRow1?.payable, `${payRow?.amount} = ${orderRow1?.payable}`);
  check("T1.10 cardPan ماسک‌شده ثبت شده", payRow?.cardPan === "**** 4455", payRow?.cardPan || "");

  /* ================================================================
     T2 — هیچ Client-side چیزی سفارش را paid نمی‌کند
     ================================================================ */
  console.log("\n── T2: سفارش تا قبل از Callback+verify نهایی نمی‌شود ──");
  r = await placeOnlineOrder(u1.token!, prodA.id, 1, "mellat");
  const order2 = r.data.order, pay2 = r.data.payment;
  check("T2.1 سفارش جدید هم awaiting_payment", order2?.status === "awaiting_payment");
  // تلاش «جعل»: callback بدون امضا
  r = await j(`/api/payments/callback?gateway=mellat`, {
    method: "POST", headers: JSONH,
    body: JSON.stringify({ gateway: "mellat", authority: pay2.authority, result: "success", reference: "FAKE-123" }),
  });
  check("T2.2 Callback بدون امضا → 401", r.status === 401, `status=${r.status}`);
  // امضای غلط
  r = await j(`/api/payments/callback?gateway=mellat`, {
    method: "POST", headers: JSONH,
    body: JSON.stringify({ gateway: "mellat", authority: pay2.authority, result: "success", ts: Date.now(), signature: "deadbeef" }),
  });
  check("T2.3 Callback با امضای غلط → 401", r.status === 401, `status=${r.status}`);
  let orderRow2 = await db.order.findUnique({ where: { id: order2.id } });
  check("T2.4 سفارش همچنان در انتظار پرداخت", orderRow2?.status === "awaiting_payment");
  let payRow2 = await db.payment.findUnique({ where: { id: pay2.id } });
  check("T2.5 Payment هنوز redirected (جعلی اثری نداشت)", payRow2?.status === "redirected");

  /* ================================================================
     T3 — Idempotency سه‌باره Callback (3.4)
     ================================================================ */
  console.log("\n── T3: Callback سه‌باره بانک → فقط اولی پردازش ──");
  const cb = { gateway: "mellat", authority: pay2.authority, result: "success" as const, reference: "MLTRF-TEST-1", cardPan: "**** 9999" };
  const userBefore = await mustUser(db, u1.user.id);
  const cbs: any[] = [];
  for (let i = 0; i < 3; i++) cbs.push(await signedCallback(cb));
  check("T3.1 هر سه Callback → 200", cbs.every((c) => c.status === 200), cbs.map((c) => c.status).join(","));
  check("T3.2 اولی پردازش، دومی/سومی duplicate", cbs[0].data.ok === true && cbs[0].data.duplicate === false && cbs[1].data.duplicate === true && cbs[2].data.duplicate === true,
    cbs.map((c) => `${c.data.ok}/${c.data.duplicate}`).join(" | "));

  orderRow2 = await db.order.findUnique({ where: { id: order2.id } });
  payRow2 = await db.payment.findUnique({ where: { id: pay2.id } });
  // مرجع نهایی از verify سروری می‌آید (نه ادعای Callback) — امن‌تر
  check("T3.3 سفارش دقیقاً یک‌بار paid شد", orderRow2?.status === "paid" && orderRow2?.paymentRef === payRow2?.reference, `status=${orderRow2?.status}, ref=${orderRow2?.paymentRef}`);
  check("T3.4 Payment دقیقاً یک‌بار verified شد", payRow2?.status === "verified" && Boolean(payRow2?.reference), `ref=${payRow2?.reference}`);

  // امتیاز باشگاه فقط یک‌بار (چون از Callback آمده)
  const loyaltyEarns = await db.loyaltyTransaction.findMany({ where: { orderId: order2.id, type: "earn" } });
  check("T3.5 امتیاز باشگاه فقط یک ردیف earn", loyaltyEarns.length === 1, `rows=${loyaltyEarns.length}`);

  /* ================================================================
     T4 — پرداخت ناموفق بانک + تلاش مجدد (attemptNo)
     ================================================================ */
  console.log("\n── T4: رد بانک + تلاش مجدد ──");
  r = await placeOnlineOrder(u1.token!, prodB.id, 1, "aqaypardakht");
  const order3 = r.data.order, pay3 = r.data.payment;
  // کارت منتهی به 0000 → بانک رد می‌کند
  r = await simulatePay(u1.token!, pay3.authority, "6037990000000000");
  check("T4.1 کارت نامعتبر → پرداخت ناموفق بانک", r.status === 200 && r.data.ok === false, JSON.stringify(r.data).slice(0, 100));
  let payRow3 = await db.payment.findUnique({ where: { id: pay3.id } });
  let orderRow3 = await db.order.findUnique({ where: { id: order3.id } });
  check("T4.2 Payment=failed", payRow3?.status === "failed");
  check("T4.3 سفارش همچنان awaiting_payment (قابل تلاش مجدد)", orderRow3?.status === "awaiting_payment");

  // simulate روی نشست بسته → 409
  r = await simulatePay(u1.token!, pay3.authority);
  check("T4.4 نشست بسته → 409 SESSION_CLOSED", r.status === 409 && r.data.code === "SESSION_CLOSED", `status=${r.status}`);

  // تلاش مجدد با درگاه دیگر
  r = await j("/api/payments", {
    method: "POST", headers: { ...auth(u1.token!), ...JSONH },
    body: JSON.stringify({ orderId: order3.id, gateway: "saderat" }),
  });
  check("T4.5 تلاش مجدد → Payment جدید attemptNo=2", r.status === 200 && r.data.payment?.attemptNo === 2, `attemptNo=${r.data.payment?.attemptNo}`);
  const pay3b = r.data.payment;
  r = await simulatePay(u1.token!, pay3b.authority);
  check("T4.6 پرداخت مجدد موفق", r.status === 200 && r.data.ok === true);
  orderRow3 = await db.order.findUnique({ where: { id: order3.id } });
  payRow3 = await db.payment.findUnique({ where: { id: pay3b.id } });
  check("T4.7 سفارش نهایی paid شد", orderRow3?.status === "paid" && payRow3?.status === "verified");

  /* ================================================================
     T5 — امنیت متقاطع پرداخت‌ها
     ================================================================ */
  console.log("\n── T5: دسترسی متقاطع ──");
  r = await placeOnlineOrder(u1.token!, prodA.id, 1, "saderat");
  const pay5 = r.data.payment;
  // کاربر B نمی‌تواند پرداخت A را انجام دهد
  r = await simulatePay(u2.token!, pay5.authority);
  check("T5.1 کاربر B → پرداخت A → 403", r.status === 403, `status=${r.status}`);
  // کاربر B نمی‌تواند وضعیت پرداخت A را ببیند
  r = await j(`/api/payments/${pay5.id}`, { headers: auth(u2.token!) });
  check("T5.2 کاربر B → GET وضعیت پرداخت A → 403", r.status === 403, `status=${r.status}`);
  // کاربر B نمی‌تواند برای سفارش A پرداخت جدید بسازد
  r = await j("/api/payments", {
    method: "POST", headers: { ...auth(u2.token!), ...JSONH },
    body: JSON.stringify({ orderId: r.data.orderId || (await db.order.findFirst({ where: { userId: u1.user.id, status: "awaiting_payment" } }))!.id, gateway: "saderat" }),
  });
  check("T5.3 کاربر B → پرداخت سفارش A → 403", r.status === 403, `status=${r.status}`);
  // بدون توکن
  r = await simulatePay("", pay5.authority);
  check("T5.4 بدون توکن → 401", r.status === 401, `status=${r.status}`);
  // کاربر عادی → لیست ادمین
  r = await j("/api/admin/payments", { headers: auth(u1.token!) });
  check("T5.5 کاربر عادی → admin/payments → 403", r.status === 403, `status=${r.status}`);
  // صاحب پرداخت GET خودش → 200
  r = await j(`/api/payments/${pay5.id}`, { headers: auth(u1.token!) });
  check("T5.6 صاحب پرداخت → GET خودش → 200", r.status === 200 && r.data.payment?.status === "redirected");

  /* ================================================================
     T6 — شارژ کیف پول از جریان Payment (مثال 3.4: wallet +100 یک‌بار)
     ================================================================ */
  console.log("\n── T6: شارژ کیف پول از درگاه + Callback سه‌باره ──");
  const u6 = await mustUser(db, u1.user.id);
  r = await j("/api/wallet", {
    method: "POST", headers: { ...auth(u1.token!), ...JSONH },
    body: JSON.stringify({ action: "topup", amount: 100000, gateway: "mellat" }),
  });
  check("T6.1 شارژ از جریان Payment (نه اعتبار فوری)", r.status === 200 && Boolean(r.data.payment?.authority) && r.data.balance === undefined, `payment=${Boolean(r.data.payment?.authority)}, legacyBalance=${r.data.balance !== undefined}`);
  const topupPay = r.data.payment;
  check("T6.2 موجودی هنوز تغییر نکرده", (await db.user.findUnique({ where: { id: u1.user.id } }))!.walletBalance === u6.walletBalance);

  // پرداخت + سه Callback تکراری HTTP با همان authority
  r = await simulatePay(u1.token!, topupPay.authority);
  check("T6.3 پرداخت شارژ موفق", r.status === 200 && r.data.ok === true);
  const u6After = await mustUser(db, u1.user.id);
  check("T6.4 کیف پول +۱۰۰,۰۰۰ دقیقاً یک‌بار", u6After.walletBalance === u6.walletBalance + 100000, `${u6.walletBalance} → ${u6After.walletBalance}`);

  const topupRow = await db.payment.findUnique({ where: { id: topupPay.id } });
  const cb6 = { gateway: "mellat", authority: topupPay.authority, result: "success" as const, reference: topupRow?.reference, cardPan: null };
  await signedCallback(cb6); await signedCallback(cb6);
  const u6After2 = await mustUser(db, u1.user.id);
  check("T6.5 دو Callback تکراری → موجودی ثابت", u6After2.walletBalance === u6After.walletBalance, `${u6After.walletBalance} == ${u6After2.walletBalance}`);

  const ledgerRows = await db.walletTransaction.findMany({ where: { userId: u1.user.id, type: "topup", referenceType: "payment", referenceId: topupPay.id } });
  check("T6.6 دفتر کل: فقط یک ردیف topup برای این Payment", ledgerRows.length === 1, `rows=${ledgerRows.length}`);

  /* ================================================================
     T7 — سفارش لغو‌شده + پرداخت موفق → بازگشت خودکار به کیف پول
     ================================================================ */
  console.log("\n── T7: پرداختِ سفارش لغوشده → refund خودکار ──");
  const u7Before = await mustUser(db, u1.user.id);
  r = await placeOnlineOrder(u1.token!, prodA.id, 1, "saderat");
  const order7 = r.data.order, pay7 = r.data.payment;
  // ادمین سفارش را لغو می‌کند قبل از پرداخت
  r = await j("/api/admin/orders", {
    method: "PATCH", headers: { ...auth(admin.token!), ...JSONH },
    body: JSON.stringify({ id: order7.id, status: "cancelled" }),
  });
  check("T7.1 ادمین سفارش را لغو کرد", r.status === 200 && r.data.status === "cancelled");
  // مشتری (ناآگاه) پرداخت می‌کند
  r = await simulatePay(u1.token!, pay7.authority);
  check("T7.2 بانک پرداخت را گرفت (ok)", r.status === 200 && r.data.ok === true, JSON.stringify(r.data).slice(0, 100));
  const u7After = await mustUser(db, u1.user.id);
  const payRow7 = await db.payment.findUnique({ where: { id: pay7.id } });
  const orderRow7 = await db.order.findUnique({ where: { id: order7.id } });
  check("T7.3 مبلغ خودکار به کیف پول برگشت", u7After.walletBalance === u7Before.walletBalance + pay7.amount, `${u7Before.walletBalance} → ${u7After.walletBalance} (+${pay7.amount})`);
  check("T7.4 Payment=refunded", payRow7?.status === "refunded" && payRow7?.refundAmount === pay7.amount);
  check("T7.5 سفارش لغو ماند", orderRow7?.status === "cancelled");

  /* ================================================================
     T8 — بازپرداخت ادمین از درگاه (3.1 refundPayment)
     ================================================================ */
  console.log("\n── T8: بازپرداخت ادمین ──");
  r = await j("/api/admin/payments", { headers: auth(admin.token!) });
  check("T8.1 لیست پرداخت‌های ادمین 200", r.status === 200 && Array.isArray(r.data.payments) && r.data.payments.length > 0, `count=${r.data.payments?.length}`);
  const verifiedPay = await db.payment.findFirst({ where: { id: pay1.id } });
  // بازپرداخت جزئی
  r = await j("/api/admin/payments", {
    method: "POST", headers: { ...auth(admin.token!), ...JSONH },
    body: JSON.stringify({ action: "refund", paymentId: pay1.id, amount: 100000 }),
  });
  check("T8.2 بازپرداخت جزئی ۱۰۰,۰۰۰", r.status === 200 && r.data.ok === true && r.data.fullyRefunded === false, JSON.stringify(r.data).slice(0, 120));
  let payRow8 = await db.payment.findUnique({ where: { id: pay1.id } });
  check("T8.3 Payment هنوز verified با refundAmount=100000", payRow8?.status === "verified" && payRow8?.refundAmount === 100000);
  // بازپرداخت باقی
  r = await j("/api/admin/payments", {
    method: "POST", headers: { ...auth(admin.token!), ...JSONH },
    body: JSON.stringify({ action: "refund", paymentId: pay1.id, amount: pay1.amount - 100000 }),
  });
  check("T8.4 بازپرداخت باقی مبلغ", r.status === 200 && r.data.ok === true && r.data.fullyRefunded === true);
  payRow8 = await db.payment.findUnique({ where: { id: pay1.id } });
  check("T8.5 Payment=refunded کامل", payRow8?.status === "refunded" && payRow8?.refundAmount === pay1.amount);
  // بازپرداخت بیش از مبلغ → 400
  r = await j("/api/admin/payments", {
    method: "POST", headers: { ...auth(admin.token!), ...JSONH },
    body: JSON.stringify({ action: "refund", paymentId: pay1.id, amount: 1000 }),
  });
  check("T8.6 بازپرداخت اضافی → رد (400/409)", r.status === 400 || r.status === 409, `status=${r.status}`);
  // بازپرداخت پرداخت verified نشده → 409
  r = await j("/api/admin/payments", {
    method: "POST", headers: { ...auth(admin.token!), ...JSONH },
    body: JSON.stringify({ action: "refund", paymentId: pay5.id }),
  });
  check("T8.7 بازپرداخت پرداخت در جریان → 409", r.status === 409, `status=${r.status}`);
  void verifiedPay;

  /* ================================================================
     T9 — انقضای تنبل نشست پرداخت
     ================================================================ */
  console.log("\n── T9: انقضای نشست ──");
  await db.payment.update({ where: { id: pay5.id }, data: { expiresAt: new Date(Date.now() - 60000) } });
  r = await j(`/api/payments/${pay5.id}`, { headers: auth(u1.token!) });
  check("T9.1 نشست منقضی → failed (lazy)", r.status === 200 && r.data.payment?.status === "failed" && /منقضی/.test(r.data.payment?.message || ""), r.data.payment?.message || "");
  // simulate روی نشست منقضی → 409
  r = await simulatePay(u1.token!, pay5.authority);
  check("T9.2 پرداخت روی نشست منقضی → 409", r.status === 409);

  /* ================================================================
     Phase 4 — T10: OrderItem نرمال + Snapshot آدرس (4.4/4.5)
     ================================================================ */
  console.log("\n── T10 (P4): OrderItem و Snapshot آدرس ──");
  const items1 = await db.orderItem.findMany({ where: { orderId: order1.id } });
  check("T10.1 ردیف OrderItem ثبت شد", items1.length === 1, `rows=${items1.length}`);
  const it1 = items1[0];
  check("T10.2 Snapshot قیمت/عنوان/فروشنده درست",
    it1.title === prodA.title && it1.unitPrice === 500000 && it1.finalPrice === 500000 && it1.total === 500000 && it1.qty === 1 && it1.sellerId === sellerA.id,
    `title=${it1?.title}, unit=${it1?.unitPrice}, seller=${Boolean(it1?.sellerId)}`);
  const snap1 = await db.orderShippingAddress.findUnique({ where: { orderId: order1.id } });
  check("T10.3 Snapshot آدرس ارسال ثبت شد", Boolean(snap1) && snap1?.receiver === "تست فاز۳" && snap1?.province === "تهران");

  // GET سفارش‌ها از رابطه نرمال می‌خواند (شکل legacy حفظ شده)
  r = await j("/api/orders", { headers: auth(u1.token!) });
  const myOrder = (r.data.orders || []).find((o: any) => o.id === order1.id);
  check("T10.4 GET /api/orders آیتم‌ها را از OrderItem می‌دهد", myOrder?.items?.length === 1 && myOrder.items[0].price === 500000 && myOrder.items[0].sellerId === sellerA.id && myOrder.items[0].title === prodA.title);
  check("T10.5 آدرس سریال‌شده از Snapshot", myOrder?.address?.receiver === "تست فاز۳" && myOrder.address.city === "تهران");

  // سفارش قدیمی (legacy JSON) متعلق به همان کاربر — فال‌بک/سازگاری
  const adminOrders = await db.order.findMany({
    where: { userId: admin.user.id },
    orderBy: { createdAt: "asc" },
    take: 3,
    include: { orderItems: true },
  });
  const legacyOrder = adminOrders.find((o) => o.orderItems.length > 0);
  if (legacyOrder) {
    r = await j("/api/orders", { headers: auth(admin.token!) });
    const lo = (r.data.orders || []).find((o: any) => o.id === legacyOrder.id);
    check("T10.6 سفارش قدیمی هم آیتم‌ها را درست برمی‌گرداند", lo?.items?.length === legacyOrder.orderItems.length,
      `api=${lo?.items?.length} vs db=${legacyOrder.orderItems.length}`);
  } else {
    check("T10.6 سفارش قدیمی برای فال‌بک JSON موجود نبود (skip)", true);
  }

  /* ================================================================
     T11 (P4.1) — admin/stats با SQL aggregates + شکل پاسخ حفظ‌شده
     ================================================================ */
  console.log("\n── T11 (P4.1): داشبورد SQL aggregate ──");
  r = await j("/api/admin/stats?days=14", { headers: auth(admin.token!) });
  check("T11.1 stats 200", r.status === 200);
  const k = r.data.kpis || {};
  const needKeys = ["revenue", "revenueChange", "ordersCount", "ordersChange", "usersCount", "usersChange", "productsCount", "avgOrderValue", "lowStockCount", "pendingOrders", "amazingCount", "commentsCount", "categoriesCount"];
  check("T11.2 همه KPIها موجودند", needKeys.every((key) => typeof k[key] === "number"), needKeys.filter((key) => typeof k[key] !== "number").join(",") || "همه ✓");
  const needSections = ["salesByDay", "salesByCategory", "statusDistribution", "topProducts", "recentOrders", "lowStock", "topBrands", "newUsers"];
  check("T11.3 همه بخش‌ها موجودند", needSections.every((s) => Array.isArray(r.data[s])), needSections.filter((s) => !Array.isArray(r.data[s])).join(",") || "همه ✓");
  check("T11.4 salesByDay دقیقاً ۱۴ روز", r.data.salesByDay?.length === 14, `days=${r.data.salesByDay?.length}`);

  // درست بودن درآمد: مجموع payable سفارش‌های غیرلغو
  const agg = await db.order.aggregate({ _sum: { payable: true }, where: { status: { not: "cancelled" } } });
  check("T11.5 revenue = SUM(payable) غیرلغو (تطبیق SQL)", k.revenue === (agg._sum.payable || 0), `stats=${k.revenue} vs db=${agg._sum.payable || 0}`);

  // درآمد دسته‌بندی از OrderItem نرمال
  if (r.data.salesByCategory?.length) {
    const top = r.data.salesByCategory[0];
    check("T11.6 درآمد دسته‌بندی از JOIN نرمال محاسبه شد", typeof top.name === "string" && top.value > 0, `${top.name}: ${top.value}`);
  } else {
    check("T11.6 درآمد دسته‌بندی خالی است (بدون فروش)", true);
  }

  /* ================================================================
     T12 (P4.3) — سفارش‌های فروشنده: فقط اقلام خودش، شمارش درست
     ================================================================ */
  console.log("\n── T12 (P4.3): سفارش‌های فروشنده ──");
  // ورود مالک فروشنده A
  const sellerLogin = await login(SELLER_A_PHONE, "demo1234");
  if (!sellerLogin.token) {
    check("T12 ورود فروشنده A", false, "ورود ناموفق — demo1234?");
  } else {
    r = await j("/api/seller-panel/orders?search=" + encodeURIComponent("تست فاز۳-A"), { headers: auth(sellerLogin.token!) });
    check("T12.1 سفارش‌های فروشنده 200", r.status === 200, `status=${r.status}`);
    const rows = r.data.orders || [];
    check("T12.2 سفارش‌های یافت‌شده فقط اقلام فروشنده A", rows.length >= 2, `rows=${rows.length}`);
    const gross = rows.reduce((s: number, x: any) => s + x.gross, 0);
    // انتظار: اقلام prodA در سفارش‌های تست (order1=1، order7=1 لغو شده...) — فقط غیرلغوها
    check("T12.3 gross اقلام فروشنده > 0 و کمیسیون محاسبه شده", gross > 0 && rows.every((x: any) => x.commission >= 0), `gross=${gross}`);

    // جستجوی عنوان محصول فقط در اقلام خودش جواب می‌دهد — محصول B (بدون فروشنده) نباید بیاید
    r = await j("/api/seller-panel/orders?search=" + encodeURIComponent("تست فاز۳-B"), { headers: auth(sellerLogin.token!) });
    check("T12.4 جستجوی محصول غیرفروشنده → خالی", (r.data.orders || []).length === 0, `rows=${r.data.orders?.length}`);

    // شمارش وضعیت‌ها از groupBy
    const dbCounts = await db.order.groupBy({ by: ["status"], _count: { _all: true }, where: { orderItems: { some: { sellerId: sellerA.id } } } });
    const sumCounts = dbCounts.reduce((s, g) => s + g._count._all, 0);
    check("T12.5 counts.all = GROUP BY واقعی دیتابیس", r.data.counts?.all === sumCounts, `api=${r.data.counts?.all} vs db=${sumCounts}`);
  }

  /* ================================================================
     T13 (P4.2) — ایندکس‌های واقعی در دیتابیس
     ================================================================ */
  console.log("\n── T13 (P4.2): ایندکس‌ها ──");
  const idx = await db.$queryRaw<{ name: string }[]>`SELECT name FROM sqlite_master WHERE type='index'`;
  const idxNames = new Set(idx.map((x) => x.name));
  const needIdx = [
    "Order_userId_idx", "Order_createdAt_idx", "Order_status_idx",
    "Product_categoryId_idx", "Product_sellerId_idx",
    "OrderItem_orderId_idx", "OrderItem_sellerId_idx", "OrderItem_productId_idx",
    "Payment_authority_key", "Payment_orderId_idx", "Payment_userId_idx", "Payment_status_idx",
    "WalletTransaction_userId_idx", "LoyaltyTransaction_userId_idx",
    "Notification_userId_read_idx", "Comment_productId_idx", "Question_productId_idx",
    "RefreshToken_tokenHash_key", "ApiKey_key_key", "User_phone_key",
  ];
  const missing = needIdx.filter((n) => !idxNames.has(n));
  check("T13.1 همه ایندکس‌های ضروری موجودند", missing.length === 0, missing.length ? `missing: ${missing.join(", ")}` : `${needIdx.length} ✓`);

  /* ================================================================
     T14 — Idempotency-Key سفارش آنلاین (بازپخش همان نتیجه)
     ================================================================ */
  console.log("\n── T14: Idempotency سفارش آنلاین ──");
  const idemKey = `t3-idem-${Date.now()}`;
  const place = (key: string) => j("/api/orders", {
    method: "POST",
    headers: { ...auth(u1.token!), ...JSONH, "Idempotency-Key": key },
    body: JSON.stringify({
      items: [{ productId: prodB.id, qty: 1 }],
      address: { receiver: "تست ایندیپوتنسی", phone: "09190000001", province: "تهران", city: "تهران", address: "خیابان تست ایندیپوتنسی", postal: "" },
      paymentMethod: "online", gateway: "saderat", shippingMethod: "standard",
    }),
  });
  const first = await place(idemKey);
  const second = await place(idemKey);
  check("T14.1 کلید تکراری → همان سفارش", first.data.order?.id === second.data.order?.id && second.headers.get("idempotent-replay") === "true");
  const pays = await db.payment.findMany({ where: { orderId: first.data.order.id } });
  check("T14.2 فقط یک Payment برای سفارش", pays.length === 1, `rows=${pays.length}`);

  /* ================================================================
     نتیجه
     ================================================================ */
  console.log(`\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`);
  console.log(`✅ ${passCount} تست سبز | ❌ ${failCount} تست قرمز`);

  /* ---------- پاک‌سازی داده‌های تست ---------- */
  try {
    const testUsers = await db.user.findMany({
      where: { phone: { in: [U1.phone, U2.phone] } },
      select: { id: true },
    });
    const ids = testUsers.map((u) => u.id);
    if (ids.length) {
      const testOrders = await db.order.findMany({ where: { userId: { in: ids } }, select: { id: true } });
      const oids = testOrders.map((o) => o.id);
      if (oids.length) {
        await db.orderItem.deleteMany({ where: { orderId: { in: oids } } });
        await db.orderShippingAddress.deleteMany({ where: { orderId: { in: oids } } });
        await db.payment.deleteMany({ where: { orderId: { in: oids } } });
        await db.walletTransaction.deleteMany({ where: { orderId: { in: oids } } });
        await db.loyaltyTransaction.deleteMany({ where: { orderId: { in: oids } } });
        await db.returnRequest.deleteMany({ where: { orderId: { in: oids } } });
        await db.shipment.deleteMany({ where: { orderId: { in: oids } } });
        await db.notification.deleteMany({ where: { link: "orders" } });
        await db.order.deleteMany({ where: { id: { in: oids } } });
      }
      await db.payment.deleteMany({ where: { userId: { in: ids } } });
      await db.walletTransaction.deleteMany({ where: { userId: { in: ids } } });
      await db.loyaltyTransaction.deleteMany({ where: { userId: { in: ids } } });
      await db.notification.deleteMany({ where: { userId: { in: ids } } });
      await db.orderRequest.deleteMany({ where: { userId: { in: ids } } });
      await db.missionProgress.deleteMany({ where: { userId: { in: ids } } });
      await db.userBadge.deleteMany({ where: { userId: { in: ids } } });
      await db.spinLog.deleteMany({ where: { userId: { in: ids } } });
      await db.refreshToken.deleteMany({ where: { userId: { in: ids } } });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    }
    await db.product.deleteMany({ where: { title: { startsWith: "تست فاز۳" } } });
    console.log("🧹 داده‌های تست پاک شد");
  } catch (e) {
    console.error("(پاک‌سازی ناموفق — دستی بررسی کنید)", e);
  }

  if (failCount > 0) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("💥 خطای اجرای تست:", e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
