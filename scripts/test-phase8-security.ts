/**
 * Phase 8.3 — تست امنیتی: دسترسی متقاطع با دو کاربر A/B
 * -----------------------------------------------------------------
 * سناریوهای عمداً خرابکارانه (همه باید 401/403/404 شوند):
 *   GET order B | GET wallet B | edit product B | delete product B
 *   seller B order (دید سفارش فروشنده دیگر) | admin API با توکن عادی
 *   API key فقط‌خواندنی روی endpoint نوشتن
 *
 * اجرا: bun scripts/test-phase8-security.ts
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/password";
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
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 150) }; }
  return { status: res.status, data };
}

const JSONH = { "Content-Type": "application/json" };
const auth = (token: string) => ({ Authorization: `Bearer ${token}`, ...JSONH });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function register(phone: string) {
  const r = await j("/api/auth", {
    method: "POST",
    headers: JSONH,
    body: JSON.stringify({ mode: "register", phone, password: "SecPass123!", name: "تست امنیت" }),
  });
  return { token: r.data?.accessToken as string | undefined, userId: r.data?.user?.id as string | undefined, status: r.status };
}

async function loginAdmin() {
  const creds = await ensureTestAdmin();
  for (let i = 0; i < 6; i++) {
    const r = await j("/api/auth", {
      method: "POST",
      headers: JSONH,
      body: JSON.stringify({ mode: "login", phone: creds.phone, password: creds.password }),
    });
    if (r.data?.accessToken) return r.data.accessToken as string;
    await sleep(8000);
  }
  throw new Error("لاگین ادمین ناموفق");
}

const SUFFIX = Math.random().toString(36).slice(2, 8);
const ids: Record<string, string> = {};

async function cleanup() {
  try {
    if (ids.apiKeyId) await db.apiKey.deleteMany({ where: { id: ids.apiKeyId } });
    if (ids.orderA) {
      await db.orderItem.deleteMany({ where: { orderId: ids.orderA } });
      await db.orderShippingAddress.deleteMany({ where: { orderId: ids.orderA } });
      await db.orderRequest.deleteMany({ where: { orderId: ids.orderA } });
      await db.order.deleteMany({ where: { id: ids.orderA } });
    }
    if (ids.productA) await db.product.deleteMany({ where: { id: ids.productA } });
    if (ids.productB) await db.product.deleteMany({ where: { id: ids.productB } });
    for (const uid of [ids.userA, ids.userB]) {
      if (!uid) continue;
      await db.walletTransaction.deleteMany({ where: { userId: uid } });
      await db.loyaltyTransaction.deleteMany({ where: { userId: uid } });
      await db.notification.deleteMany({ where: { userId: uid } });
      await db.refreshToken.deleteMany({ where: { userId: uid } });
      await db.orderRequest.deleteMany({ where: { userId: uid } });
      await db.userBadge.deleteMany({ where: { userId: uid } });
      await db.missionProgress.deleteMany({ where: { userId: uid } });
      await db.spinLog.deleteMany({ where: { userId: uid } });
      await db.chatMessage.deleteMany({ where: { senderId: uid } });
      await db.chatConversation.deleteMany({ where: { buyerId: uid } });
      await db.payment.deleteMany({ where: { userId: uid } });
      await db.user.deleteMany({ where: { id: uid } });
    }
    for (const sid of [ids.sellerA, ids.sellerB]) {
      if (!sid) continue;
      await db.product.deleteMany({ where: { sellerId: sid } });
      await db.sellerSettlement.deleteMany({ where: { sellerId: sid } });
      await db.seller.deleteMany({ where: { id: sid } });
    }
  } catch (e) {
    console.log("  (پاکسازی ناقص — بی‌خطر):", (e as any)?.message?.slice(0, 100));
  }
}

async function main() {
  console.log("══════════ Phase 8.3 — Security: دسترسی متقاطع A/B ══════════\n");
  const adminToken = await loginAdmin();
  const category = await db.category.findFirstOrThrow();

  /* ---------- آماده‌سازی: دو کاربر + دو فروشنده + دو کالا ---------- */
  const phoneA = "09137000" + SUFFIX.slice(0, 4).replace(/\D/g, "") + String(Math.floor(Math.random() * 90 + 10));
  const phoneB = "09138000" + String(Math.floor(100 + Math.random() * 890)) + String(Math.floor(10 + Math.random() * 89));
  const regA = await register("09137" + String(Math.floor(1000000 + Math.random() * 8999999)).slice(0, 7));
  const regB = await register("09138" + String(Math.floor(1000000 + Math.random() * 8999999)).slice(0, 7));
  if (!regA.token || !regB.token || !regA.userId || !regB.userId) {
    console.error("❌ ثبت‌نام A/B ناموفق", regA.status, regB.status);
    process.exit(1);
  }
  ids.userA = regA.userId; ids.userB = regB.userId;
  const tokenA = regA.token, tokenB = regB.token;
  void phoneA; void phoneB;

  const sellerA = await db.seller.create({
    data: { name: `فروشنده الف ${SUFFIX}`, slug: `sec-a-${SUFFIX}`, commission: 10, active: true, ownerId: ids.userA },
  });
  const sellerB = await db.seller.create({
    data: { name: `فروشنده ب ${SUFFIX}`, slug: `sec-b-${SUFFIX}`, commission: 10, active: true, ownerId: ids.userB },
  });
  ids.sellerA = sellerA.id; ids.sellerB = sellerB.id;

  const productA = await db.product.create({
    data: {
      title: `کالای الف ${SUFFIX}`, brand: "SecTest", price: 1_000_000, discount: 0, stock: 10,
      description: "کالای تست امنیت", images: JSON.stringify(["/placeholder.svg"]), categoryId: category.id, sellerId: sellerA.id,
    },
  });
  const productB = await db.product.create({
    data: {
      title: `کالای ب ${SUFFIX}`, brand: "SecTest", price: 2_000_000, discount: 0, stock: 10,
      description: "کالای تست امنیت", images: JSON.stringify(["/placeholder.svg"]), categoryId: category.id, sellerId: sellerB.id,
    },
  });
  ids.productA = productA.id; ids.productB = productB.id;

  /* کاربر B سفارش (پرداخت در محل) ثبت می‌کند — قربانی تست‌ها */
  const orderRes = await j("/api/orders", {
    method: "POST",
    headers: auth(tokenB),
    body: JSON.stringify({
      items: [{ productId: productB.id, qty: 1 }],
      address: { receiver: "ب", phone: "09138000000", province: "تهران", city: "تهران", address: "تست", postal: "" },
      paymentMethod: "cod",
      shippingMethod: "standard",
    }),
  });
  const orderB = orderRes.data?.order?.id as string;
  ids.orderA = orderB;
  check("آماده‌سازی: سفارش کاربر B ثبت شد (cod)", !!orderB, `status=${orderRes.status}`);

  /* ========== ۱) GET order B — به‌عنوان A ========== */
  const asUserA = await j(`/api/orders?userId=${ids.userB}`, { headers: auth(tokenA) });
  check("1. GET ?userId=B با توکن A → 403", asUserA.status === 403, `status=${asUserA.status}`);
  const listA = await j("/api/orders", { headers: auth(tokenA) });
  const leaked = (listA.data?.orders || []).some((o: any) => o.id === orderB);
  check("1b. سفارش B در لیست A نشت نکرده", !leaked);

  /* ========== ۲) GET wallet B — به‌عنوان A ========== */
  const walletB = await j(`/api/wallet?userId=${ids.userB}`, { headers: auth(tokenA) });
  check("2. GET wallet?userId=B با توکن A → 403", walletB.status === 403, `status=${walletB.status}`);

  /* ========== ۳) edit product B — فروشنده A ========== */
  const editB = await j("/api/seller-panel/products", {
    method: "POST",
    headers: auth(tokenA),
    body: JSON.stringify({
      action: "save", id: productB.id,
      title: "هک شد!", brand: "Hacker", price: 1_500_000, stock: 99,
      images: ["/placeholder.svg"], categoryId: category.id,
    }),
  });
  check("3. ویرایش کالای فروشنده B توسط فروشنده A → 403", editB.status === 403, `status=${editB.status}`);
  const stillB = await db.product.findUnique({ where: { id: productB.id } });
  check("3b. عنوان کالا دست‌نخورده ماند", stillB?.title.startsWith("کالای ب") ?? false);

  /* ========== ۴) delete product B — فروشنده A ========== */
  const delB = await j(`/api/seller-panel/products?id=${productB.id}`, { method: "DELETE", headers: auth(tokenA) });
  const existsAfter = await db.product.findUnique({ where: { id: productB.id } });
  check("4. حذف کالای فروشنده B توسط فروشنده A → رد", delB.status >= 400 && delB.status !== 500 && !!existsAfter,
    `status=${delB.status}`);

  /* ========== ۵) seller B order — فروشنده A نباید سفارش فروشنده B را ببیند ========== */
  const sellerAOrders = await j("/api/seller-panel/orders", { headers: auth(tokenA) });
  const sellerAList = sellerAOrders.data?.orders || [];
  const seesB = sellerAList.some((o: any) => o.id === orderB);
  check("5. فروشنده A سفارشِ مربوط به کالای B را نمی‌بیند", !seesB, `${sellerAList.length} سفارش خودش`);
  const sellerBOrders = await j("/api/seller-panel/orders", { headers: auth(tokenB) });
  const sellerBList = sellerBOrders.data?.orders || [];
  const seesOwn = sellerBList.some((o: any) => o.id === orderB);
  check("5b. فروشنده B سفارش خودش را می‌بیند", seesOwn, `${sellerBList.length} سفارش`);

  /* کاربر A کالای B را می‌خرد → حالا فروشنده B سفارش «مربوط به خودش» را می‌بیند ولی A نه */
  const orderAB = await j("/api/orders", {
    method: "POST",
    headers: auth(tokenA),
    body: JSON.stringify({
      items: [{ productId: productB.id, qty: 1 }],
      address: { receiver: "آ", phone: "09137000000", province: "تهران", city: "تهران", address: "تست", postal: "" },
      paymentMethod: "cod", shippingMethod: "standard",
    }),
  });
  const orderABid = orderAB.data?.order?.id as string;
  const sellerAOrders2 = await j("/api/seller-panel/orders", { headers: auth(tokenA) });
  const seesAB = (sellerAOrders2.data?.orders || []).some((o: any) => o.id === orderABid);
  check("5c. فروشنده A سفارشِ شامل «فقط کالای B» را هم نمی‌بیند", !seesAB);
  if (orderABid) {
    await db.orderItem.deleteMany({ where: { orderId: orderABid } });
    await db.orderShippingAddress.deleteMany({ where: { orderId: orderABid } });
    await db.order.deleteMany({ where: { id: orderABid } });
  }

  /* ========== ۶) admin API با توکن کاربر عادی ========== */
  const adminAsUser = await j("/api/admin/users", { headers: auth(tokenA) });
  check("6. GET /api/admin/users با توکن عادی → 403", adminAsUser.status === 403, `status=${adminAsUser.status}`);
  const adminPatchAsUser = await j("/api/admin/orders", {
    method: "PATCH", headers: auth(tokenA), body: JSON.stringify({ id: orderB, status: "delivered" }),
  });
  check("6b. PATCH /api/admin/orders با توکن عادی → 403", adminPatchAsUser.status === 403, `status=${adminPatchAsUser.status}`);
  const adminNoToken = await j("/api/admin/users");
  check("6c. admin API بدون توکن → 401/403", adminNoToken.status === 401 || adminNoToken.status === 403);

  /* کاربر عادی فروشنده نیست → seller-panel هم 403 */
  const notSeller = await j("/api/seller-panel/products", { headers: auth(adminToken) });
  check("6d. seller-panel بدون مالکیت فروشنده → 403", notSeller.status === 403, `status=${notSeller.status}`);

  /* ========== ۷) API key فقط‌خواندنی روی endpoint نوشتن ========== */
  const keyRes = await j("/api/admin/apikeys", {
    method: "POST",
    headers: auth(adminToken),
    body: JSON.stringify({ action: "create", name: `کلید تست فاز۸ ${SUFFIX}`, scopes: ["read"] }),
  });
  const rawKey: string | undefined = keyRes.data?.key?.key || keyRes.data?.key?.raw || keyRes.data?.apiKey?.raw;
  ids.apiKeyId = keyRes.data?.key?.id || keyRes.data?.apiKey?.id;
  check("7. ساخت کلید فقط‌خواندنی", !!rawKey, JSON.stringify(keyRes.data).slice(0, 80));

  const readOk = await j("/api/v1/products?limit=1", { headers: { "X-API-Key": rawKey! } });
  check("7b. کلید read روی GET → 200", readOk.status === 200, `status=${readOk.status}`);

  const writeTry = await j("/api/v1/products", {
    method: "POST",
    headers: { "X-API-Key": rawKey!, ...JSONH },
    body: JSON.stringify({
      title: "تلاش نوشتن با کلید فقط‌خواندنی", brand: "X", price: 5000, stock: 1,
      categoryId: category.id, images: ["/placeholder.svg"],
    }),
  });
  check("7c. کلید read روی POST → 403 INSUFFICIENT_SCOPE", writeTry.status === 403 && writeTry.data?.code === "INSUFFICIENT_SCOPE",
    `status=${writeTry.status} code=${writeTry.data?.code}`);
  const hackProduct = await db.product.findFirst({ where: { title: { contains: "تلاش نوشتن" } } });
  check("7d. محصول جعلی ساخته نشد", !hackProduct);

  /* کلید نامعتبر/گم‌شده */
  const badKey = await j("/api/v1/products", { headers: { "X-API-Key": "dk_invalid0000000000000000000000" } });
  check("7e. کلید جعلی → 401", badKey.status === 401, `status=${badKey.status}`);

  /* ========== ۸) پرداخت سفارش دیگران ========== */
  const payOther = await j("/api/payments", {
    method: "POST",
    headers: auth(tokenA),
    body: JSON.stringify({ orderId: orderB, gateway: "saderat" }),
  });
  check("8. شروع پرداخت برای سفارش B با توکن A → 403/409", payOther.status === 403 || payOther.status === 409, `status=${payOther.status}`);

  /* ========== ۹) توکن منقضی/خراب ========== */
  const brokenToken = await j("/api/orders", { headers: auth("eyJhbGciOiJIUzI1NiJ9.fake.signature") });
  check("9. توکن JWT جعلی → 401", brokenToken.status === 401, `status=${brokenToken.status}`);
  const noAuth = await j("/api/orders");
  check("9b. بدون هدر Authorization → 401", noAuth.status === 401);

  console.log(`\n══════════ نتیجه فاز ۸.۳: ${passCount} سبز / ${failCount} قرمز ══════════`);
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
