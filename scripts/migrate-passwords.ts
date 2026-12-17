import { db } from "../src/lib/db";
import { hashPassword, isPasswordHash } from "../src/lib/password";

/* ================================================================
   Migration رمزهای عبور — Phase 0.4
   همه رمزهای plaintext باقی‌مانده را یک‌باره به Argon2id تبدیل می‌کند.
   (مکمل «مهاجرت تنبل» در login — این اسکریپت بدون نیاز به ورود
    کاربران، کل دیتابیس را پاکسازی می‌کند.)

   اجرا:  bun run scripts/migrate-passwords.ts
   خروجی: گزارش تعداد hash شده / از قبل hash شده / خطا
   امنیت: هیچ رمزی لاگ نمی‌شود.
   ================================================================ */

async function main() {
  const users = await db.user.findMany({ select: { id: true, phone: true, password: true } });
  let hashed = 0;
  let alreadyHashed = 0;
  const errors: string[] = [];

  for (const u of users) {
    if (isPasswordHash(u.password)) {
      alreadyHashed++;
      continue;
    }
    try {
      const passwordHash = await hashPassword(u.password);
      await db.user.update({ where: { id: u.id }, data: { password: passwordHash } });
      hashed++;
    } catch (e: any) {
      errors.push(`${u.phone}: ${e?.message || e}`);
    }
  }

  console.log("──────────────────────────────────────");
  console.log("Migration رمزهای عبور (Argon2id) تمام شد");
  console.log(`  کل کاربران:        ${users.length}`);
  console.log(`  plaintext → hash:  ${hashed}`);
  console.log(`  از قبل hash شده:   ${alreadyHashed}`);
  if (errors.length) {
    console.log(`  خطا:               ${errors.length}`);
    errors.forEach((e) => console.log(`    • ${e}`));
    process.exitCode = 1;
  } else {
    console.log("  ✅ هیچ رمز plaintext در دیتابیس باقی نمانده");
  }
  console.log("──────────────────────────────────────");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
