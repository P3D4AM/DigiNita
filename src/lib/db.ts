import { PrismaClient } from '@prisma/client'

/* ============================================================
   اتصال دیتابیس (SQLite — سازگار با پلتفرم پیش‌نمایش)
   - در سندباکس dev و در بسته دیپلوی (FC)، DATABASE_URL همیشه
     به فایل SQLite (file:...) اشاره دارد و توسط dev.sh/start.sh
     پلتفرم تنظیم می‌شود.
   - برای استقرار روی VPS با PostgreSQL: اسکیمای prisma/schema-pg.prisma
     و راهنمای ویزارد نصب («نصب و راه‌اندازی CMS») استفاده شود.
   ============================================================ */

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'production' ? ['error'] : ['query'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db
