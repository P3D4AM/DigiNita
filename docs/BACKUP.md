# راهنمای Backup و Restore — دیجی‌استور (Phase 7.6)

## فلسفه

> **Backup بدون Restore Test تقریباً نصف Backup است.**

یک نسخه پشتیبان تا وقتی «در محیط تمیز بازیابی و راستی‌آزمایی نشده» فقط یک فایل امیدوارکننده است.
این بسته سه ابزار دارد:

| ابزار | کار | فرمان |
|---|---|---|
| `backup.ts` | گرفتن نسخه + sha256 + چرخش خودکار | `bun scripts/backup/backup.ts <daily\|weekly\|monthly\|adhoc>` |
| `restore-test.ts` | بازیابی در محیط ایزوله + ۱۶ بررسی سلامت | `bun scripts/backup/restore-test.ts [فایل]` |
| `restore.sh` | بازیابی واقعی (با تأیید صریح) | `bash scripts/backup/restore.sh <فایل> [--target URL] --yes` |

سیاست نگهداری: **daily = ۷ نسخه | weekly = ۴ نسخه | monthly = ۱۲ نسخه | adhoc = بی‌نهایت**

هر دو backend پشتیبانی می‌شود:
- **SQLite** (`file:...`): `VACUUM INTO` — کپی تراکنشیِ سازگار حتی وسط نوشتن اپ + `integrity_check` روی خود فایل خروجی
- **PostgreSQL**: `pg_dump -Fc` (فرمت custom فشرده) + بازیابی با `pg_restore --clean --if-exists`

## زمان‌بندی (crontab)

```cron
# هر روز ساعت ۳ بامداد — بکاپ روزانه
0 3 * * *  cd /srv/digistore && bun scripts/backup/backup.ts daily  >> backups/cron.log 2>&1

# یکشنبه‌ها ۴ بامداد — بکاپ هفتگی
0 4 * * 0  cd /srv/digistore && bun scripts/backup/backup.ts weekly >> backups/cron.log 2>&1

# اول هر ماه ۵ بامداد — بکاپ ماهانه
0 5 1 * *  cd /srv/digistore && bun scripts/backup/backup.ts monthly >> backups/cron.log 2>&1

# دوم هر ماه — تست بازیابی خودکار (روی نسخه روزانه)
0 6 2 * *  cd /srv/digistore && bun scripts/backup/restore-test.ts >> backups/cron.log 2>&1
```

> اگر اپ با PostgreSQL اجرا می‌شود و باینری‌ها در PATH نیستند:
> `PG_DUMP_BIN=/path/pg_dump PG_BIN_DIR=/path/bin PG_LIB_DIR=/path/libs` را قبل از فرمان بدهید.

## تست بازیابی خودکار (حداقل ماهی یک‌بار — خودکار)

`restore-test.ts` این چرخه را «بدون دست زدن به دیتابیس اصلی» انجام می‌دهد:

```
آخرین نسخه پشتیبان (یا فایل داده‌شده)
   ↓ sha256 راستی‌آزمایی
   ↓ بازیابی در محیط تمیز (temp SQLite / دیتابیس scratch در PG)
   ↓ ۱۶ بررسی: integrity_check، جدول‌ها، شمارش‌ها، وجود ادمین،
   │   هش argon2 رمز ادمین، نبود OrderItem یتیم،
   │   سازگاری دفتر کل کیف پول با مانده‌ها
   ↓ پاکسازی محیط تست
   → PASS / FAIL با کد خروج
```

خروجی نمونه:

```
✅ PASS — 16/16 بررسی سبز (این نسخه پشتیبان قابل اعتماد است)
```

## مانور ماهانه کامل (دستی — ۳۰ دقیقه)

حداقل ماهی یک‌بار، کل سناریوی فاجعه را از اول تا آخر تمرین کنید:

1. **Backup تازه بگیرید:**
   ```bash
   bun scripts/backup/backup.ts adhoc
   ```
2. **فایل را به یک سرور/پوشه دیگر کپی کنید** (تست جدایی فیزیکی — بکاپ روی همان دیسکِ دیتابیس، بکاپ نیست).
3. **سرور تمیز آماده کنید** (VM/container تازه، بدون دیتابیس قبلی).
4. **Restore کنید:**
   ```bash
   # SQLite
   bash scripts/backup/restore.sh backups/adhoc/digistore-....db --target file:/srv/digistore/db/custom.db --yes
   # PostgreSQL
   bash scripts/backup/restore.sh backups/adhoc/digistore-....dump \
        --target postgresql://user:pass@newhost:5432/digistore --yes
   ```
5. **اپ را روی آن سرور بالا بیاورید** (`npm run build && npm start`) و این‌ها را چک کنید:
   - ورود ادمین کار می‌کند
   - صفحه محصول/دسته رندر می‌شود
   - یک سفارش آزمایشی ثبت و پرداخت می‌شود
   - کیف پول و دفتر کل سازگارند (`bun scripts/backup/restore-test.ts` روی همان فایل)
6. **زمان کل را یادداشت کنید** — این عدد، RTO (هدف زمان بازیابی) شماست.
7. سرور مانور را حذف کنید.

## نقاط مهم

- `restore.sh` بدون `--yes` هرگز روی دیتابیس مقصد نمی‌نویسد و قبل از بازنویسی، از وضعیت فعلی **بکاپ ایمنی** می‌گیرد (فایل `.pre-restore-*`).
- در SQLite، فایل‌های `wal`/`shm` بعد از restore حذف می‌شوند تا اتصال‌های کهنه state خراب نخوانند — سرور را ری‌استرت کنید.
- `scripts/backup/reconcile-ledger.ts` نامغیورت مالی (مجموع دفتر کل = مانده) را برقرار می‌کند؛ تست restore همین را هم چک می‌کند.
- کلید `BACKUP_DIR` (env) می‌تواند مقصد بکاپ را به دیسک/مانت جدا منتقل کند — استفاده از آن به‌شدت توصیه می‌شود.
