/* ================================================================
   فاز امنیتی — تست یکپارچه با دیتابیس موقت (SQLite):
   • نصب اولیه بدون مدیر پیش‌فرض + عدم ارتقای کاربر عادی
   • چرخش Refresh Token: claim اتمیک، درخواست‌های همزمان، reuse
   • ذخیره/بازیابی رمزنگاری‌شده credentials درگاه در DB + مهاجرت
   • بلاک شدن تحویل وب‌هوک به مقصد داخلی (SSRF)
   ================================================================ */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { execSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ROOT = process.cwd();
const DB_DIR = mkdtempSync(join(tmpdir(), "digi-sec-"));

/* env باید «قبل از ساخت PrismaClient» تنظیم شود */
/* connection_limit=1 — جلوگیری از رقابت قفل فایل بین اتصال‌های pool در تست‌های هم‌زمان */
process.env.DATABASE_URL = `file:${join(DB_DIR, "test.db")}?connection_limit=1`;
process.env.JWT_SECRET ||= "test-jwt-secret-0123456789abcdef0123456789abcdef";
delete process.env.ENCRYPTION_KEY; /* کلید از JWT_SECRET مشتق می‌شود */
process.env.SSRF_ALLOW_PRIVATE = "";

let db: any;
let bootstrapAdmin: (i: any) => Promise<any>;
let rotateRefreshToken: (i: any) => Promise<any>;
let revokeRefreshToken: (t: string) => Promise<boolean>;
let writeGatewayCredentials: (id: string, c: any, o?: any) => Promise<any>;
let readGatewayCredentials: (id: string) => Promise<any>;
let migrateGatewayCredentials: () => Promise<any[]>;
let deliverWebhook: (id: string) => Promise<any>;
let hashToken: (t: string) => string;
let generateRefreshToken: () => string;
let verifyPassword: (h: string, p: string) => Promise<boolean>;
let hashPassword: (p: string) => Promise<string>;

const STRONG_PHONE = "09120000001";
const STRONG_PASSWORD = "StrongPass!1404";

beforeAll(async () => {
  execSync("bunx prisma migrate deploy", {
    cwd: ROOT,
    env: { ...process.env },
    stdio: "pipe",
  });

  /* Bun هر فایل تست را با snapshot محیط خودش اجرا می‌کند؛ singleton
     ممکن است قبلاً با URL دیگری ساخته شده باشد. کلاینت تست را با
     URL همین فایل جای آن می‌گذاریم تا همه ماژول‌ها همان را ببینند. */
  const { PrismaClient } = await import("@prisma/client");
  const testClient = new PrismaClient({
    datasources: { db: { url: process.env.DATABASE_URL } },
    log: ["error"],
  });
  (globalThis as unknown as { prisma?: unknown }).prisma = testClient;
  /* کارگر پس‌زمینه صف در تست‌های DB خاموش است (رقابت قفل با تراکنش‌های تست) */
  (globalThis as unknown as { __queueTimer?: unknown }).__queueTimer = 1;

  ({ db } = await import("../../src/lib/db"));
  ({ bootstrapAdmin } = await import("../../src/lib/adminBootstrap"));
  ({ rotateRefreshToken, revokeRefreshToken } = await import("../../src/lib/auth/refreshRotation"));
  const creds = await import("../../src/lib/payments/credentials");
  writeGatewayCredentials = creds.writeGatewayCredentials;
  readGatewayCredentials = creds.readGatewayCredentials;
  migrateGatewayCredentials = creds.migrateGatewayCredentials;
  ({ deliverWebhook } = await import("../../src/lib/webhooks"));
  ({ hashToken, generateRefreshToken } = await import("../../src/lib/jwt"));
  ({ verifyPassword, hashPassword } = await import("../../src/lib/password"));
}, 120_000);

afterAll(async () => {
  try {
    await db?.$disconnect();
  } catch {}
  (globalThis as unknown as { prisma?: unknown }).prisma = undefined;
  rmSync(DB_DIR, { recursive: true, force: true });
});

async function makeUser(phone: string, password = "UserPass1234"): Promise<string> {
  const user = await db.user.create({
    data: { phone, password: await hashPassword(password), name: "کاربر تست" },
  });
  return user.id;
}

/** ساخت refresh token خام برای کاربر (مثل issueTokens) */
async function issueRawToken(userId: string): Promise<string> {
  const raw = generateRefreshToken();
  await db.refreshToken.create({
    data: { userId, tokenHash: hashToken(raw), userAgent: "test-agent", expiresAt: new Date(Date.now() + 86400_000) },
  });
  return raw;
}

/* ================================================================
   ۱) مدیر پیش‌فرض ناامن — حذف کامل
   ================================================================ */
describe("نصب اولیه بدون مدیر پیش‌فرض", () => {
  test("دیتابیس تازه هیچ مدیری ندارد و هیچ شماره/رمز پیش‌فرضی ساخته نمی‌شود", async () => {
    expect(await db.user.count()).toBe(0);
    const r = await bootstrapAdmin({ phone: STRONG_PHONE, password: STRONG_PASSWORD });
    expect(r.ok).toBe(true);
    expect(r.code).toBe("CREATED");

    /* هیچ مدیر پیش‌فرض (09129999999) ساخته نشد */
    expect(await db.user.findUnique({ where: { phone: "09129999999" } })).toBeNull();
    /* رمز پیش‌فرض شناخته‌شده کار نمی‌کند */
    const admin = await db.user.findUnique({ where: { phone: STRONG_PHONE } });
    expect(admin.role).toBe("admin");
    expect(await verifyPassword(admin.password, "admin1234")).toBe(false);
    expect(await verifyPassword(admin.password, STRONG_PASSWORD)).toBe(true);
  });

  test("رمزهای ضعیف/شناخته‌شده رد می‌شوند و حسابی ساخته نمی‌شود", async () => {
    const before = await db.user.count();
    for (const weak of ["admin1234", "password", "123456", "short1a", "abcdefghij"]) {
      const r = await bootstrapAdmin({ phone: "09120000099", password: weak });
      expect(r.ok).toBe(false);
      expect(r.code).toBe("WEAK_PASSWORD");
    }
    expect(await db.user.count()).toBe(before);
  });

  test("شماره نامعتبر رد می‌شود", async () => {
    expect((await bootstrapAdmin({ phone: "12345", password: STRONG_PASSWORD })).code).toBe("INVALID_PHONE");
    expect((await bootstrapAdmin({ phone: "", password: STRONG_PASSWORD })).code).toBe("INVALID_PHONE");
  });

  test("تکرار bootstrap روی همان مدیر → بدون تغییر (idempotent)", async () => {
    const r = await bootstrapAdmin({ phone: STRONG_PHONE, password: "OtherStrong1!x" });
    expect(r.ok).toBe(true);
    expect(r.code).toBe("ALREADY_ADMIN");
    /* رمز قبلی همچنان معتبر است — تغییری نکرد */
    const admin = await db.user.findUnique({ where: { phone: STRONG_PHONE } });
    expect(await verifyPassword(admin.password, STRONG_PASSWORD)).toBe(true);
  });

  test("جلوگیری از ارتقای ناخواسته کاربر عادی به مدیر", async () => {
    await makeUser("09121110000", "NormalPass1234");
    const r = await bootstrapAdmin({ phone: "09121110000", password: STRONG_PASSWORD });
    expect(r.ok).toBe(false);
    expect(r.code).toBe("PHONE_TAKEN");

    const user = await db.user.findUnique({ where: { phone: "09121110000" } });
    expect(user.role).toBe("user"); /* نقش دست‌نخورده */
    expect(await verifyPassword(user.password, "NormalPass1234")).toBe(true); /* رمز دست‌نخورده */
  });

  test("نقش کاربران و مدیران موجود بدون تغییر می‌ماند", async () => {
    const admins = await db.user.findMany({ where: { role: "admin" } });
    expect(admins.length).toBe(1);
    expect(admins[0].phone).toBe(STRONG_PHONE);
  });
});

/* ================================================================
   ۲) چرخش Refresh Token
   ================================================================ */
describe("Refresh Token Rotation — claim اتمیک", () => {
  test("چرخش موفق: توکن قبلی باطل، توکن جدید کار می‌کند", async () => {
    const userId = await makeUser("09122000001");
    const raw = await issueRawToken(userId);

    const first = await rotateRefreshToken({ rawToken: raw, userAgent: "ua-1" });
    expect(first.ok).toBe(true);
    expect((first as any).refreshToken.startsWith("dgr_")).toBe(true);

    /* توکن جدید قابل چرخش مجدد است */
    const second = await rotateRefreshToken({ rawToken: first.refreshToken, userAgent: "ua-1" });
    expect(second.ok).toBe(true);

    /* توکن اول دیگر قابل استفاده نیست */
    const replayOld = await rotateRefreshToken({ rawToken: raw, userAgent: "ua-1" });
    expect(replayOld.ok).toBe(false);
    expect(replayOld.code).toBe("TOKEN_ALREADY_USED");
  });

  test("توکن ناموجود/خراب → 400/401", async () => {
    expect((await rotateRefreshToken({ rawToken: "nope" })).status).toBe(400);
    expect((await rotateRefreshToken({ rawToken: "dgr_" + "f".repeat(64) })).status).toBe(401);
  });

  test("توکن منقضی → TOKEN_EXPIRED", async () => {
    const userId = await makeUser("09122000002");
    const raw = generateRefreshToken();
    await db.refreshToken.create({
      data: { userId, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() - 1000) },
    });
    const r = await rotateRefreshToken({ rawToken: raw });
    expect(r.ok).toBe(false);
    expect(r.code).toBe("TOKEN_EXPIRED");
  });

  test("مصرف مجدد توکن قدیمی (replay) → ابطال کل زنجیره + خروج اجباری", async () => {
    const userId = await makeUser("09122000003");
    const raw = await issueRawToken(userId);
    const otherSession = await issueRawToken(userId); /* نشست دیگر */

    const first = await rotateRefreshToken({ rawToken: raw });
    expect(first.ok).toBe(true);

    /* revocation را به ۵ دقیقه قبل ببریم (خارج پنجره همزمانی) */
    const stored = await db.refreshToken.findUnique({ where: { tokenHash: hashToken(raw) } });
    await db.refreshToken.update({
      where: { id: stored.id },
      data: { revokedAt: new Date(Date.now() - 5 * 60_000) },
    });

    const replay = await rotateRefreshToken({ rawToken: raw });
    expect(replay.ok).toBe(false);
    expect(replay.code).toBe("TOKEN_REUSE_DETECTED");

    /* همه نشست‌های فعال کاربر باطل شدند */
    const active = await db.refreshToken.findMany({ where: { userId, revokedAt: null } });
    expect(active.length).toBe(0);
    /* نشست دیگر هم دیگر قابل استفاده نیست (داخل پنجره همزمانی) */
    const otherResult = await rotateRefreshToken({ rawToken: otherSession });
    expect(otherResult.ok).toBe(false);
    expect(otherResult.status).toBe(401);
  });

  test("درخواست‌های همزمان: فقط یکی برنده؛ نشست دیگر کاربر زنده می‌ماند", async () => {
    const userId = await makeUser("09122000004");
    const raw = await issueRawToken(userId);
    const otherSession = await issueRawToken(userId);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => rotateRefreshToken({ rawToken: raw, userAgent: "concurrent" }))
    );
    const successes = results.filter((r: any) => r.ok);
    const alreadyUsed = results.filter((r: any) => !r.ok && r.code === "TOKEN_ALREADY_USED");

    expect(successes.length).toBe(1);
    expect(alreadyUsed.length).toBe(4);

    /* نشست دیگر کاربر بی‌دلیل از بین نرفت */
    const other = await db.refreshToken.findUnique({ where: { tokenHash: hashToken(otherSession) } });
    expect(other.revokedAt).toBeNull();
    const otherRotate = await rotateRefreshToken({ rawToken: otherSession });
    expect(otherRotate.ok).toBe(true);
  });

  test("کاربر بلاک‌شده → 403", async () => {
    const userId = await makeUser("09122000005");
    const raw = await issueRawToken(userId);
    await db.user.update({ where: { id: userId }, data: { blocked: true } });
    const r = await rotateRefreshToken({ rawToken: raw });
    expect(r.ok).toBe(false);
    expect(r.status).toBe(403);
  });

  test("revoke (خروج) idempotent است", async () => {
    const userId = await makeUser("09122000006");
    const raw = await issueRawToken(userId);
    expect(await revokeRefreshToken(raw)).toBe(true);
    expect(await revokeRefreshToken(raw)).toBe(true);
    /* توکن باطل‌شده دیگر قابل استفاده نیست (داخل پنجره همزمانی → 401) */
    const r = await rotateRefreshToken({ rawToken: raw });
    expect(r.ok).toBe(false);
    expect(r.status).toBe(401);
  });
});

/* ================================================================
   ۳) credentials درگاه در DB — رمزنگاری در سکون
   ================================================================ */
describe("تنظیمات درگاه — ذخیره/بازیابی امن", () => {
  test("ذخیره: فقط ciphertext در DB؛ plaintext وجود ندارد", async () => {
    await writeGatewayCredentials("mellat", {
      mode: "real",
      terminalId: "12345678",
      username: "mellat-user",
      password: "MellatP@ss1",
    });
    const row = await db.setting.findUnique({ where: { key: "payment:mellat" } });
    expect(row.value).toContain("enc:v1:");
    expect(row.value).not.toContain("mellat-user");
    expect(row.value).not.toContain("MellatP@ss1");
  });

  test("بازیابی: همان مقادیر برمی‌گردند (round-trip)", async () => {
    const creds = await readGatewayCredentials("mellat");
    expect(creds.terminalId).toBe("12345678");
    expect(creds.username).toBe("mellat-user");
    expect(creds.password).toBe("MellatP@ss1");
    expect(creds.mode).toBe("real");
  });

  test("فیلد خالی = حفظ مقدار قبلی (merge بدون از دست رفتن)", async () => {
    await writeGatewayCredentials("mellat", { mode: "real", password: "NewP@ss2" });
    const creds = await readGatewayCredentials("mellat");
    expect(creds.password).toBe("NewP@ss2");
    expect(creds.terminalId).toBe("12345678");
    expect(creds.username).toBe("mellat-user");
  });

  test("plaintext قدیمی: خوانده می‌شود و با lazy migration رمزنگاری می‌شود", async () => {
    await db.setting.upsert({
      where: { key: "payment:aqaypardakht" },
      update: { value: JSON.stringify({ mode: "real", apiKey: "legacy-plain-key" }) },
      create: { key: "payment:aqaypardakht", value: JSON.stringify({ mode: "real", apiKey: "legacy-plain-key" }) },
    });
    const creds = await readGatewayCredentials("aqaypardakht");
    expect(creds.apiKey).toBe("legacy-plain-key"); /* تنظیم از دست نمی‌رود */

    const row = await db.setting.findUnique({ where: { key: "payment:aqaypardakht" } });
    expect(row.value).toContain("enc:v1:");
    expect(row.value).not.toContain("legacy-plain-key");
  });

  test("اسکریپت مهاجرت idempotent است", async () => {
    const report = await migrateGatewayCredentials();
    expect(report.length).toBe(3);
    for (const r of report) expect(r.migrated.length).toBe(0); /* همه از قبل امن شدند */
  });

  test("درگاه نامعتبر رد می‌شود", async () => {
    let threw = false;
    try {
      await writeGatewayCredentials("zarinpal", { mode: "real", apiKey: "x" });
    } catch {
      threw = true;
    }
    expect(threw).toBe(true);
  });
});

/* ================================================================
   ۴) وب‌هوک — بلاک SSRF در زمان ارسال
   ================================================================ */
describe("تحویل وب‌هوک — SSRF Guard", () => {
  test("مقصد داخلی (127.0.0.1) قبل از اتصال بلاک و dead می‌شود", async () => {
    const ep = await db.webhookEndpoint.create({
      data: {
        name: "تست داخلی",
        url: "http://127.0.0.1:9/hook",
        secret: "whsec_test",
        events: "order.placed",
        active: true,
      },
    });
    const delivery = await db.webhookDelivery.create({
      data: { endpointId: ep.id, event: "order.placed", payload: "{}", status: "queued" },
    });

    const result = await deliverWebhook(delivery.id);
    expect(result.ok).toBe(false);
    expect(result.ssrfBlocked).toBe(true);

    const stored = await db.webhookDelivery.findUnique({ where: { id: delivery.id } });
    expect(stored.status).toBe("failed");
    expect(stored.error).toContain("SSRF_BLOCKED");
    expect(stored.nextRetryAt).toBeNull(); /* retry نمی‌شود */
  });

  test("مقصد metadata (169.254.169.254) هم بلاک می‌شود", async () => {
    const ep = await db.webhookEndpoint.create({
      data: {
        name: "metadata",
        url: "http://169.254.169.254/latest/meta-data/",
        secret: "whsec_test",
        events: "order.placed",
        active: true,
      },
    });
    const delivery = await db.webhookDelivery.create({
      data: { endpointId: ep.id, event: "order.placed", payload: "{}", status: "queued" },
    });
    const result = await deliverWebhook(delivery.id);
    expect(result.ssrfBlocked).toBe(true);
  });
});
