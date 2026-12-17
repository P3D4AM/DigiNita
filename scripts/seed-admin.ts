/**
 * ساخت مدیر فروشگاه — بدون هیچ مقدار پیش‌فرض
 * ----------------------------------------------------------------
 * اجرا (مقادیر از Secret/محیط خوانده می‌شوند، هرگز در کد نیستند):
 *
 *   ADMIN_PHONE=09121234567 \
 *   ADMIN_PASSWORD='<رمز قوی حداقل ۱۰ کاراکتر>' \
 *   bun scripts/seed-admin.ts
 *
 * یا با Docker Secret:
 *   ADMIN_PHONE_FILE=/run/secrets/admin_phone \
 *   ADMIN_PASSWORD_FILE=/run/secrets/admin_password \
 *   bun scripts/seed-admin.ts
 *
 * رفتار:
 *  • شماره تلفن/رمز نامعتبر یا ضعیف → خروج با خطا (بدون ساخت حساب)
 *  • اگر شماره تاحد ثبت شده باشد → هیچ تغییری در نقش/رمز آن کاربر
 *    داده نمی‌شود (جلوگیری از ارتقای ناخواسته به مدیر)
 *  • رمز عبور هرگز لاگ نمی‌شود
 */
import { readFileSync, existsSync } from "fs";
import { loadProjectEnv } from "../src/lib/env";
import { bootstrapAdmin } from "../src/lib/adminBootstrap";
import { db } from "../src/lib/db";

loadProjectEnv();

/** خواندن مقدار از env یا Docker Secret (فایل) — بدون fallback پیش‌فرض */
function readSecret(name: string): string | undefined {
  const direct = process.env[name];
  if (typeof direct === "string" && direct.trim()) return direct.trim();

  const fileVar = process.env[`${name}_FILE`];
  if (typeof fileVar === "string" && fileVar.trim()) {
    const file = fileVar.trim();
    if (!existsSync(file)) {
      console.error(`[seed-admin] فایل Secret «${file}» پیدا نشد`);
      process.exit(1);
    }
    const value = readFileSync(file, "utf8").trim();
    if (value) return value;
  }
  return undefined;
}

async function main() {
  const phone = readSecret("ADMIN_PHONE");
  const password = readSecret("ADMIN_PASSWORD");

  if (!phone || !password) {
    console.error(
      "[seed-admin] ADMIN_PHONE و ADMIN_PASSWORD الزامی هستند.\n" +
        "  الگو: ADMIN_PHONE=09121234567 ADMIN_PASSWORD='<رمز قوی>' bun scripts/seed-admin.ts\n" +
        "  یا ADMIN_PHONE_FILE / ADMIN_PASSWORD_FILE (Docker Secret).\n" +
        "  هیچ رمز پیش‌فرضی وجود ندارد — مقدار را از Secret Manager تأمین کنید."
    );
    process.exit(1);
  }

  const result = await bootstrapAdmin({ phone, password });
  console.log(`[seed-admin] ${result.code}: ${result.message}`);
  if (!result.ok) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error("[seed-admin] خطا:", e instanceof Error ? e.message : e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
