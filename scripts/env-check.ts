/* ================================================================
   Phase 7.1 — بررسی آمادگی محیط production
   اجرا:  bun scripts/env-check.ts          (حالت فعلی)
          NODE_ENV=production bun scripts/env-check.ts  (شبیه‌سازی prod)

   خروجی: فهرست ERROR (باید حل شوند) و WARN (بهتر است حل شوند)
   کد خروج: 0 = آماده | 1 = خطای بازدارنده موجود است
   ================================================================ */
import { loadProjectEnv } from "../src/lib/env";

loadProjectEnv();

const isProd = process.env.NODE_ENV === "production";
const errors: string[] = [];
const warns: string[] = [];
const oks: string[] = [];

function req(name: string, why: string, check?: (v: string) => boolean) {
  const v = (process.env[name] || "").trim();
  if (!v) {
    errors.push(`${name} تنظیم نشده است — ${why}`);
    return;
  }
  if (check && !check(v)) {
    errors.push(`${name} مقدار نامعتبر دارد — ${why}`);
    return;
  }
  oks.push(`${name} ✓`);
}

function warnIf(cond: boolean, msg: string) {
  if (cond) warns.push(msg);
}

const hex32 = (v: string) => v.length >= 32;
const hex16 = (v: string) => v.length >= 16;

console.log("═══════════════════════════════════════════════");
console.log(` بررسی محیط دیجی‌استور  (${isProd ? "production" : "development"})`);
console.log("═══════════════════════════════════════════════\n");

/* ---------- اجباری ---------- */
req("JWT_SECRET", "امضای توکن‌ها — openssl rand -hex 32", hex32);
req("WS_INTERNAL_SECRET", "محافظت API داخلی realtime — openssl rand -hex 24", hex16);
req("DATABASE_URL", "اتصال دیتابیس (SQLite file:... یا postgresql://...)");

if (isProd) {
  /* ---------- فقط production ---------- */

  // دیتابیس: SQLite در production توصیه نمی‌شود
  if ((process.env.DATABASE_URL || "").startsWith("file:")) {
    warns.push("DATABASE_URL روی SQLite است — برای بار واقعی PostgreSQL توصیه می‌شود (prisma-pg/schema.prisma + bun run db:migrate)");
  }

  // Redis برای rate-limit توزیع‌شده
  if (!process.env.REDIS_URL) {
    warns.push("REDIS_URL تنظیم نشده — rate-limit درون‌پروسه‌ای است (با چند instance کار نمی‌کند)");
  }

  // رمزنگاری مستقل رازها
  if (!process.env.ENCRYPTION_KEY) {
    if (process.env.NODE_ENV === "production") {
      errors.push("ENCRYPTION_KEY در Production اجباری و مستقل است (openssl rand -hex 32) — JWT_SECRET جایگزین دائمی نیست؛ برای مهاجرت داده‌های قدیمی: bun scripts/migrate-secrets.ts");
    } else {
      warns.push("ENCRYPTION_KEY تنظیم نشده — در dev از JWT_SECRET مشتق می‌شود؛ پیش از Production کلید مستقل + migrate-secrets");
    }
  }
  if (process.env.ENCRYPTION_KEY && process.env.ENCRYPTION_KEY.trim().length < 32) {
    errors.push("ENCRYPTION_KEY باید حداقل ۳۲ کاراکتر باشد (openssl rand -hex 32)");
  }

  // سطح‌های فقط-توسعه
  if ((process.env.INSTALL_ENABLED || "").toLowerCase() === "true") {
    warns.push("INSTALL_ENABLED=true — ویزارد نصب /install در production باز است!");
  }
  if ((process.env.DEV_API_ENABLED || "").toLowerCase() === "true") {
    warns.push("DEV_API_ENABLED=true — APIهای توسعه /api/dev/* در production باز است!");
  }
  if ((process.env.SIMULATE_PAYMENTS || "").toLowerCase() !== "false") {
    warns.push("SIMULATE_PAYMENTS=false توصیه می‌شود — صفحه بانک شبیه‌سازی برای دمو است");
  }

  // پروکسی مطمئن
  if (!process.env.TRUSTED_PROXIES) {
    warns.push("TRUSTED_PROXIES تنظیم نشده — IP واقعی کاربران پشت Nginx/CDN شناسایی نمی‌شود (rate-limit روی IP پروکسی)");
  }

  // درگاه‌های واقعی
  const anyGateway =
    process.env.SADERAT_TERMINAL_ID ||
    process.env.MELLAT_TERMINAL_ID ||
    process.env.AQAYPARDAKHT_API_KEY;
  if (!anyGateway) {
    warns.push("هیچ درگاه پرداخت واقعی تنظیم نشده — پرداخت آنلاین در حالت simulated می‌ماند");
  }

  // آدرس سایت
  if (!process.env.NEXT_PUBLIC_SITE_URL) {
    warns.push("NEXT_PUBLIC_SITE_URL تنظیم نشده — canonical/sitemap روی دامنه پیش‌فرض می‌ماند");
  }
}

/* ---------- گزارش ---------- */
console.log("── اجباری ──");
for (const e of errors) console.log(`  ✗ ${e}`);
for (const o of oks) console.log(`  ${o}`);
if (warns.length) {
  console.log("\n── هشدارها ──");
  for (const w of warns) console.log(`  ⚠ ${w}`);
}
console.log(
  `\nنتیجه: ${errors.length ? `⛔ ${errors.length} خطای بازدارنده` : warns.length ? `⚠ آماده با ${warns.length} هشدار` : "✅ کاملاً آماده"}`
);
process.exit(errors.length ? 1 : 0);
