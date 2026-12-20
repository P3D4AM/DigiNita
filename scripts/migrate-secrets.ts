/**
 * مهاجرت امنیتی (Idempotent) — نسخه فاز ۷ (کلید مستقل + چرخش):
 *  1) API Keyهای plaintext → SHA-256 هش + keyPrefix (6.1)
 *  2) Webhook Secretها → AES-256-GCM با ENCRYPTION_KEY؛ رازهای
 *     رمزشده با «کلید قبلی» (JWT-derived / ENCRYPTION_KEY_OLD) به
 *     کلید فعلی «چرخش» می‌شوند — بدون از دست رفتن داده
 *  3) credentials درگاه‌های پرداخت (payment:*) → همان الگو
 *
 * مسیر ارتقای نصب‌های قدیمی (بدون ENCRYPTION_KEY قبلی):
 *   ENCRYPTION_KEY=<کلید جدید openssl rand -hex 32> + JWT_SECRET=<قبلی>
 *   → این اسکریپت رازهای قدیمی را با فال‌بک JWT می‌خواند و با کلید
 *     جدید بازنویسی می‌کند. تکرارش بی‌ضرر (idempotent) است.
 *
 * اجرا: bun scripts/migrate-secrets.ts
 * امن: رکوردهای قبلاً مهاجرت‌شده/به‌روز را دست نمی‌زند؛ راز بازنشدنی
 * دست‌نخورده می‌ماند و گزارش می‌شود (plaintext بازنویسی نمی‌شود).
 */
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

import fs from "fs";
/* بارگذاری .env برای کلیدها (فقط مقادیر غایب) */
if (fs.existsSync(".env")) {
  for (const key of ["JWT_SECRET", "ENCRYPTION_KEY", "ENCRYPTION_KEY_OLD"]) {
    if (!process.env[key]) {
      const m = fs.readFileSync(".env", "utf8").match(new RegExp(`^${key}=(.+)$`, "m"));
      if (m) process.env[key] = m[1].trim();
    }
  }
}

const db = new PrismaClient();

/* --- SecretBox — همان پیاده‌سازی lib (یک منبع حقیقت) --- */
const { encryptSecret, isEncrypted, rotateSecret, encryptionKeyDiagnostics } = await import("../src/lib/crypto/secretBox");
function sha256(s: string) {
  return crypto.createHash("sha256").update(s.trim()).digest("hex");
}

async function main() {
  const diag = encryptionKeyDiagnostics();
  console.log(`— وضعیت کلید: ${diag.message}`);
  if (!process.env.ENCRYPTION_KEY) {
    console.error(
      "❌ ENCRYPTION_KEY تنظیم نشده — این مهاجرت برای «انتقال به کلید مستقل» است؛\n" +
        "   ENCRYPTION_KEY=<openssl rand -hex 32> را در .env قرار دهید و دوباره اجرا کنید.\n" +
        "   (JWT_SECRET قدیمی برای خواندن رازهای legacy کنارش بماند)",
    );
    process.exit(1);
  }
  if (!process.env.JWT_SECRET && !process.env.ENCRYPTION_KEY_OLD) {
    console.warn(
      "⚠ نه JWT_SECRET و نه ENCRYPTION_KEY_OLD تنظیم نیست — رازهای رمزشدهٔ «قدیمی» " +
        "قابل خواندن برای چرخش نخواهند بود (دست‌نخورده می‌مانند و گزارش می‌شوند)",
    );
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

  /* ===== 2) Webhook Secrets — plaintext رمزنگاری + چرخش کلید ===== */
  const endpoints = await db.webhookEndpoint.findMany();
  let migratedSecrets = 0;
  let rotatedSecrets = 0;
  for (const ep of endpoints) {
    if (!isEncrypted(ep.secret)) {
      await db.webhookEndpoint.update({
        where: { id: ep.id },
        data: { secret: encryptSecret(ep.secret) },
      });
      migratedSecrets++;
      console.log(`🔐 رمزنگاری شد: ${ep.name}`);
      continue;
    }
    /* رمزشده با کلید قبلی → چرخش به کلید فعلی (بدون افشا) */
    const rotated = rotateSecret(ep.secret);
    if (rotated !== null) {
      await db.webhookEndpoint.update({
        where: { id: ep.id },
        data: { secret: rotated },
      });
      rotatedSecrets++;
      console.log(`🔄 چرخش کلید شد: ${ep.name}`);
    }
  }
  console.log(
    `— Webhook Secrets: ${migratedSecrets} رمزنگاری، ${rotatedSecrets} چرخش کلید، ${endpoints.length - migratedSecrets - rotatedSecrets} بدون تغییر`,
  );

  /* ===== 3) credentials درگاه‌های پرداخت — plaintext + چرخش ===== */
  const { migrateGatewayCredentials, writeGatewayCredentials, parseCredentials, gatewaySettingKey } = await import(
    "../src/lib/payments/credentials"
  );
  const paymentReport = await migrateGatewayCredentials();
  const migratedPayments = paymentReport.filter((r) => r.migrated.length > 0);
  for (const r of migratedPayments) {
    console.log(`💳 رمزنگاری شد: درگاه ${r.id} (${r.migrated.join(",")})`);
  }
  /* چرخش: credentials رمزشده با کلید قبلی → بازنویسی با کلید فعلی */
  const GATEWAY_IDS = ["saderat", "mellat", "aqaypardakht"] as const;
  let rotatedGateways = 0;
  for (const gid of GATEWAY_IDS) {
    const row = await db.setting.findUnique({ where: { key: gatewaySettingKey(gid) } });
    if (!row || !row.value.includes("enc:v1:")) continue;
    /* آیا همه مقادیر با کلید فعلی تازه‌اند؟ rotateSecret تک‌مقداری است؛
       اگر «هر» فیلد چرخش لازم داشت کل رکورد بازنویسی می‌شود */
    const { creds } = parseCredentials(row.value);
    void creds;
    /* بازنویسی امن: writeGatewayCredentials همه فیلدهای merge شده را با
       کلید «فعلی» رمزنگاری می‌کند؛ فیلد بازنشدنی ciphertext قبلی حفظ می‌شود */
    const fresh = parseCredentials(row.value).creds;
    await writeGatewayCredentials(gid, fresh, { keepMode: true });
    rotatedGateways++;
    console.log(`🔄 چرخش کلید: درگاه ${gid}`);
  }
  console.log(
    `— Payment Credentials: ${migratedPayments.length} درگاه مهاجرت، ${rotatedGateways} چرخش کلید، ${paymentReport.length - migratedPayments.length} بدون تغییر/بدون تنظیم`,
  );

  /* گزارش */
  const plaintextKeys = (await db.apiKey.findMany()).filter((k) => !/^[a-f0-9]{64}$/.test(k.key)).length;
  const plaintextSecrets = (await db.webhookEndpoint.findMany()).filter((ep) => !isEncrypted(ep.secret)).length;
  /* پس از مهاجرت، وضعیت «فعلی» را دوباره می‌خوانیم (نه فهرست مهاجرت‌شده‌ها) */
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
