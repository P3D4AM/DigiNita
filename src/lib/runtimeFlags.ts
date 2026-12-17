/* ================================================================
   Phase 7 — Production Hardening :: پرچم‌های زمان اجرا

   همه «سطح‌های فقط-توسعه» از این یک نقطه مرکزی گارد می‌شوند:
     - /install (ویزارد نصب)          → 404 در production
     - /api/dev/* (API توسعه)          → 404 در production
     - /api/payments/simulate (بانک شبیه‌سازی) → kill-switch

   قانون: پیش‌فرضِ مطمئن (fail-closed)
     • در production همه غیرفعال‌اند مگر صریحاً با env فعال شوند.
     • در development همه فعال‌اند مگر صریحاً با env خاموش شوند.
   ================================================================ */

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

function flag(name: string, defaultValue: boolean): boolean {
  const raw = (process.env[name] || "").trim().toLowerCase();
  if (raw === "") return defaultValue;
  return raw === "1" || raw === "true" || raw === "yes" || raw === "on";
}

/**
 * 7.2 — ویزارد نصب /install
 * production: فقط با INSTALL_ENABLED=true باز می‌شود (پیش‌فرض 404)
 * development: با INSTALL_ENABLED=false بسته می‌شود
 */
export function installWizardEnabled(): boolean {
  return flag("INSTALL_ENABLED", !isProduction());
}

/**
 * 7.3 — APIهای توسعه /api/dev/*
 * production: فقط با DEV_API_ENABLED=true باز می‌شود (پیش‌فرض 404)
 * development: با DEV_API_ENABLED=false بسته می‌شود
 */
export function devApiEnabled(): boolean {
  return flag("DEV_API_ENABLED", !isProduction());
}

/**
 * بانک شبیه‌سازی‌شده /api/payments/simulate
 * سندباکس/دمو به آن نیاز دارد؛ اما برای استقرار واقعی با درگاه‌های
 * واقعی باید با SIMULATE_PAYMENTS=false کاملاً بسته شود.
 * (درگاه real از قبل simulate را نمی‌پذیرد — این kill-switch کلی است)
 */
export function simulatePaymentsEnabled(): boolean {
  return flag("SIMULATE_PAYMENTS", true);
}
