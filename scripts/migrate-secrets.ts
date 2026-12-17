/**
 * مهاجرت امنیتی (Idempotent):
 *  1) API Keyهای plaintext → SHA-256 هش + keyPrefix (6.1)
 *  2) Webhook Secretهای plaintext → AES-256-GCM رمزنگاری‌شده (6.5)
 *  3) credentials درگاه‌های پرداخت (payment:*) → AES-256-GCM (فاز امنیتی)
 *
 * اجرا: bunx tsx scripts/migrate-secrets.ts  (یا npx tsx)
 * امن: رکوردهای قبلاً مهاجرت‌شده را دست نمی‌زند.
 */
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

import fs from "fs";
if (!process.env.JWT_SECRET && fs.existsSync(".env")) {
  const m = fs.readFileSync(".env", "utf8").match(/^JWT_SECRET=(.+)$/m);
  if (m) process.env.JWT_SECRET = m[1].trim();
}

const db = new PrismaClient();

/* --- SecretBox محلی (همان منطق lib) --- */
const PREFIX = "enc:v1:";
function deriveKey(): Buffer {
  const explicit = process.env.ENCRYPTION_KEY;
  if (explicit && explicit.length >= 32) {
    return crypto.createHash("sha256").update(explicit).digest();
  }
  const jwtSecret = process.env.JWT_SECRET || "";
  if (!jwtSecret) throw new Error("JWT_SECRET یا ENCRYPTION_KEY لازم است");
  const derived = crypto.hkdfSync("sha256", jwtSecret, "digistore-salt-v1", "digistore:secretbox:v1", 32);
  return Buffer.from(derived as unknown as Uint8Array);
}
function isEncrypted(v: string) {
  return typeof v === "string" && v.startsWith(PREFIX);
}
function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", deriveKey(), iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64")}:${tag.toString("base64")}:${ct.toString("base64")}`;
}
function sha256(s: string) {
  return crypto.createHash("sha256").update(s.trim()).digest("hex");
}

async function main() {
  if (!process.env.JWT_SECRET) {
    console.error("❌ JWT_SECRET یافت نشد — .env را بارگذاری کنید (bunx dotenv …)");
    process.exit(1);
  }

  /* ===== 1) API Keys ===== */
  const keys = await db.apiKey.findMany();
  let migratedKeys = 0;
  for (const k of keys) {
    /* هش hex ۶۴ نویسه = قبلاً مهاجرت‌شده */
    const isHash = /^[a-f0-9]{64}$/.test(k.key);
    if (isHash) continue;
    await db.apiKey.update({
      where: { id: k.id },
      data: { key: sha256(k.key), keyPrefix: k.key.slice(0, 10) },
    });
    migratedKeys++;
    console.log(`🔑 هش شد: ${k.name} (${k.key.slice(0, 10)}…)`);
  }
  console.log(`— API Keys: ${migratedKeys} مهاجرت، ${keys.length - migratedKeys} از قبل امن`);

  /* ===== 2) Webhook Secrets ===== */
  const endpoints = await db.webhookEndpoint.findMany();
  let migratedSecrets = 0;
  for (const ep of endpoints) {
    if (isEncrypted(ep.secret)) continue;
    await db.webhookEndpoint.update({
      where: { id: ep.id },
      data: { secret: encryptSecret(ep.secret) },
    });
    migratedSecrets++;
    console.log(`🔐 رمزنگاری شد: ${ep.name}`);
  }
  console.log(`— Webhook Secrets: ${migratedSecrets} مهاجرت، ${endpoints.length - migratedSecrets} از قبل رمزنگاری‌شده`);

  /* ===== 3) credentials درگاه‌های پرداخت ===== */
  const { migrateGatewayCredentials } = await import("../src/lib/payments/credentials");
  const paymentReport = await migrateGatewayCredentials();
  const migratedPayments = paymentReport.filter((r) => r.migrated.length > 0);
  for (const r of migratedPayments) {
    console.log(`💳 رمزنگاری شد: درگاه ${r.id} (${r.migrated.join(",")})`);
  }
  console.log(
    `— Payment Credentials: ${migratedPayments.length} درگاه مهاجرت، ${paymentReport.length - migratedPayments.length} از قبل رمزنگاری‌شده/بدون تنظیم`
  );

  /* گزارش */
  const plaintextKeys = (await db.apiKey.findMany()).filter((k) => !/^[a-f0-9]{64}$/.test(k.key)).length;
  const plaintextSecrets = (await db.webhookEndpoint.findMany()).filter((ep) => !isEncrypted(ep.secret)).length;
  /* پس از مهاجرت، وضعیت «فعلی» را دوباره می‌خوانیم (نه فهرست مهاجرت‌شده‌ها) */
  const { parseCredentials } = await import("../src/lib/payments/credentials");
  let plaintextPayments = 0;
  for (const gid of ["saderat", "mellat", "aqaypardakht"]) {
    const row = await db.setting.findUnique({ where: { key: `payment:${gid}` } });
    if (!row) continue;
    plaintextPayments += parseCredentials(row.value).legacyFields.length;
  }
  if (plaintextKeys === 0 && plaintextSecrets === 0 && plaintextPayments === 0) {
    console.log("✅ همه رازها امن شدند — plaintext در DB وجود ندارد");
  } else {
    console.error(`⚠️ ${plaintextKeys} کلید و ${plaintextSecrets} راز و ${plaintextPayments} credential درگاه هنوز plaintext هستند!`);
    process.exit(1);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
