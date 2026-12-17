/**
 * مدیر آزمایشی برای اسکریپت‌های تست (فقط محیط غیر production)
 * ----------------------------------------------------------------
 * هیچ رمز ثابتی وجود ندارد: هر اجرا یک رمز تصادفی می‌سازد و
 * حساب مدیر آزمایشی را با آن به‌روزرسانی می‌کند (upsert).
 * برای دسترسی پایدار، TEST_ADMIN_PASSWORD را در .env محلی تنظیم کنید.
 *
 * ⚠️ این ماژول در production با خطا متوقف می‌شود — ابزار تست است.
 */
import crypto from "crypto";
import { db } from "../../src/lib/db";
import { hashPassword } from "../../src/lib/password";

export const TEST_ADMIN_PHONE = process.env.TEST_ADMIN_PHONE || "09120000001";

export interface TestAdminCredentials {
  phone: string;
  password: string;
}

export async function ensureTestAdmin(): Promise<TestAdminCredentials> {
  if (process.env.NODE_ENV === "production") {
    throw new Error("ensureTestAdmin فقط در محیط غیر production مجاز است");
  }
  const password =
    process.env.TEST_ADMIN_PASSWORD ||
    `${crypto.randomBytes(10).toString("hex")}!A7`;

  const passwordHash = await hashPassword(password);
  await db.user.upsert({
    where: { phone: TEST_ADMIN_PHONE },
    update: { password: passwordHash, role: "admin", blocked: false },
    create: {
      phone: TEST_ADMIN_PHONE,
      password: passwordHash,
      name: "مدیر آزمایشی (تست)",
      role: "admin",
    },
  });
  return { phone: TEST_ADMIN_PHONE, password };
}

/** شناسه مدیر آزمایشی (بدون نیاز به رمز) */
export async function testAdminId(): Promise<string | null> {
  const admin = await db.user.findUnique({ where: { phone: TEST_ADMIN_PHONE } });
  return admin?.id || null;
}
