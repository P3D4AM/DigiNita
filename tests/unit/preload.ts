/* پیش‌بارگذاری تست‌های واحد: بارگذاری .env قبل از import ماژول‌ها
   (ماژول‌هایی مثل loyalty.ts هنگام import کلاینت Prisma می‌سازند) */
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();
// تست‌های واحد نباید لاگ‌های query پرسیما ببینند
process.env.LOG_LEVEL = process.env.LOG_LEVEL || "error";
