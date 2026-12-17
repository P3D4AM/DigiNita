import crypto from "crypto";
import { db } from "@/lib/db";
import { hashPassword } from "@/lib/password";

/* ================================================================
   ساخت حساب مدیر — فرایند کنترل‌شده و بدون رمز پیش‌فرض
   ----------------------------------------------------------------
   اصول:
   • هیچ شماره تلفن یا رمز پیش‌فرضی در کد وجود ندارد؛ مقادیر فقط
     از فراخواننده (env / Docker Secret / ویزارد نصب) می‌آیند.
   • هرگز حساب موجودی صرفاً به دلیل یکسان بودن شماره تلفن به
     مدیر ارتقا نمی‌یابد (جلوگیری از privilege escalation).
   • رمز عبور هرگز لاگ نمی‌شود و در پیام خطا بازتاب داده نمی‌شود.
   • رمزهای رایج/ضعیف رد می‌شوند.
   ================================================================ */

export const ADMIN_PASSWORD_MIN_LENGTH = 10;

export interface BootstrapAdminInput {
  phone: string;
  password: string;
  name?: string;
}

export type BootstrapAdminCode =
  | "CREATED"
  | "ALREADY_ADMIN"
  | "PHONE_TAKEN"
  | "INVALID_PHONE"
  | "WEAK_PASSWORD";

export interface BootstrapAdminResult {
  ok: boolean;
  code: BootstrapAdminCode;
  message: string;
}

/** شماره موبایل ایران معتبر (۰۹ + ۹ رقم) */
export function isValidAdminPhone(phone: string | null | undefined): boolean {
  return typeof phone === "string" && /^09\d{9}$/.test(phone.trim());
}

/** رمزهای کاملاً شناخته‌شده — هیچ‌وقت قابل قبول نیستند */
const DENYLIST = new Set([
  "admin1234",
  "admin",
  "password",
  "password1",
  "password123",
  "123456",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty",
  "qwerty123",
  "letmein",
  "welcome",
  "111111",
  "000000",
  "digistore1404",
  "digi@store1404",
]);

/**
 * سیاست رمز مدیر: حداقل ۱۰ کاراکتر، حداقل یک حرف و یک رقم،
 * و نه در فهرست رمزهای شناخته‌شده.
 * خروجی: پیام خطا یا null در صورت معتبر بودن.
 */
export function validateAdminPassword(password: string | null | undefined): string | null {
  const pw = password ?? "";
  if (pw.length < ADMIN_PASSWORD_MIN_LENGTH) {
    return `رمز عبور مدیر باید حداقل ${ADMIN_PASSWORD_MIN_LENGTH} کاراکتر باشد`;
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(pw)) {
    return "رمز عبور مدیر باید حداقل یک حرف داشته باشد";
  }
  if (!/[0-9]/.test(pw)) {
    return "رمز عبور مدیر باید حداقل یک رقم داشته باشد";
  }
  if (/^(.)\1+$/.test(pw)) {
    return "رمز عبور مدیر نباید از تکرار یک کاراکتر ساخته شود";
  }
  if (DENYLIST.has(pw.toLowerCase())) {
    return "این رمز عبور در فهرست رمزهای رایج است — رمز قوی‌تری انتخاب کنید";
  }
  return null;
}

/**
 * ساخت مدیر فروشگاه به‌صورت امن:
 *  - شماره/رمز معتبر الزامی است
 *  - اگر شماره تلفن قبلاً ثبت شده باشد، هیچ تغییری در نقش یا رمز
 *    آن کاربر داده نمی‌شود (حتی اگر «user» باشد) → پیام خطا
 *  - اگر همین شماره قبلاً مدیر باشد، عملیات موفق و بدون تغییر است
 */
export async function bootstrapAdmin(input: BootstrapAdminInput): Promise<BootstrapAdminResult> {
  const phone = (input?.phone || "").trim();
  const password = input?.password || "";

  if (!isValidAdminPhone(phone)) {
    return {
      ok: false,
      code: "INVALID_PHONE",
      message: "شماره موبایل مدیر معتبر نیست (الگو: 09xxxxxxxxx)",
    };
  }

  const passwordError = validateAdminPassword(password);
  if (passwordError) {
    return { ok: false, code: "WEAK_PASSWORD", message: passwordError };
  }

  const existing = await db.user.findUnique({ where: { phone } });
  if (existing) {
    if (existing.role === "admin") {
      return {
        ok: true,
        code: "ALREADY_ADMIN",
        message: `مدیری با شماره ${phone} از قبل وجود دارد — هیچ تغییری اعمال نشد`,
      };
    }
    /* ⛔ هرگز کاربر عادی را به مدیر ارتقا نده */
    return {
      ok: false,
      code: "PHONE_TAKEN",
      message: `شماره ${phone} قبلاً برای یک حساب غیرمدیر ثبت شده است؛ ارتقای ناخواسته انجام نمی‌شود. شماره دیگری انتخاب کنید یا از پنل ادمین نقش را آگاهانه تغییر دهید`,
    };
  }

  await db.user.create({
    data: {
      phone,
      password: await hashPassword(password),
      name: input.name?.trim() || "مدیر فروشگاه",
      role: "admin",
    },
  });

  /* ⚠️ هرگز رمز عبور در لاگ/پیام قرار نمی‌گیرد */
  return {
    ok: true,
    code: "CREATED",
    message: `حساب مدیر با شماره ${phone} ساخته شد`,
  };
}

/**
 * ساخت رمز تصادفی قوی برای فرایندهای خودکار (نصب/تست).
 * فقط برای تولید مقدار اولیه است؛ مقدار باید بلافاصله به کاربر
 * نمایش داده و در Secret ذخیره شود، نه در کد.
 */
export function generateStrongPassword(bytes = 15): string {
  const alphabet = "abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rand = crypto.randomBytes(bytes);
  let out = "";
  for (let i = 0; i < bytes; i++) out += alphabet[rand[i] % alphabet.length];
  /* تضمین سیاست: یک حرف، یک رقم، و یک نماد */
  return `${out}!7`;
}
