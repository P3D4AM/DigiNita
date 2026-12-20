/**
 * Phase 8.2 — تست یکپارچگی: چرخه کامل عمر سفارش
 * -----------------------------------------------------------------
 *   Register → Login → Add product → Cart → Coupon → Checkout
 *   → Payment → Order → Shipment → Delivery → Return → Refund
 *
 * همه‌چیز از طریق HTTP API واقعی (مثل کاربر) + راستی‌آزمایی DB.
 * اجرا: bun scripts/test-phase8-integration.ts
 */
import { PrismaClient } from "@prisma/client";
import { ensureTestAdmin } from "./lib/test-admin";

const B = process.env.TEST_BASE_URL || "http://localhost:3000";
const db = new PrismaClient();

let passCount = 0, failCount = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`);
  if (ok) passCount++; else failCount++;
}

async function j(url: string, init?: RequestInit) {
  const res = await fetch(B + url, init);
  const text = await res.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data, headers: res.headers };
}

const JSONH = { "Content-Type": "application/json" };
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, ...JSONH });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function login(phone: string, password: string) {
  const r = await j("/api/auth", {
    method: "POST",
    headers: JSONH,
    body: JSON.stringify({ mode: "login", phone, password }),
  });
  return r.data?.accessToken as string | undefined;
}

/* داده‌های این اجرا — برای پاکسازی پایان کار */
const ctx: {
  userPhone?: string; userId?: string; productIds: string[]; couponCode?: string;
  orderId?: string; paymentId?: string; shipmentId?: string; returnId?: string;
} = { productIds: [] };

async function cleanup() {
  const ids = ctx;
  try {
    if (ids.returnId) await db.returnRequest.deleteMany({ where: { id: ids.returnId } });
    if (ids.shipmentId) await db.shipment.deleteMany({ where: { id: ids.shipmentId } });
    if (ids.orderId) {
      await db.payment.deleteMany({ where: { orderId: ids.orderId } });
      await db.orderItem.deleteMany({ where: { orderId: ids.orderId } });
      await db.orderShippingAddress.deleteMany({ where: { orderId: ids.orderId } });
      await db.loyaltyTransaction.deleteMany({ where: { orderId: ids.orderId } });
      await db.orderRequest.deleteMany({ where: { orderId: ids.orderId } });
      await db.order.deleteMany({ where: { id: ids.orderId } });
    }
    if (ids.couponCode) await db.coupon.deleteMany({ where: { code: ids.couponCode } });
    for (const pid of ids.productIds) {
      await db.orderItem.deleteMany({ where: { productId: pid } });
      await db.comment.deleteMany({ where: { productId: pid } });
      await db.question.deleteMany({ where: { productId: pid } });
      await db.product.deleteMany({ where: { id: pid } });
    }
    if (ids.userId) {
      await db.walletTransaction.deleteMany({ where: { userId: ids.userId } });
      await db.loyaltyTransaction.deleteMany({ where: { userId: ids.userId } });
      await db.notification.deleteMany({ where: { userId: ids.userId } });
      await db.refreshToken.deleteMany({ where: { userId: ids.userId } });
      await db.orderRequest.deleteMany({ where: { userId: ids.userId } });
      await db.address.deleteMany({ where: { userId: ids.userId } });
      await db.missionProgress.deleteMany({ where: { userId: ids.userId } });
      await db.userBadge.deleteMany({ where: { userId: ids.userId } });
      await db.spinLog.deleteMany({ where: { userId: ids.userId } });
      await db.referral.deleteMany({ where: { OR: [{ referrerId: ids.userId }, { referredId: ids.userId }] } });
      await db.chatMessage.deleteMany({ where: { senderId: ids.userId } });
      await db.chatConversation.deleteMany({ where: { buyerId: ids.userId } });
      await db.payment.deleteMany({ where: { userId: ids.userId } });
      await db.shipment.deleteMany({ where: { userId: ids.userId } });
      await db.returnRequest.deleteMany({ where: { userId: ids.userId } });
      await db.user.deleteMany({ where: { id: ids.userId } });
    }
  } catch (e) {
    console.log("  (پاکسازی ناقص — بی‌خطر):", (e as any)?.message?.slice(0, 120));
  }
}

async function main() {
  console.log("══════════ Phase 8.2 — Integration: چرخه کامل ══════════\n");

  /* ---------- ۰) آماده‌سازی: ادمین + دسته‌بندی ---------- */
  let adminToken: string | undefined;
  const adminCreds = await ensureTestAdmin();
  for (let i = 0; i < 6 && !adminToken; i++) {
    adminToken = await login(adminCreds.phone, adminCreds.password);
    if (!adminToken) await sleep(8000);
  }
  if (!adminToken) { console.error("❌ لاگین ادمین ناموفق"); process.exit(1); }
  const category = await db.category.findFirst();
  if (!category) { console.error("❌ دسته‌بندی وجود ندارد"); process.exit(1); }

  /* ========== ۱) Register — ثبت‌نام کاربر جدید ========== */
  ctx.userPhone = "09128" + String(Math.floor(1000000 + Math.random() * 8999999));
  const reg = await j("/api/auth", {
    method: "POST",
    headers: JSONH,
    body: JSON.stringify({
      mode: "register",
      phone: ctx.userPhone,
      password: "Pass1234!",
      name: "کاربر تست فاز ۸",
      email: `p8-${Date.now()}@test.local`,
    }),
  });
  check("1. Register: 201/200 + توکن", reg.status < 300 && !!reg.data?.accessToken, `status=${reg.status}`);
  const userToken = reg.data?.accessToken as string;
  const userId = reg.data?.user?.id as string;
  ctx.userId = userId;
  check("1. Register: هدیه ۱۰۰ امتیاز خوش‌آمدگویی", reg.data?.user?.loyaltyPoints === 100);

  /* ========== ۲) Login — ورود مجدد (توکن تازه) ========== */
  const relogin = await j("/api/auth", {
    method: "POST",
    headers: JSONH,
    body: JSON.stringify({ mode: "login", phone: ctx.userPhone, password: "Pass1234!" }),
  });
  check("2. Login: توکن جدید صادر شد", relogin.status === 200 && !!relogin.data?.accessToken);
  const token = relogin.data?.accessToken as string;

  /* ========== ۳) Add product — ادمین محصول می‌سازد ========== */
  const createProd = await j("/api/admin/products", {
    method: "POST",
    headers: auth(adminToken),
    body: JSON.stringify({
      title: "لپ‌تاپ تست فاز ۸ — یکپارچگی",
      brand: "TestBrand",
      price: 25_000_000,
      discount: 10, // → 22,500,000
      stock: 5,
      categoryId: category.id,
      images: ["/placeholder.svg"],
      description: "محصول تستی چرخه کامل فاز ۸",
    }),
  });
  check("3. Add product: ساخته شد", createProd.status === 200 && !!createProd.data?.product?.id, `status=${createProd.status}`);
  const productId = createProd.data?.product?.id as string;
  ctx.productIds.push(productId);

  /* ========== ۴) Cart — سبد سمت کلاینت (فقط productId/qty) ========== */
  const cart = [{ productId, qty: 2 }];
  const product = await db.product.findUnique({ where: { id: productId } });
  const unitFinal = Math.round((product!.price * (100 - product!.discount)) / 100 / 1000) * 1000;
  check("4. Cart: قیمت واحد نهایی محاسبه سروری", unitFinal === 22_500_000, `${unitFinal.toLocaleString("fa-IR")} تومان`);

  /* ========== ۵) Coupon — کد تخفیف اختصاصی این اجرا ========== */
  ctx.couponCode = "PH8-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  await db.coupon.create({
    data: {
      code: ctx.couponCode,
      title: "کوپن تست فاز ۸",
      type: "percent",
      value: 5, // ۵٪ از 45,000,000 = 2,250,000
      minAmount: 1_000_000,
      maxDiscount: 2_000_000, // سقف پایین‌تر → 2,000,000
      usageLimit: 10,
      active: true,
    },
  });
  const preview = await j("/api/coupons", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({ code: ctx.couponCode, amount: unitFinal * 2 }),
  });
  check("5. Coupon: پیش‌نمایش تخفیف با سقف", preview.data?.coupon?.discount === 2_000_000,
    `discount=${preview.data?.coupon?.discount?.toLocaleString?.("fa-IR") || preview.data?.error}`);

  /* ========== ۶) Checkout — ثبت سفارش (پرداخت آنلاین) ========== */
  const idemKey = crypto.randomUUID();
  const checkout = await j("/api/orders", {
    method: "POST",
    headers: { ...auth(token), "Idempotency-Key": idemKey },
    body: JSON.stringify({
      items: cart,
      address: {
        receiver: "کاربر تست", phone: ctx.userPhone, province: "تهران", city: "تهران",
        address: "خیابان تست، پلاک ۸", postal: "1234567890",
      },
      couponCode: ctx.couponCode,
      paymentMethod: "online",
      gateway: "saderat",
      shippingMethod: "standard", // 45M > 5M → رایگان
    }),
  });
  check("6. Checkout: سفارش awaiting_payment + نشست پرداخت", checkout.status === 201 || checkout.status === 200,
    `status=${checkout.status} ${checkout.data?.order?.status || checkout.data?.error}`);
  const order = checkout.data?.order;
  ctx.orderId = order?.id;
  check("6. Checkout: وضعیت awaiting_payment (نه paid!)", order?.status === "awaiting_payment");
  check("6. Checkout: مبلغ درست (تخفیف+کوپن)", order?.payable === 22_500_000 * 2 - 2_000_000,
    `payable=${order?.payable?.toLocaleString?.("fa-IR")}`);
  check("6. Checkout: کوپن ثبت شد", order?.couponCode === ctx.couponCode);

  /* بازپخش Idempotency-Key → همان سفارش بدون دوباره‌ثبتی */
  const replay = await j("/api/orders", {
    method: "POST",
    headers: { ...auth(token), "Idempotency-Key": idemKey },
    body: JSON.stringify({
      items: cart,
      address: { receiver: "کاربر تست", phone: ctx.userPhone, province: "تهران", city: "تهران", address: "تست", postal: "" },
      paymentMethod: "online", gateway: "saderat", shippingMethod: "standard",
    }),
  });
  check("6b. Idempotency: بازپخش همان کلید → همان سفارش",
    replay.headers?.get("idempotent-replay") === "true" && replay.data?.order?.id === ctx.orderId);

  /* موجودی کاهش یافته (رزرو پرداخت) */
  const stockAfterOrder = await db.product.findUnique({ where: { id: productId }, select: { stock: true } });
  check("6c. موجودی اتمیک کاهش یافت (5→3)", stockAfterOrder?.stock === 3, `stock=${stockAfterOrder?.stock}`);

  /* ========== ۷) Payment — پرداخت از درگاه ========== */
  let payment = await db.payment.findFirst({ where: { orderId: ctx.orderId! }, orderBy: { attemptNo: "desc" } });
  check("7. Payment: نشست pending ساخته شد", !!payment && payment.status === "redirected", `status=${payment?.status}`);
  ctx.paymentId = payment?.id;

  const sim = await j("/api/payments/simulate", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      authority: payment!.authority,
      card: { num: "6037991122334455", month: "12", year: "28", cvv: "123" },
      otp: "12345",
    }),
  });
  check("7. Payment: بانک پرداخت را تأیید کرد", sim.data?.ok === true, sim.data?.message || `status=${sim.status}`);

  payment = await db.payment.findUnique({ where: { id: ctx.paymentId! } });
  const orderAfterPay = await db.order.findUnique({ where: { id: ctx.orderId! } });
  check("7. Payment: وضعیت Payment=verified", payment?.status === "verified");
  check("7. Payment: مرجع بانکی ثبت شد", !!payment?.reference && !!payment?.cardPan?.includes("4455"));
  check("7. Payment: سفارش فقط با verify سروری paid شد", orderAfterPay?.status === "paid" && !!orderAfterPay?.paidAt);

  /* امتیاز باشگاه دقیقاً یک‌بار */
  const loyaltyRows = await db.loyaltyTransaction.findMany({ where: { orderId: ctx.orderId! } });
  check("7. Payment: امتیاز باشگاه دقیقاً یک‌بار", loyaltyRows.length === 1, `${loyaltyRows.length} ردیف`);

  /* poll وضعیت پرداخت */
  const poll = await j(`/api/payments/${ctx.paymentId}`, { headers: auth(token) });
  check("7. Payment: poll کلاینت وضعیت verified می‌بیند", poll.data?.payment?.status === "verified");

  /* ========== ۸) Order — جزئیات سفارش کاربر ========== */
  const myOrders = await j("/api/orders", { headers: auth(token) });
  const mine = myOrders.data?.orders?.find((o: any) => o.id === ctx.orderId);
  check("8. Order: سفارش در لیست «سفارش‌های من»", !!mine && mine.status === "paid");
  const items = await db.orderItem.findMany({ where: { orderId: ctx.orderId! } });
  check("8. Order: اقلام نرمال OrderItem ثبت شده", items.length === 1 && items[0].qty === 2 && items[0].finalPrice === 22_500_000);

  /* ========== ۹) Shipment — ادمین مرسوله می‌سازد و می‌فرستد ========== */
  const ship = await j("/api/admin/shipments", {
    method: "POST",
    headers: auth(adminToken),
    body: JSON.stringify({ orderId: ctx.orderId, carrierId: "post_express", cost: 0, note: "تست فاز ۸" }),
  });
  check("9. Shipment: مرسوله ثبت شد", ship.data?.shipment?.id || ship.data?.ok === true || ship.status === 200, `status=${ship.status}`);
  const shipment = await db.shipment.findFirst({ where: { orderId: ctx.orderId! } });
  ctx.shipmentId = shipment?.id;
  check("9. Shipment: کد رهگیری دارد", !!shipment?.trackingCode);

  const shipTransit = await j("/api/admin/shipments", {
    method: "PATCH",
    headers: auth(adminToken),
    body: JSON.stringify({ id: ctx.shipmentId, status: "in_transit" }),
  });
  const orderShipped = await db.order.findUnique({ where: { id: ctx.orderId! }, select: { status: true } });
  check("9. Shipment: در مسیر → سفارش shipped", shipTransit.data?.ok === true && orderShipped?.status === "shipped");

  /* ========== ۱۰) Delivery — تحویل ========== */
  const shipDelivered = await j("/api/admin/shipments", {
    method: "PATCH",
    headers: auth(adminToken),
    body: JSON.stringify({ id: ctx.shipmentId, status: "delivered" }),
  });
  const orderDelivered = await db.order.findUnique({ where: { id: ctx.orderId! }, select: { status: true } });
  check("10. Delivery: تحویل شد → سفارش delivered", shipDelivered.data?.ok === true && orderDelivered?.status === "delivered");

  /* ========== ۱۱) Return — درخواست مرجوعی کاربر ========== */
  const ret = await j("/api/returns", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      orderId: ctx.orderId,
      items: [{ productId, qty: 1 }],
      reason: "defective",
      description: "لپ‌تاپ روشن نمی‌شود (تست فاز ۸)",
      refundMethod: "wallet",
    }),
  });
  check("11. Return: درخواست ثبت شد", (ret.status === 200 || ret.status === 201) && !!ret.data?.return?.id, `status=${ret.status} ${ret.data?.error || ""}`);
  const rr = await db.returnRequest.findFirst({ where: { orderId: ctx.orderId! } });
  ctx.returnId = rr?.id;
  check("11. Return: مبلغ بازپرداخت محاسبه سروری (۱ قلم)", rr?.refundAmount === 22_500_000,
    `${rr?.refundAmount?.toLocaleString?.("fa-IR")}`);

  /* مرجوعی تکراری رد می‌شود */
  const retDup = await j("/api/returns", {
    method: "POST",
    headers: auth(token),
    body: JSON.stringify({
      orderId: ctx.orderId, items: [{ productId, qty: 1 }], reason: "damaged", refundMethod: "wallet",
    }),
  });
  check("11b. Return: درخواست تکراری رد شد", retDup.status === 400);

  /* ========== ۱۲) Refund — تأیید ادمین + واریز به کیف پول ========== */
  const walletBefore = await db.user.findUnique({ where: { id: userId }, select: { walletBalance: true } });
  const refund = await j("/api/admin/returns", {
    method: "PATCH",
    headers: auth(adminToken),
    body: JSON.stringify({ id: ctx.returnId, status: "refunded" }),
  });
  check("12. Refund: ادمین تأیید کرد", refund.data?.ok === true || refund.status === 200, `status=${refund.status}`);

  const walletAfter = await db.user.findUnique({ where: { id: userId }, select: { walletBalance: true } });
  const refundTx = await db.walletTransaction.findFirst({
    where: { userId, type: "refund", referenceType: "return", referenceId: ctx.returnId },
  });
  check("12. Refund: کیف پول شارژ شد", (walletAfter?.walletBalance || 0) - (walletBefore?.walletBalance || 0) === 22_500_000,
    `+${((walletAfter?.walletBalance || 0) - (walletBefore?.walletBalance || 0)).toLocaleString("fa-IR")}`);
  check("12. Refund: ردیف دفتر کل ثبت شد", !!refundTx && refundTx.amount === 22_500_000);

  /* دفتر کل با مانده سازگار است */
  const led = await db.$queryRawUnsafe<{ c: number | bigint }[]>(
    `SELECT COUNT(*) AS c FROM "User" u WHERE u.id = '${userId}' AND u.walletBalance <> COALESCE((SELECT SUM(amount) FROM "WalletTransaction" w WHERE w.userId = u.id), 0)`
  );
  check("12. Refund: دفتر کل = مانده (نامغیورت مالی)", Number(led[0]?.c ?? 1) === 0);

  /* ==================================================================
     جمع‌بندی
     ================================================================== */
  console.log(`\n══════════ نتیجه فاز ۸.۲: ${passCount} سبز / ${failCount} قرمز ══════════`);
  await cleanup();
  await db.$disconnect();
  process.exit(failCount ? 1 : 0);
}

main().catch(async (e) => {
  console.error("💥 خطای اجرای تست:", e);
  await cleanup();
  await db.$disconnect();
  process.exit(1);
});
