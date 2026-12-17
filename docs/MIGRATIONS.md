# Migration دیتابیس — دیجی‌استور (فاز ۳)

این سند فرایند ایمن نصب، ارتقا و تغییر ساختار دیتابیس را توضیح می‌دهد.
هدف: **هیچ مسیر Production نباید بتواند داده‌ها حذف کند یا با دیتابیس ناسازگار ادامه دهد.**

## ساختار Migration (نسخه‌بندی‌شده و قابل‌ردیابی)

پروژه دو Provider دارد؛ هرکدام Schema و **پوشه Migration مستقل** خودش را دارد
(هر Migration = یک پوشه نام‌دار شامل `migration.sql`؛ ترتیب اعمال = ترتیب الفبایی نام):

| Provider | Schema | پوشه Migration | کلاینت |
|---|---|---|---|
| SQLite (پیش‌فرض) | `prisma/schema.prisma` | `prisma/migrations/` | `@prisma/client` |
| PostgreSQL | `prisma-pg/schema.prisma` | `prisma-pg/migrations/` | `@prisma/client` (با `--schema prisma-pg/schema.prisma` تولید می‌شود) |

زنجیره فعلی (هر دو Provider هم‌ارز):

```
0_init              → ساختار کامل نسخه اولیه پروژه (۴۶ مدل)
1_finance_ledger    → فاز ۲ مالی: جدول‌های Refund و OrderEvent،
                      ستون Payment.gatewayOrderId + ایندکس‌ها (افزایشی — بدون حذف چیزی)
```

ردیابی اعمال در جدول `_prisma_migrations` (خود Prisma) انجام می‌شود:
هر ردیف = نام Migration + زمان اعمال + وضعیت.

> ⛔ هرگز `prisma db push --accept-data-loss` اجرا نکنید. این دستور در
> همه مسیرهای Production حذف شده و ابزار توسعه (`db:push:dev`) هم
> آن فلگ را پاس نمی‌دهد و در `NODE_ENV=production` کلاً اجرا نمی‌شود.

## دستورات

| کار | دستور | کجا |
|---|---|---|
| **نصب/ارتقای امن (استاندارد)** | `bun run db:migrate` | Production/CI/Docker — هر جا |
| ساخت Migration جدید هنگام توسعه | `bun run db:migrate:dev` (پرسش نام می‌دهد) | فقط development |
| همگام‌سازی سریع Schema در توسعه | `bun run db:push:dev` | فقط development (بدون accept-data-loss) |
| ریست کامل (مخرب) | `bun run db:reset:dev -- --force` | فقط development + Backup خودکار قبل از ریست |

`bun run db:migrate` (یعنی `scripts/db/migrate.ts`) چه می‌کند؟

```
تشخیص Provider از DATABASE_URL
   ↓ تشخیص وضعیت دیتابیس:
   ├─ FRESH  (جدولی نیست)          → نصب استاندارد: اعمال کل زنجیره از صفر
   ├─ MANAGED (تاریخچه دارد)       → اعمال Migrationهای pending + Backup قبل از اعمال
   └─ LEGACY (جدول هست، تاریخچه نه) → Baseline امن (پایین را ببینید)
   ↓ prisma migrate deploy  ← نسخه‌بندی‌شده، بدون accept-data-loss
   ↓ راستی‌آزمایی نهایی: migrate diff --from-url (Drift باید صفر باشد)
   → خروج ۰ = موفق | خروج غیرصفر = توقف کامل Startup
```

- **شکست Backup = توقف** (fail-closed). `MIGRATION_SKIP_BACKUP=1` فقط برای CI است.
- **شکست Migration = توقف.** Migration ناقص هرگز «موفق» ثبت نمی‌شود
  (`_prisma_migrations.finished_at` خالی می‌ماند) و سرور بالا نمی‌آید.
- Backup پیش از ارتقا در `BACKUP_DIR/pre-migrate/` ذخیره می‌شود
  (SQLite: `VACUUM INTO` + `integrity_check` — PostgreSQL: `pg_dump -Fc`).

## Baseline امن برای دیتابیس‌های موجود

دیتابیس‌هایی که با `db push` (نسخه‌های قبل از فاز ۳) ساخته شده‌اند،
جدول `_prisma_migrations` ندارند. Runner این وضعیت را تشخیص می‌دهد و:

1. با **امضای** هر Migration (جدول‌های معرفش، ثبت‌شده در `SIGNATURES`
   داخل `scripts/db/migrate.ts`) تشخیص می‌دهد دیتابیس در چه نسخه‌ای است؛
2. فقط Migrationهایی که «عملاً اعمال شده‌اند» را با
   `prisma migrate resolve --applied` علامت می‌زند — **بدون دست‌زدن به داده‌ها**؛
3. بقیه زنجیره را به‌صورت عادی اعمال می‌کند (ارتقای واقعی).

اگر دیتابیس با هیچ نسخه شناخته‌شده‌ای مطابقت نداشته باشد، Runner
**بدون انجام هیچ عملی** متوقف می‌شود (دست‌کاری دستی لازم است).

> افزودن Migration جدید: `bun run db:migrate:dev --name <نام>` را اجرا کنید؛
> سپس امضای Migration (جدول‌های معرفش) را در `SIGNATURES` ثبت کنید تا
> Baseline برای دیتابیس‌های LEGACY آینده هم کار کند.

## سناریوها

### ۱) نصب جدید (دیتابیس خالی)
```bash
bun install
bun run setup:env          # کلیدهای امنیتی + DATABASE_URL
bun run db:migrate         # اعمال 0_init و 1_finance_ledger
bun run scripts/seed.ts    # داده نمونه (اختیاری)
ADMIN_PHONE=... ADMIN_PASSWORD=... bun run scripts/seed-admin.ts
bun run dev   # یا build+start
```
Docker همین مسیر را خودکار اجرا می‌کند (بخش Docker).

### ۲) ارتقای نسخه موجود (بدون Reset)
```bash
git pull
bun install
bun run db:migrate    # تشخیص وضعیت → Backup → ارتقای امن
bun run build && bun run start
```
- قبل از تغییر ساختاری **Backup خودکار** در `backups/pre-migrate/` گرفته می‌شود.
- اگر Migration شکست بخورد: **Startup متوقف می‌شود**، پیام خطا در لاگ، و
  می‌توانید نسخه پشتیبان pre-migrate را با `scripts/backup/restore.sh`
  برگردانید و مشکل را بررسی کنید. دیتابیس در وضعیت ناقصِ «گفته‌شده موفق» نمی‌ماند.

### ۳) انتقال SQLite → PostgreSQL
```bash
bun scripts/setup-postgres.sh          # سرور PG + دیتابیس digistore
bunx prisma generate --schema prisma-pg/schema.prisma
DATABASE_URL="postgresql://..." bun run db:migrate
PG_URL="postgresql://..." SQLITE_URL="file:db/custom.db" bun run scripts/migrate-to-pg.ts
```

## Docker

`docker/entrypoint.sh` (فاز ۳):

- **نصب اولیه** (فایل دیتابیس وجود نداشت): Migration استاندارد + Seed نمونه + مدیر از Secret.
- **ارتقا/ری‌استارت** (دیتابیس موجود): فقط Migration امن؛ **هیچ Seed یا عملیات
  تخریبی روی دیتابیس موجود اجرا نمی‌شود.**
- شکست Migration → `set -e` کل Startup را متوقف می‌کند (کانتینر crash-loop می‌شود
  تا مشکل دیده شود — عمداً؛ دیتابیس ناسازگار هرگز سرویس‌دهی نمی‌کند).
- بعد از Migration، سلامت دیتابیس با اتصال Prisma و شمارش رکوردها ارزیابی می‌شود.
- Volumeها: `digistore-data` (دیتابیس)، `digistore-uploads` (رسانه‌ها)،
  `digistore-backups` (خروجی Backup + pre-migrate).

## متغیرهای محیطی مرتبط

| متغیر | پیش‌فرض | توضیح |
|---|---|---|
| `BACKUP_DIR` | `backups` | مقصد Backup (pre-migrate و نسخه‌های دوره‌ای) |
| `MIGRATION_SKIP_BACKUP` | خالی | `1` = رد کردن Backup قبل از ارتقا (فقط CI) |
| `PG_BIN_DIR` | — | پوشه باینری‌های PostgreSQL (psql/pg_dump) در استقرارهای غیراستاندارد |
| `PG_DUMP_BIN` / `PG_PSQL_BIN` | — | مسیر مستقیم باینری خاص |

## تست‌ها

```bash
bun test tests/db/migration.test.ts          # ۱۴ تست: ۱۰ سناریوی الزامی فاز ۳
# سناریوها: نصب خالی، ارتقا با داده واقعی، حفظ داده، شکست عمدی Migration
# (توقف Startup + عدم ثبت موفقیت ناقص)، جلوگیری از Migration مخرب،
# Backup/Restore SQLite، Backup/Restore PostgreSQL (سرور واقعی)،
# بازیابی رسانه‌ها، idempotency رفرش Startup
# برای PG واقعی: TEST_PG_URL و PG_BIN_DIR را بدهید (وگرنه آن بخش skip می‌شود).
```
