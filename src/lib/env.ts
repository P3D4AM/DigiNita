import fs from "fs";
import path from "path";

/* ================================================================
   بارگذار فایل .env — بدون وابستگی خارجی
   - فقط کلیدهایی که هنوز در process.env نیستند را تنظیم می‌کند
     (متغیرهای محیطی واقعی همیشه برنده‌اند — الگوی استاندارد dotenv)
   - در runtime استندالون (standalone) که .env را خودکار نمی‌خواند،
     این بارگذار فایل .env کنار server.js را اعمال می‌کند.
   ================================================================ */

/** تجزیه محتوای فایل env (KEY=VALUE) بدون وابستگی */
export function parseEnvFile(content: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // حذف کامنت انتهای خط (فقط وقتی مقدار quoted نیست)
    if (!value.startsWith('"') && !value.startsWith("'")) {
      const hashIdx = value.indexOf(" #");
      if (hashIdx > 0) value = value.slice(0, hashIdx).trim();
    }
    // حذف نقل‌قول‌های دور مقدار
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return out;
}

/**
 * بارگذاری اولین فایل موجود از لیست مسیرهای کاندید.
 * فقط کلیدهای غایب از process.env تنظیم می‌شوند.
 * خروجی: مسیر فایلی که خوانده شد (یا null).
 */
export function loadEnvFile(candidatePaths: string[]): string | null {
  for (const p of candidatePaths) {
    try {
      if (!fs.existsSync(p)) continue;
      const parsed = parseEnvFile(fs.readFileSync(p, "utf8"));
      for (const [key, value] of Object.entries(parsed)) {
        if (process.env[key] === undefined || process.env[key] === "") {
          process.env[key] = value;
        }
      }
      return p;
    } catch {
      /* فایل بعدی را امتحان کن */
    }
  }
  return null;
}

/** بارگذاری .env از مسیرهای رایج پروژه (cwd و ریشه پروژه) */
export function loadProjectEnv(): string | null {
  const cwd = process.cwd();
  const candidates = [
    process.env.ENV_FILE, // مسیر صریح
    path.join(cwd, ".env"),
    path.join(cwd, "..", ".env"),
    path.join(cwd, "../..", ".env"),
  ].filter(Boolean) as string[];
  return loadEnvFile(candidates);
}
