/* ================================================================
   Next.js Instrumentation — اجرا یک‌بار در بوت سرور (قبل از هر route)

   ⚠️ امنیت (Phase 0) — Fail-Fast Startup:
   ۱) بارگذاری .env (برای runtime استندالون که آن را خودکار نمی‌خواند)
   ۲) اعتبارسنجی Secretهای الزامی:
      - JWT_SECRET (حداقل ۳۲ کاراکتر) — نبودنش = سرور بالا نمی‌آید
      - WS_INTERNAL_SECRET (حداقل ۱۶ کاراکتر) — محافظت API داخلی realtime
   هیچ Secret پیش‌فرضی در کد وجود ندارد.
   ================================================================ */

export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // ۱) بارگذاری .env از مسیرهای رایج (فقط کلیدهای غایب را پر می‌کند)
    try {
      const { loadProjectEnv } = await import("@/lib/env");
      loadProjectEnv();
    } catch {
      /* در محیط‌های بدون فایل سیستم — ادامه بده */
    }

    // ۲) اعتبارسنجی Secretهای الزامی — نبودن = توقف بوت
    const problems: string[] = [];
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret) {
      problems.push("JWT_SECRET is required — با دستور «openssl rand -hex 32» بسازید و در .env قرار دهید");
    } else if (jwtSecret.length < 32) {
      problems.push(`JWT_SECRET باید حداقل ۳۲ کاراکتر باشد (الان ${jwtSecret.length} کاراکتر است)`);
    }
    if (!process.env.WS_INTERNAL_SECRET) {
      problems.push("WS_INTERNAL_SECRET is required — با دستور «openssl rand -hex 24» بسازید و در .env قرار دهید");
    }
    /* فاز ۷ — کلید رمزنگاری مستقل در Production اجباری است:
       JWT_SECRET دیگر جایگزین دائمی کلید رمزنگاری نیست */
    if (process.env.NODE_ENV === "production") {
      const encKey = (process.env.ENCRYPTION_KEY || "").trim();
      if (!encKey) {
        problems.push(
          "ENCRYPTION_KEY is required در Production — کلید مستقل رمزنگاری credentials درگاه‌ها " +
            "(openssl rand -hex 32). نصب‌های قدیمی: ENCRYPTION_KEY جدید را تنظیم و «bun scripts/migrate-secrets.ts» " +
            "را اجرا کنید تا داده‌های رمزشده با کلید مشتق JWT_SECRET حفظ و منتقل شوند (مستند: docs/BACKUP.md)",
        );
      } else {
        try {
          const { encryptionKeyDiagnostics } = await import("@/lib/crypto/secretBox");
          const diag = encryptionKeyDiagnostics();
          if (!diag.ok) problems.push(`ENCRYPTION_KEY نامعتبر است: ${diag.message}`);
        } catch (e: any) {
          problems.push(`ENCRYPTION_KEY نامعتبر است: ${String(e?.message || e).split("\n")[0]}`);
        }
      }
    }
    if (problems.length > 0) {
      console.error(
        "\n" +
        "╔══════════════════════════════════════════════════════════════╗\n" +
        "║  ⛔ راه‌اندازی سرور متوقف شد — متغیرهای محیطی امنیتی ناقص‌اند  ║\n" +
        "╚══════════════════════════════════════════════════════════════╝\n" +
        problems.map((p) => `  • ${p}`).join("\n") +
        "\n  مثال فایل .env:\n" +
        "    JWT_SECRET=<خروجی openssl rand -hex 32>\n" +
        "    WS_INTERNAL_SECRET=<خروجی openssl rand -hex 24>\n"
      );
      // خروج سخت — سرور بدون Secret هرگز سرویس نمی‌دهد
      process.exit(1);
    }

    // ۳) حالت WAL برای SQLite — خواندن‌ها نویسنده را مسدود نمی‌کنند (Phase 2)
    //    (تنظیم یک‌بار در سطح فایل DB؛ برای تراکنش‌های همزمان سفارش‌ها حیاتی است)
    try {
      const { db } = await import("@/lib/db");
      await db.$queryRawUnsafe("PRAGMA journal_mode=WAL;");
    } catch {
      /* در محیط PG یا بدون دسترسی — ادامه بده */
    }

    // ۴) زمان‌بند کرون (پلاگین بهینه‌سازی)
    const { startScheduler } = await import("@/lib/cron");
    startScheduler();
  }
}

/* ================================================================
   Phase 7.4 — onRequestError (Next.js 16)
   هر خطای مدیریت‌نشده در هر Route/صفحه، ساختاریافته لاگ می‌شود:
   { event:"next_error", route, method, path, error:{message,stack} }
   (مکمل withApi — آن یکی درخواست‌های عادی را لاگ می‌کند،
    این یکی هر خطای نفوذی به لایه Next را)
   ================================================================ */
export async function onRequestError(
  err: unknown,
  request: { path: string; method: string; headers: Record<string, string | undefined> },
  context: { routePath?: string; routeType?: string } = {}
) {
  const { structLog, errorInfo } = await import("@/lib/logger");
  const info = errorInfo(err);
  structLog("error", "next_error", {
    route: context.routePath || request.path,
    method: request.method,
    status: 500,
    path: request.path,
    routeType: context.routeType,
    error: info,
  });
}
