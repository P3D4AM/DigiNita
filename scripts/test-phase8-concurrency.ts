/**
 * Phase 8.4 — تست همزمانی (Concurrency)
 * -----------------------------------------------------------------
 * سناریو ۱: stock=1 + ۵۰ درخواست همزمان → دقیقاً ۱ موفق، ۴۹ رد
 * سناریو ۲: stock=10 + ۵۰ درخواست همزمان → حداکثر ۱۰ موفق
 * سناریو ۳: کیف پول با موجودی «دقیقاً یک سفارش» + ۱۰ درخواست همزمان
 *           → فقط ۱ برداشت (double-spend不可能)
 *
 * اجرا: bun scripts/test-phase8-concurrency.ts
 */
import { PrismaClient } from "@prisma/client";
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
const SUFFIX = Math.random().toString(36).slice(2, 8);
const cleanupIds: { users: string[]; products: string[]; orders: string[] } = { users: [], products: [], orders: [] };

async function makeUser(i: number) {
  const phone = `0915${String(8000000 + Math.floor(Math.random() * 999999)).slice(0, 7)}`.slice(0, 11) + i;
  const user = await db.user.create({
    data: {
      phone,
      password: await hashPassword("Conc1234!"),
      name: `تست همزمانی ${i}`,
      walletBalance: 0,
    },
  });
  cleanupIds.users.push(user.id);
  const token = signAccessToken({ id: user.id, role: user.role });
  return { id: user.id, token };
}

async function placeOrder(token: string, productId: string, paymentMethod = "cod", idem?: string) {
  const res = await fetch(B + "/api/orders", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      ...JSONH,
      ...(idem ? { "Idempotency-Key": idem } : {}),
    },
    body: JSON.stringify({
      items: [{ productId, qty: 1 }],
      address: { receiver: "تست", phone: "09150000000", province: "تهران", city: "تهران", address: "تست", postal: "" },
      paymentMethod,
      shippingMethod: "pickup", // بدون هزینه — تمرکز روی موجودی/کیف پول
    }),
  });
  const data: any = await res.json().catch(() => ({}));
  return { status: res.status, code: data?.code || null, orderId: data?.order?.id as string | undefined };
}

async function cleanup() {
  try {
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
  } catch (e) {
    console.log("  (پاکسازی ناقص — بی‌خطر):", (e as any)?.message?.slice(0, 100));
  }
}

async function main() {
  console.log("══════════ Phase 8.4 — Concurrency ══════════\n");
  const category = await db.category.findFirstOrThrow();
  const t0 = Date.now();

  /* ---------- سناریو ۱: stock=1 × ۵۰ درخواست ---------- */
  console.log("── سناریو ۱: موجودی ۱ × ۵۰ درخواست همزمان ──");
  const p1 = await db.product.create({
    data: {
      title: `کالای رقابت ${SUFFIX}-1`, brand: "ConcTest", price: 500_000, discount: 0, stock: 1,
      description: "تست همزمانی", images: JSON.stringify(["/placeholder.svg"]), categoryId: category.id,
    },
  });
  cleanupIds.products.push(p1.id);

  /* ۵ کاربر × ۱۰ درخواست (زیر سقف checkout 20/min/user) */
  const users = [] as { id: string; token: string }[];
  for (let i = 0; i < 5; i++) users.push(await makeUser(i));

  const attempts = await Promise.all(
    users.flatMap((u, ui) =>
      Array.from({ length: 10 }, (_, k) =>
        placeOrder(u.token, p1.id, "cod", `conc1-${SUFFIX}-${ui}-${k}-${Date.now()}`)
      )
    )
  );
  const successes = attempts.filter((a) => a.status === 200 || a.status === 201);
  const rejected = attempts.filter((a) => a.status >= 400);
  const codes: Record<string, number> = {};
  for (const a of attempts) codes[`${a.status}${a.code ? ":" + a.code : ""}`] = (codes[`${a.status}${a.code ? ":" + a.code : ""}`] || 0) + 1;
  const stock1 = await db.product.findUnique({ where: { id: p1.id }, select: { stock: true } });

  check("۱-الف. دقیقاً ۱ سفارش موفق", successes.length === 1, `${successes.length} موفق از ${attempts.length}`);
  check("۱-ب. ۴۹ درخواست رد شد", rejected.length === 49, `${rejected.length} رد`);
  check("۱-ج. همه ردها 409 OUT_OF_STOCK (نه 500)", rejected.every((a) => a.status === 409 && a.code === "OUT_OF_STOCK"),
    JSON.stringify(codes));
  check("۱-د. موجودی صفر شد (نه منفی)", stock1?.stock === 0, `stock=${stock1?.stock}`);
  const orders1 = await db.orderItem.count({ where: { productId: p1.id } });
  check("۱-هـ. دقیقاً ۱ ردیف OrderItem", orders1 === 1, `${orders1} ردیف`);
  cleanupIds.orders.push(...successes.map((s) => s.orderId!).filter(Boolean));

  /* ---------- سناریو ۲: stock=10 × ۵۰ درخواست ---------- */
  console.log("\n── سناریو ۲: موجودی ۱۰ × ۵۰ درخواست همزمان ──");
  const p2 = await db.product.create({
    data: {
      title: `کالای رقابت ${SUFFIX}-2`, brand: "ConcTest", price: 300_000, discount: 0, stock: 10,
      description: "تست همزمانی", images: JSON.stringify(["/placeholder.svg"]), categoryId: category.id,
    },
  });
  cleanupIds.products.push(p2.id);

  const attempts2 = await Promise.all(
    users.flatMap((u, ui) =>
      Array.from({ length: 10 }, (_, k) =>
        placeOrder(u.token, p2.id, "cod", `conc2-${SUFFIX}-${ui}-${k}-${Date.now()}`)
      )
    )
  );
  const successes2 = attempts2.filter((a) => a.status === 200 || a.status === 201);
  const stock2 = await db.product.findUnique({ where: { id: p2.id }, select: { stock: true } });
  const items2 = await db.orderItem.findMany({ where: { productId: p2.id }, select: { qty: true } });

  check("۲-الف. دقیقاً ۱۰ سفارش موفق", successes2.length === 10, `${successes2.length} موفق`);
  check("۲-ب. موجودی دقیقاً صفر", stock2?.stock === 0, `stock=${stock2?.stock}`);
  check("۲-ج. مجموع اقلام = ۱۰", items2.reduce((s, i) => s + i.qty, 0) === 10);
  check("۲-د. هیچ ردی 500/سروری نشد", attempts2.every((a) => a.status < 500));
  cleanupIds.orders.push(...successes2.map((s) => s.orderId!).filter(Boolean));

  /* ---------- سناریو ۳: double-spend کیف پول ---------- */
  console.log("\n── سناریو ۳: موجودی کیف پول = دقیقاً یک سفارش × ۱۰ درخواست ──");
  /* قیمت نهایی: 300,000 + ارسال pickup=0 → موجودی دقیقاً 300,000 */
  const whale = await db.user.create({
    data: {
      phone: "0915999" + String(Math.floor(10000 + Math.random() * 89999)),
      password: await hashPassword("Conc1234!"),
      name: "نهنگ تست همزمانی",
      walletBalance: 300_000,
    },
  });
  cleanupIds.users.push(whale.id);
  const whaleToken = signAccessToken({ id: whale.id, role: whale.role });

  const p3 = await db.product.create({
    data: {
      title: `کالای رقابت ${SUFFIX}-3`, brand: "ConcTest", price: 300_000, discount: 0, stock: 10,
      description: "تست همزمانی", images: JSON.stringify(["/placeholder.svg"]), categoryId: category.id,
    },
  });
  cleanupIds.products.push(p3.id);

  const spend = await Promise.all(
    Array.from({ length: 10 }, (_, k) => placeOrder(whaleToken, p3.id, "wallet", `conc3-${SUFFIX}-${k}-${Date.now()}`))
  );
  const spendOk = spend.filter((a) => a.status === 200 || a.status === 201);
  const whaleAfter = await db.user.findUnique({ where: { id: whale.id }, select: { walletBalance: true } });
  const walletTxs = await db.walletTransaction.findMany({ where: { userId: whale.id } });

  check("۳-الف. فقط ۱ پرداخت از کیف پول موفق", spendOk.length === 1, `${spendOk.length} موفق از ۱۰`);
  check("۳-ب. بقیه INSUFFICIENT_WALLET (نه موفقیت خاموش)", spend.filter((a) => a.status !== 200 && a.status !== 201).every((a) => a.code === "INSUFFICIENT_WALLET" || a.status === 409 || a.status === 400));
  check("۳-ج. مانده صفر شد (نه منفی)", whaleAfter?.walletBalance === 0, `balance=${whaleAfter?.walletBalance}`);
  check("۳-د. فقط ۱ ردیف کسر دفتر کل", walletTxs.filter((t) => t.amount < 0).length === 1,
    `${walletTxs.filter((t) => t.amount < 0).length} کسر`);
  cleanupIds.orders.push(...spendOk.map((s) => s.orderId!).filter(Boolean));

  /* ---------- سناریو ۴: بازپخش همزمان یک Idempotency-Key ---------- */
  console.log("\n── سناریو ۴: ۱۰ درخواست همزمان با یک Idempotency-Key ──");
  const p4 = await db.product.create({
    data: {
      title: `کالای رقابت ${SUFFIX}-4`, brand: "ConcTest", price: 200_000, discount: 0, stock: 10,
      description: "تست همزمانی", images: JSON.stringify(["/placeholder.svg"]), categoryId: category.id,
    },
  });
  cleanupIds.products.push(p4.id);
  const sameKey = `idem-same-${SUFFIX}-${Date.now()}`;
  /* کاربر اختصاصی برای این سناریو: Rate-Limit سفارش (۲۰/دقیقه/کاربر) —
     کاربرهای سناریوهای ۱/۲ قبلاً سهمیه‌شان را مصرف کرده‌اند و وابستگی
     زمانی به سرعت ماشین، تست را شکننده می‌کرد (در CI سریع‌تر رخ داد) */
  const idemUser = await makeUser(9); /* makeUser خودش در cleanupIds ثبت می‌کند */
  const idemAttempts = await Promise.all(
    Array.from({ length: 10 }, () => placeOrder(idemUser.token, p4.id, "cod", sameKey))
  );
  const idemOk = idemAttempts.filter((a) => a.status === 200 || a.status === 201);
  const uniqueOrders = new Set(idemOk.map((a) => a.orderId).filter((v): v is string => Boolean(v)));
  const stock4 = await db.product.findUnique({ where: { id: p4.id }, select: { stock: true } });

  check("۴-الف. فقط ۱ سفارش یکتا ساخته شد", uniqueOrders.size === 1, `${uniqueOrders.size} سفارش یکتا از ${idemOk.length} پاسخ OK`);
  check("۴-ب. موجودی فقط ۱ کم شد", stock4?.stock === 9, `stock=${stock4?.stock}`);
  const orderReqRows = await db.orderRequest.count({ where: { key: sameKey } });
  check("۴-ج. یک ردیف OrderRequest برای این کلید", orderReqRows === 1, `${orderReqRows} ردیف`);
  for (const oid of uniqueOrders) cleanupIds.orders.push(oid);

  console.log(`\n⏱  کل زمان: ${((Date.now() - t0) / 1000).toFixed(1)} ثانیه`);
  console.log(`══════════ نتیجه فاز ۸.۴: ${passCount} سبز / ${failCount} قرمز ══════════`);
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
