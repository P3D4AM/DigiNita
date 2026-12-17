/**
 * تست جامع Phase 1 (Authentication/Authorization) + Phase 2 (هسته مالی)
 * -----------------------------------------------------------------
 * Phase 1 — باید همه دسترسی‌های متقاطع 401/403 بدهند:
 *   User A → سفارش/کیف پول/باشگاه/اعلان/مرجوعی/پرسش/چت کاربر B
 *   Seller A → کالای Seller B / پنل ادمین
 *   User → پنل ادمین
 *
 * Phase 2 — سلامت مالی:
 *   ۱) ۵۰ درخواست همزمان روی محصول stock=1 → فقط ۱ سفارش، ۴۹ رد، stock=0
 *   ۲) دو پرداخت با یک Idempotency-Key → فقط یک سفارش و یک تراکنش مالی
 *   ۳) کوپن تک‌بارمصرف در دو درخواست همزمان → فقط یک مصرف
 *   ۴) زنجیره دفتر کل کیف پول (balanceBefore/After) سالم است
 */
import { PrismaClient } from "@prisma/client";
import { ensureTestAdmin } from "./lib/test-admin";

const B = process.env.TEST_BASE_URL || "http://localhost:3000";
const db = new PrismaClient();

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
  let r = await login(phone, password);
  if (r.token) return r;
  r = await register(phone, password, name);
  if (!r.token) throw new Error(`نمی‌توان کاربر ${name} را ساخت: ${JSON.stringify(r).slice(0, 200)}`);
  return r;
}

/**
 * شارژ مستقیم دیتابیس برای آماده‌سازی تست‌های wallet-payment.
 * (قبل‌ها API topup «اعتبار فوری» می‌داد؛ از Phase 3 شارژ از جریان
 * Payment + Callback می‌گذرد — در تست همزمانی سفارش، موجودی را
 * مستقیم با دفتر کل می‌نویسیم.)
 */
async function topup(userId: string, amount: number) {
  const u = await db.user.findUnique({ where: { id: userId }, select: { walletBalance: true } });
  const after = (u?.walletBalance || 0) + amount;
  await db.user.update({ where: { id: userId }, data: { walletBalance: after } });
  await db.walletTransaction.create({
    data: {
      userId,
      amount,
      type: "topup",
      description: `شارژ تست (مستقیم) ${amount}`,
      balanceBefore: u?.walletBalance || 0,
      balanceAfter: after,
      referenceType: "wallet",
    },
  });
  return { balance: after };
}

async function createProductViaAdmin(adminToken: string, overrides: any = {}) {
  const r = await j("/api/admin/products", {
    method: "POST",
    headers: { ...auth(adminToken), ...JSONH },
    body: JSON.stringify({
      title: "تست فاز۲ — " + Math.random().toString(36).slice(2, 8),
      brand: "تست",
      price: 100000,
      discount: 0,
      stock: 1,
      images: ["/placeholder.svg"],
      categoryId: overrides.categoryId,
      ...overrides,
    }),
  });
  if (!r.data?.id && !r.data?.product?.id) throw new Error("ساخت محصول تست ناموفق: " + JSON.stringify(r.data).slice(0, 200));
  return (r.data.id || r.data.product.id) as string;
}

(async () => {
  console.log("═══════════════ SETUP ═══════════════");

  /* ---------- کاربران تست ---------- */
  // User A / User B — شماره‌های تستی یکتا
  const A = await ensureUser("09190000001", "TestPass1234!", "کاربر تست A");
  const Buser = await ensureUser("09190000002", "TestPass1234!", "کاربر تست B");
  check("لاگین/ثبت‌نام User A و B", !!A.token && !!Buser.token);

  // مدیر آزمایشی — رمز تصادفی، بدون مقدار پیش‌فرض در کد
  const adminCreds = await ensureTestAdmin();
  const admin = await login(adminCreds.phone, adminCreds.password);
  check("لاگین مدیر", !!admin.token, `status=${admin.status}`);

  // Seller A = موبایل لند (علی محمدی) / Seller B = گجت پرو (رضا فروشنده)
  const sellerALogin = await login("09121234567", "demo1234");
  const sellerBLogin = await login("09121112222", "vendor1234");
  check("لاگین مالک فروشگاه A (موبایل لند)", !!sellerALogin.token, `status=${sellerALogin.status}`);
  check("لاگین مالک فروشگاه B (گجت پرو)", !!sellerBLogin.token, `status=${sellerBLogin.status}`);

  const sellers = await db.seller.findMany({ select: { id: true, name: true, ownerId: true, active: true } });
  const sellerARec = sellers.find((s) => s.name === "موبایل لند");
  const sellerBRec = sellers.find((s) => s.name === "گجت پرو");
  const ownerA = sellerARec?.ownerId ? await db.user.findUnique({ where: { id: sellerARec.ownerId } }) : null;
  const ownerBUser = sellerBRec?.ownerId ? await db.user.findUnique({ where: { id: sellerBRec.ownerId } }) : null;
  const sellerAToken = sellerALogin.token;
  const sellerBToken = sellerBLogin.token;

  /* ---------- محصول تست ---------- */
  const cat = await db.category.findFirst({ select: { id: true } });
  if (!cat) throw new Error("هیچ دسته‌بندی در DB نیست");

  // کالای Seller B برای تست دسترسی متقاطع فروشندگان
  let productBId: string | null = null;
  if (sellerBRec) {
    productBId = await createProductViaAdmin(admin.token!, {
      categoryId: cat.id,
      stock: 100,
      sellerId: sellerBRec.id,
    });
    check("ساخت کالای تست فروشنده B", !!productBId);
  }
  console.log("\n═══════════════ PHASE 1 — Authentication/Authorization ═══════════════");
  console.log("همه تلاش‌های دسترسی متقاطع باید 401/403 بدهند:\n");

  const A_T = A.token!, B_T = Buser.token!;

  /* ---------- بدون توکن / توکن جعلی ---------- */
  let r = await j("/api/orders");
  check("بدون توکن → GET /api/orders = 401", r.status === 401, `got ${r.status}`);

  r = await j("/api/orders", { headers: { Authorization: "Bearer fake.jwt.token" } });
  check("توکن جعلی → 401", r.status === 401, `got ${r.status}`);

  r = await j("/api/wallet");
  check("بدون توکن → GET /api/wallet = 401", r.status === 401, `got ${r.status}`);

  const bId = Buser.user.id, aId = A.user.id;

  /* ---------- A → داده‌های B (query param) ---------- */
  r = await j(`/api/orders?userId=${bId}`, { headers: auth(A_T) });
  check("A → سفارش‌های B = 403", r.status === 403, `got ${r.status} ${r.data?.code || ""}`);

  r = await j(`/api/wallet?userId=${bId}`, { headers: auth(A_T) });
  check("A → کیف پول B = 403", r.status === 403, `got ${r.status}`);

  r = await j(`/api/loyalty?userId=${bId}`, { headers: auth(A_T) });
  check("A → باشگاه مشتریان B = 403", r.status === 403, `got ${r.status}`);

  r = await j(`/api/gamification?userId=${bId}`, { headers: auth(A_T) });
  check("A → گیمیفیکیشن B = 403", r.status === 403, `got ${r.status}`);

  r = await j(`/api/notifications?userId=${bId}`, { headers: auth(A_T) });
  check("A → اعلان‌های B = 403", r.status === 403, `got ${r.status}`);

  r = await j(`/api/returns?userId=${bId}`, { headers: auth(A_T) });
  check("A → مرجوعی‌های B = 403", r.status === 403, `got ${r.status}`);

  r = await j(`/api/shipments?userId=${bId}`, { headers: auth(A_T) });
  check("A → مرسوله‌های B = 403", r.status === 403, `got ${r.status}`);

  /* ---------- A → اکشن‌های B (body userId) ---------- */
  r = await j("/api/orders", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ userId: bId, items: [{ productId: "x", qty: 1 }], address: { province: "تهران" } }),
  });
  check("A → ثبت سفارش به نام B = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/wallet", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ userId: bId, action: "withdraw", amount: 50000 }),
  });
  check("A → برداشت از کیف پول B = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/notifications", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ userId: bId, action: "markAllRead" }),
  });
  check("A → علامت‌خواندن اعلان‌های B = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/gamification", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ userId: bId, action: "checkin" }),
  });
  check("A → چک‌این به نام B = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/returns", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ userId: bId, orderId: "whatever", items: [{ productId: "x", qty: 1 }], reason: "damaged" }),
  });
  check("A → ثبت مرجوعی به نام B = 403", r.status === 403, `got ${r.status}`);

  // پیدا کردن یک محصول واقعی برای پرسش/چت
  const someProduct = await db.product.findFirst({ select: { id: true } });

  r = await j("/api/questions", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ userId: bId, productId: someProduct!.id, body: "این یک سؤال تستی طولانی است؟" }),
  });
  check("A → پرسش به نام B = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/chat", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ action: "start", userId: bId, sellerId: sellerARec?.id || "x" }),
  });
  check("A → شروع چت به نام B = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/sellers", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH },
    body: JSON.stringify({ userId: bId, storeName: "فروشگاه قلابی", phone: "09190000009" }),
  });
  check("A → درخواست فروشندگی به نام B = 403", r.status === 403, `got ${r.status}`);

  /* ---------- مثبت: خود A ---------- */
  r = await j("/api/orders", { headers: auth(A_T) });
  check("A → سفارش‌های خودش = 200", r.status === 200, `got ${r.status}`);

  r = await j(`/api/orders?userId=${aId}`, { headers: auth(A_T) });
  check("A → سفارش‌ها با userId=خودش = 200 (بی‌خطر)", r.status === 200, `got ${r.status}`);

  r = await j("/api/wallet", { headers: auth(A_T) });
  check("A → کیف پول خودش = 200", r.status === 200, `got ${r.status}`);

  /* ---------- User → Admin ---------- */
  r = await j("/api/admin/users", { headers: auth(A_T) });
  check("User → API ادمین = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/admin/users", { headers: auth(B_T) });
  check("User B → API ادمین = 403", r.status === 403, `got ${r.status}`);

  r = await j("/api/admin/products", { method: "POST", headers: { ...auth(A_T), ...JSONH }, body: JSON.stringify({}) });
  check("User → ساخت محصول ادمین = 403", r.status === 403, `got ${r.status}`);

  /* ---------- Seller A → Seller B (مالکیت کالا) ---------- */
  if (sellerAToken && productBId) {
    r = await j("/api/seller-panel/products", {
      method: "POST",
      headers: { ...auth(sellerAToken), ...JSONH },
      body: JSON.stringify({
        action: "save", id: productBId, title: "هک!", brand: "هک", price: 1000,
        images: ["/placeholder.svg"], categoryId: cat.id, stock: 1,
      }),
    });
    check("Seller A → ویرایش کالای Seller B = 403", r.status === 403, `got ${r.status}`);

    r = await j(`/api/seller-panel/products?id=${productBId}`, { method: "DELETE", headers: auth(sellerAToken) });
    check("Seller A → حذف کالای Seller B = 403", r.status === 403, `got ${r.status}`);

    r = await j("/api/admin/users", { headers: auth(sellerAToken) });
    check("Seller → API ادمین = 403", r.status === 403, `got ${r.status}`);

    // مثبت: Seller B کالای خودش را ویرایش می‌کند = 200
    if (sellerBToken) {
      r = await j("/api/seller-panel/products", {
        method: "POST",
        headers: { ...auth(sellerBToken), ...JSONH },
        body: JSON.stringify({
          action: "save", id: productBId, title: "کالای تست فروشنده B", brand: "تست", price: 100000,
          images: ["/placeholder.svg"], categoryId: cat.id, stock: 100,
        }),
      });
      check("Seller B → ویرایش کالای خودش = 200", r.status === 200, `got ${r.status} ${r.data?.error || ""}`);
    }
  } else {
    console.log("⏭ تست فروشنده A→B رد شد");
  }

  /* ---------- کاربر عادی → پنل فروشنده ---------- */
  r = await j("/api/seller-panel/products", { headers: auth(A_T) });
  check("User بدون فروشگاه → پنل فروشنده = 403", r.status === 403, `got ${r.status}`);

  console.log("\n═══════════════ PHASE 2 — هسته مالی ═══════════════\n");

  /* ---------- ۲.۲ موجودی اتمیک: ۵۰ درخواست همزمان، stock=1 ---------- */
  const p1 = await createProductViaAdmin(admin.token!, { categoryId: cat.id, stock: 1, price: 100000 });
  // شارژ کیف پول A برای یک سفارش
  await topup(aId, 3000000);
  const aBefore = await db.user.findUnique({ where: { id: aId }, select: { walletBalance: true, loyaltyPoints: true } });

  const orderBody = (pid: string) => JSON.stringify({
    items: [{ productId: pid, qty: 1 }],
    address: { province: "تهران", city: "تهران", address: "تست فاز ۲ - خیابان تست", receiver: "تست", phone: "09190000001" },
    paymentMethod: "wallet",
  });

  const CONC = 50;
  const results = await Promise.all(
    Array.from({ length: CONC }, (_, i) =>
      j("/api/orders", {
        method: "POST",
        headers: { ...auth(A_T), ...JSONH, "Idempotency-Key": `conc-${Date.now()}-${i}` },
        body: orderBody(p1),
      })
    )
  );
  const okOrders = results.filter((x) => x.status === 200);
  const rejected = results.filter((x) => x.status !== 200);
  const stockAfter = await db.product.findUnique({ where: { id: p1 }, select: { stock: true } });

  check(`۵۰ درخواست همزمان stock=1 → فقط ۱ سفارش موفق`, okOrders.length === 1, `${okOrders.length} موفق / ${rejected.length} رد`);
  check("بقیه درخواست‌ها رد شده‌اند (نه 500 ناعرضه)", rejected.every((x) => x.status >= 400 && x.status < 500),
    `statuses: ${[...new Set(rejected.map((x) => x.status))].join(",")}`);
  check("موجودی نهایی = 0", stockAfter?.stock === 0, `stock=${stockAfter?.stock}`);

  // فقط یک کسر کیف پول برای این محصول
  const orderRows = await db.order.findMany({ where: { userId: aId }, orderBy: { createdAt: "desc" }, take: CONC + 5 });
  const ordersOfP1 = orderRows.filter((o) => (JSON.parse(o.items) as any[]).some((it) => it.productId === p1));
  check("دقیقاً یک رکورد Order برای محصول تست در DB", ordersOfP1.length === 1, `count=${ordersOfP1.length}`);

  const walletTxs = await db.walletTransaction.findMany({
    where: { userId: aId, type: "order_payment", referenceId: ordersOfP1[0]?.id },
  });
  check("دقیقاً یک تراکنش کیف پول برای آن سفارش", walletTxs.length === 1, `count=${walletTxs.length}`);

  /* Phase 6.3 — checkout: 20/min/user؛ پس از انفجار ۵۰ درخواستی، سهمیه
     کاربر A پر است. ۶۲ ثانیه صبر می‌کنیم تا پنجره ریست شود و تست‌های
     بعدی (Idempotency/کوپن/ROLLBACK) به قید نرخ برخور نکنند. */
  console.log("⏳ cooldown ۶۲ ثانیه — پنجره checkout برای کاربر A ریست شود…");
  await new Promise((r) => setTimeout(r, 62_000));

  /* ---------- ۲.۶ Idempotency: دو پرداخت با یک کلید ---------- */
  const p2 = await createProductViaAdmin(admin.token!, { categoryId: cat.id, stock: 5, price: 80000 });
  const KEY = `idem-test-${Date.now()}`;
  const idemBody = orderBody(p2);

  const r1 = await j("/api/orders", { method: "POST", headers: { ...auth(A_T), ...JSONH, "Idempotency-Key": KEY }, body: idemBody });
  const r2 = await j("/api/orders", { method: "POST", headers: { ...auth(A_T), ...JSONH, "Idempotency-Key": KEY }, body: idemBody });

  check("پرداخت اول با Idempotency-Key = 200", r1.status === 200, `got ${r1.status} ${r1.data?.error || ""}`);
  check("پرداخت دوم با همان کلید = همان سفارش (بازپخش)", r2.status === 200 && r2.data?.order?.id === r1.data?.order?.id,
    `order1=${r1.data?.order?.id?.slice(-6)} order2=${r2.data?.order?.id?.slice(-6)} replay=${r2.headers.get("idempotent-replay")}`);

  const ordersOfP2 = (await db.order.findMany({ where: { userId: aId } }))
    .filter((o) => (JSON.parse(o.items) as any[]).some((it) => it.productId === p2));
  check("با کلید تکراری فقط یک سفارش ساخته شد", ordersOfP2.length === 1, `count=${ordersOfP2.length}`);

  const walletP2 = await db.walletTransaction.findMany({
    where: { userId: aId, type: "order_payment", referenceId: ordersOfP2[0]?.id },
  });
  check("فقط یک تراکنش مالی برای کلید تکراری", walletP2.length === 1, `count=${walletP2.length}`);

  // کلید کاربر دیگر نمی‌تواند بازپخش شود
  const r3 = await j("/api/orders", { method: "POST", headers: { ...auth(B_T), ...JSONH, "Idempotency-Key": KEY }, body: orderBody(p2) });
  check("Idempotency-Key کاربر A برای کاربر B = 409", r3.status === 409, `got ${r3.status}`);

  /* ---------- ۲.۴ کوپن تک‌بارمصرف در همزمانی ---------- */
  const couponCode = "PHASE2-" + Math.random().toString(36).slice(2, 7).toUpperCase();
  await db.coupon.create({
    data: { code: couponCode, title: "تست فاز ۲", type: "amount", value: 50000, minAmount: 0, usageLimit: 1, active: true },
  });
  const p3 = await createProductViaAdmin(admin.token!, { categoryId: cat.id, stock: 10, price: 200000 });
  await topup(aId, 2000000);
  await topup(bId, 2000000);

  const couponBody = (token: string, i: number) =>
    j("/api/orders", {
      method: "POST",
      headers: { ...auth(token), ...JSONH, "Idempotency-Key": `coupon-${Date.now()}-${i}` },
      body: JSON.stringify({
        items: [{ productId: p3, qty: 1 }],
        address: { province: "تهران", city: "تهران", address: "تست کوپن فاز ۲", receiver: "تست", phone: "09190000001" },
        paymentMethod: "wallet",
        couponCode,
      }),
    });

  const [ca, cb] = await Promise.all([couponBody(A_T, 1), couponBody(B_T, 2)]);
  const couponSuccesses = [ca, cb].filter((x) => x.status === 200);
  const couponDb = await db.coupon.findUnique({ where: { code: couponCode } });
  check("کوپن تک‌بارمصرف در دو درخواست همزمان → فقط یک موفق", couponSuccesses.length === 1,
    `statuses: ${ca.status},${cb.status}`);
  check("usedCount کوپن = 1", couponDb?.usedCount === 1, `usedCount=${couponDb?.usedCount}`);

  /* ---------- ۲.۵ زنجیره دفتر کل ---------- */
  for (const u of [aId, bId]) {
    const rows = await db.walletTransaction.findMany({ where: { userId: u }, orderBy: { createdAt: "asc" } });
    const user = await db.user.findUnique({ where: { id: u }, select: { walletBalance: true } });
    let expected: number | null = null;
    let chainOk = true;
    const problems: string[] = [];
    for (const row of rows) {
      if (expected !== null && row.balanceBefore !== expected) { chainOk = false; problems.push(`row ${row.id.slice(-4)} before≠prev`); }
      if (row.balanceAfter !== row.balanceBefore + row.amount) { chainOk = false; problems.push(`row ${row.id.slice(-4)} after≠before+amount`); }
      expected = row.balanceAfter;
    }
    // رکوردهای قدیمی (قبل فاز ۲) ممکن نیست — چون کاربران تست تازه‌ساخت‌اند
    if (rows.length && expected !== user?.walletBalance) { chainOk = false; problems.push("last≠balance"); }
    check(`زنجیره دفتر کل سالم (${u === aId ? "User A" : "User B"})`, chainOk, problems.join("; ").slice(0, 120));
  }

  /* ---------- ROLLBACK: سفارش ناموفق موجودی/کیف پول را خراب نمی‌کند ---------- */
  const p4 = await createProductViaAdmin(admin.token!, { categoryId: cat.id, stock: 1, price: 50000000 });
  await topup(aId, 200000); // موجودی کم
  const aBalBeforeFail = (await db.user.findUnique({ where: { id: aId }, select: { walletBalance: true } }))!.walletBalance;
  const rFail = await j("/api/orders", {
    method: "POST",
    headers: { ...auth(A_T), ...JSONH, "Idempotency-Key": `fail-${Date.now()}` },
    body: orderBody(p4),
  });
  const aBalAfterFail = (await db.user.findUnique({ where: { id: aId }, select: { walletBalance: true } }))!.walletBalance;
  const p4After = await db.product.findUnique({ where: { id: p4 }, select: { stock: true } });
  check("سفارش بدون موجودی کیف پول = 400 (نه 500)", rFail.status === 400, `got ${rFail.status}`);
  check("ROLLBACK — کیف پول تغییر نکرد", aBalAfterFail === aBalBeforeFail, `${aBalBeforeFail}→${aBalAfterFail}`);
  check("ROLLBACK — stock کاهش نیافت", p4After?.stock === 1, `stock=${p4After?.stock}`);

  /* ---------- پاک‌سازی داده تست ---------- */
  console.log("\n─── پاک‌سازی ───");
  const testProducts = await db.product.findMany({ where: { title: { startsWith: "تست فاز۲" } }, select: { id: true } });
  const tpIds = testProducts.map((p) => p.id);
  // حذف سفارش‌های تست + تراکنش‌ها + کاربران تست
  const testOrders = await db.order.findMany({ where: { userId: { in: [aId, bId] } }, select: { id: true } });
  const toIds = testOrders.map((o) => o.id);
  if (toIds.length) {
    await db.payment.deleteMany({ where: { orderId: { in: toIds } } });
    await db.orderItem.deleteMany({ where: { orderId: { in: toIds } } });
    await db.orderShippingAddress.deleteMany({ where: { orderId: { in: toIds } } });
    await db.walletTransaction.deleteMany({ where: { orderId: { in: toIds } } });
    await db.loyaltyTransaction.deleteMany({ where: { orderId: { in: toIds } } });
    await db.returnRequest.deleteMany({ where: { orderId: { in: toIds } } });
    await db.shipment.deleteMany({ where: { orderId: { in: toIds } } });
    await db.order.deleteMany({ where: { id: { in: toIds } } });
  }
  await db.payment.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.walletTransaction.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.loyaltyTransaction.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.notification.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.orderRequest.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.missionProgress.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.userBadge.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.spinLog.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.address.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.comment.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.question.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.chatMessage.deleteMany({ where: { senderId: { in: [aId, bId] } } });
  await db.chatConversation.deleteMany({ where: { buyerId: { in: [aId, bId] } } });
  await db.sellerRequest.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.comment.deleteMany({ where: { productId: { in: tpIds } } });
  await db.question.deleteMany({ where: { productId: { in: tpIds } } });
  await db.product.deleteMany({ where: { id: { in: tpIds } } });
  await db.coupon.deleteMany({ where: { code: couponCode } });
  await db.refreshToken.deleteMany({ where: { userId: { in: [aId, bId] } } });
  await db.user.deleteMany({ where: { id: { in: [aId, bId].filter(Boolean) } } });
  console.log(`${tpIds.length} محصول تست و کاربران تست حذف شدند`);

  console.log(`\n═══════════════ نتیجه: ${passCount} ✓ / ${failCount} ✗ ═══════════════`);
  if (failCount > 0) process.exitCode = 1;
  await db.$disconnect();
})().catch(async (e) => {
  console.error("💥 خطای تست:", e);
  process.exitCode = 1;
  await db.$disconnect();
});
