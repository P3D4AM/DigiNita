# راهنمای Backup و Restore — دیجی‌استور (فاز ۳)

## فلسفه

> **Backup بدون Restore Test تقریباً نصف Backup است.**
> **Backup بدون کلیدهای رمزنگاری، نصف Backup است.**

یک نسخه پشتیبان تا وقتی «در محیط تمیز بازیابی و راستی‌آزمایی نشده» فقط
یک فایل امیدوارکننده است؛ و اگر کلیدهای رمزنگاری (JWT/ENCRYPTION) گم
شده باشند، دیتابیس بازیابی‌شده عملاً غیرقابل استفاده است.

## سه ابزار

| ابزار | کار | فرمان |
|---|---|---|
| `backup.ts` | گرفتن نسخه (دیتابیس + رسانه + manifest) | `bun scripts/backup/backup.ts <daily\|weekly\|monthly\|adhoc>` |
| `restore-test.ts` | بازیابی ایزوله + ۳۰+ بررسی سلامت | `bun scripts/backup/restore-test.ts [فایل]` |
| `restore.sh` | بازیابی واقعی (با تأیید صریح) | `bash scripts/backup/restore.sh <فایل> [--media <tar>] [--target URL] --yes` |

سیاست نگهداری: **daily = ۷ نسخه | weekly = ۴ نسخه | monthly = ۱۲ نسخه | adhoc = بی‌نهایت**

## هر نسخه پشتیبان شامل چیست؟

```
digistore-<timestamp>.db|dump      ← دیتابیس (+ .sha256 + .meta.json)
digistore-media-<timestamp>.tar.gz ← کل public/uploads (+ .sha256)
```

- **SQLite**: `VACUUM INTO` — کپی تراکنشیِ سازگار حتی وسط نوشتنِ اپ؛
  وضعیت WAL خودکار حل می‌شود (خروجی DB کامل و مستقل است) +
  `integrity_check` روی خود فایل خروجی.
- **PostgreSQL**: `pg_dump -Fc` (فرمت custom فشرده) + اعتبارسنجی با
  `pg_restore --list` + بازیابی با `pg_restore --clean --if-exists`.
- **رسانه‌ها**: tar.gz از `public/uploads` — بدون آن، تصاویر محصولات/
  نظرات/آپلودها بعد از Restore گم می‌شوند.
- **meta.json** (شناسنامه نسخه): زمان (UTC)، حجم، sha256، **نسخه Schema**
  (آخرین Migration اعمال‌شده)، نسخه اپ، شمارش رکوردهای کلیدی
  (User/Product/Order/Payment/…)، تعداد فایل رسانه.

### شناسایی Backup خراب/ناقص

- `.sha256` کنار هر فایل — عدم تطابق = فایل خراب/دستکاری‌شده → رد می‌شود.
- `restore-test.ts` بازیابی را در محیط ایزوله انجام می‌دهد؛ اگر
  integrity_check یا هر بررسی دیگری قرمز شود، همان‌جا اعلام می‌شود.
- شمارش رکوردهای متا با دیتابیس Restore شده مقایسه می‌شود —
  نسخه ناقص (مثلاً pg_dump ناتمام) همین‌جا لو می‌رود.

## ⚠️ کلیدهای رمزنگاری — خارج از Backup

این مقادیر **هرگز** در فایل Backup ذخیره نمی‌شوند (نه به‌صورت خام و نه
افشانده). متا فقط «نام» آن‌ها را فهرست می‌کند. برای Restore کامل به این‌ها
نیازید؛ آن‌ها را در **جای امن جداگانه** نگه دارید (Password Manager /
Vault / Docker Secret):

| کلید | نقش | اگر گم شود |
|---|---|---|
| `JWT_SECRET` | امضای Session/Token | همه Loginها باطل؛ کاربران باید دوباره وارد شوند |
| `WS_INTERNAL_SECRET` | احراز سرویس Realtime | چت/اعلان زنده کار نمی‌کند |
| `ENCRYPTION_KEY` | رمزنگاری AES-256-GCM اطلاعات درگاه‌های پرداخت **ذخیره‌شده در DB** — مستقل از JWT_SECRET (فاز ۷) | کارت/کلیدهای درگاه در پنل ادمین قابل خواندن نیستند و باید دوباره تنظیم شوند |
| `ENCRYPTION_KEY_OLD` | کلید «قبلی» حین چرخش کلید (اختیاری) | تا وقتی چرخش کامل نشده داده‌های رمزشده با کلید قبلی خوانا نمی‌مانند |
| کلیدهای درگاه (`MELLAT_*` و…) | اتصال پرداخت | باید دوباره از پنل تنظیم شوند |

> **Restore و کلیدها:** مقدار واقعی `ENCRYPTION_KEY` هرگز داخل فایل Backup
> قرار نمی‌گیرد؛ برای Restore کامل باید همین کلید (و در حین چرخش،
> `ENCRYPTION_KEY_OLD`) از Secret Manager شما تأمین شود. تغییر `JWT_SECRET`
> به‌تنهایی دسترسی به credentials درگاه‌ها را قطع **نمی‌کند** (کلید مستقل).
> نحوه صحیح: `ENCRYPTION_KEY` مستقل تولید کنید (`openssl rand -hex 32`)،
> در Secret Manager ذخیره کنید و در فایل `.env` سرویس تزریق کنید.
> **کلیدِ در Git = کلیدِ لو رفته.**

## زمان‌بندی (crontab)

```cron
# هر روز ساعت ۳ بامداد — بکاپ روزانه
0 3 * * *  cd /srv/digistore && bun scripts/backup/backup.ts daily  >> backups/cron.log 2>&1

# یکشنبه‌ها ۴ بامداد — بکاپ هفتگی
0 4 * * 0  cd /srv/digistore && bun scripts/backup/backup.ts weekly >> backups/cron.log 2>&1

# اول هر ماه ۵ بامداد — بکاپ ماهانه
0 5 1 * *  cd /srv/digistore && bun scripts/backup/backup.ts monthly >> backups/cron.log 2>&1

# دوم هر ماه — تست بازیابی خودکار (روی نسخه روزانه)
0 6 2 * *  cd /srv/digistore && bun scripts/backup/restore-test.ts   >> backups/cron.log 2>&1
```

> اگر اپ با PostgreSQL اجرا می‌شود و باینری‌ها در PATH نیستند:
> `PG_DUMP_BIN=/path/pg_dump PG_BIN_DIR=/path/bin PG_LIB_DIR=/path/libs` را قبل از فرمان بدهید.

## تست بازیابی خودکار (حداقل ماهی یک‌بار — خودکار)

`restore-test.ts` این چرخه را «بدون دست زدن به دیتابیس اصلی» انجام می‌دهد:

```
آخرین نسخه پشتیبان (یا فایل داده‌شده)
   ↓ sha256 دیتابیس + رسانه راستی‌آزمایی
   ↓ بازیابی در محیط تمیز (temp SQLite / دیتابیس scratch در PG)
   ↓ بررسی‌ها: integrity_check، جدول‌ها، شمارش‌ها (مقایسه با meta)،
   │   وجود ادمین، هش argon2، نبود اقلام/پرداخت یتیم، سازگاری
   │   دفتر کل کیف پول، نسخه Schema == آخرین Migration،
   │   اتصال «برنامه» (PrismaClient) به DB بازیابی‌شده،
   │   پیمایش روابط سفارش↔اقلام↔پرداخت، استخراج رسانه‌ها
   ↓ پاکسازی محیط تست
   → PASS / FAIL با کد خروج
```

خروجی نمونه:

```
✅ PASS — 31/31 بررسی سبز (این نسخه پشتیبان قابل اعتماد است)
```

## بازیابی واقعی

```bash
# SQLite — دیتابیس اصلی (نیازمند --yes + بکاپ ایمنی خودکار + پاک‌سازی WAL)
bash scripts/backup/restore.sh backups/daily/digistore-....db \
     --media backups/daily/digistore-media-....tar.gz --yes

# یا روی مقصد دیگر (staging/سرور تمیز)
bash scripts/backup/restore.sh backups/daily/digistore-....db \
     --target file:/srv/digistore/db/custom.db --yes

# PostgreSQL
bash scripts/backup/restore.sh backups/daily/digistore-....dump \
     --target postgresql://user:pass@newhost:5432/digistore --yes
```

رفتار ایمن `restore.sh`:

- بدون `--yes` **هرگز** روی دیتابیس/رسانه مقصد نمی‌نویسد.
- قبل از بازنویسی، از وضعیت فعلی **بکاپ ایمنی** می‌گیرد
  (`.pre-restore-*` / `backups/pre-restore/`).
- در SQLite، فایل‌های `-wal`/`-shm` بعد از restore حذف می‌شوند تا
  اتصال‌های کهنه state خراب نخوانند — سرور را ری‌استرت کنید.
- فایل رسانه اگر پیدا شود (همان timestamp) خودکار همراه بازیابی می‌شود؛
  با `--media` صریح و `--media-dir` مسیر مقصد قابل کنترل است.

## مانور ماهانه کامل (دستی — ۳۰ دقیقه)

حداقل ماهی یک‌بار، کل سناریوی فاجعه را از اول تا آخر تمرین کنید:

1. **Backup تازه:** `bun scripts/backup/backup.ts adhoc`
2. **فایل‌ها را به سرور/پوشه دیگر کپی کنید** (بکاپ روی همان دیسکِ دیتابیس، بکاپ نیست).
3. **کلیدها را از Vault بازیابی کنید** (JWT/ENCRYPTION/WS).
4. **سرور تمیز آماده کنید** (VM/container تازه، بدون دیتابیس قبلی) و `.env`
   را با همان کلیدها بنویسید.
5. **Restore کنید** (فرمان بالا) و اپ را بالا بیاورید.
6. **چک‌لیست:** ورود ادمین، رندر محصول/دسته، ثبت سفارش آزمایشی، تصاویر
   آپلودی کاربران، سازگاری کیف پول (`bun scripts/backup/restore-test.ts <فایل>`).
7. **زمان کل را یادداشت کنید** — این عدد، RTO شماست.
8. سرور مانور را حذف کنید.

## نقاط مهم

- `BACKUP_DIR` (env) مقصد بکاپ را به دیسک/مانت جدا منتقل می‌کند — به‌شدت توصیه می‌شود.
  در Docker، volume `digistore-backups` روی `/app/backups` مانت شده است.
- Migration قبل از هر ارتقا هم **خودکار** در `BACKUP_DIR/pre-migrate/`
  Backup می‌گیرد (`docs/MIGRATIONS.md`).
- `scripts/backup/reconcile-ledger.ts` نامغیورت مالی (مجموع دفتر کل = مانده)
  را برقرار می‌کند؛ تست restore همین را هم چک می‌کند.
- برای Restore کامل علاوه بر فایل‌ها به کلیدهای رمزنگاری نیاز دارید —
  بخش «کلیدهای رمزنگاری» همین سند.
