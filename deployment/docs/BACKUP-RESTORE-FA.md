# راهنمای Backup و Restore — Digi Store

سیستم پشتیبان‌گیری دیجی‌استور **دیتابیس + رسانه‌های آپلودی + چک‌سام** را یک‌جا پوشش می‌دهد. در ویندوزِ Native مستقیماً روی سیستم شما و در لینوکس داخل کانتینر اجرا می‌شود (هر دو سازگار با دیتابیس در حال اجرا — اسنپ‌شات تراکنشی) و خروجی با چک‌سام راستی‌آزمایی می‌شود.

---

## ۱) چه چیزی بکاپ می‌شود؟

| مورد | روش | در فایل خروجی |
|---|---|---|
| دیتابیس SQLite | `VACUUM INTO` (کپی تراکنشیِ سازگار + integrity_check) | `digistore-<stamp>.db` |
| چک‌سام دیتابیس | SHA-256 | `digistore-<stamp>.db.sha256` |
| متادیتا | زمان/حجم/نسخهٔ Schema (آخرین Migration) | `digistore-<stamp>.meta.json` |
| رسانه‌های آپلودی (`public/uploads`) | آرشیو tar.gz | `digistore-media-<stamp>.tar.gz` (+ `.sha256`) |

**⚠️ داخل بکاپ نیست (عمداً):** کلیدهای امنیتی `.env` (`JWT_SECRET`، `WS_INTERNAL_SECRET`، `ENCRYPTION_KEY`). برای بازسازی کامل روی سیستم دیگر باید فایل `.env` را جداگانه و امن نگه دارید.

## ۲) Backup

### ویندوز Native (روش اصلی — بدون Docker)

```powershell
.\Backup-DigiStore.ps1                      # بکاپ با تاریخ/ساعت
.\Backup-DigiStore.ps1 -Label "before-edit" # با برچسب دلخواه
```
خروجی: `backups\adhoc\<فایل‌ها>` کنار بسته — با راستی‌آزمایی خودکار SHA-256 و گزارش حجم/نتیجه.
فایل‌ها همان استاندارد لینوکس‌اند: `digistore-<stamp>.db` (+ `.sha256` + `.meta.json`) و `digistore-media-<stamp>.tar.gz` (+ `.sha256`).
> اگر از روش جایگزین Docker (پوشهٔ `docker-mode\`) استفاده می‌کنید، اسکریپت `Backup-DigiStore.ps1` همان پوشه را اجرا کنید — خروجی مشابه است.

### لینوکس VPS

```bash
./backup.sh                       # بکاپ با تاریخ/ساعت
./backup.sh -l "before-edit"     # با برچسب دلخواه
```
خروجی: `backups/<yyyy-mm-dd-HHMMSS>[-label]/` — با `sha256sum -c` خودکار.

> بکاپ‌گیری خودکار روزانه: Volume درون‌کانتینری نگه می‌دارد (`/app/backups` با نگهداری ۷ نسخه در حالت daily)؛ برای بایگانی خارج از سرور، همان خروجی `backups/` را روی مقصد امن (NAS/S3/سیستم دیگر) کپی و `sha256sum -c` بگیرید.

## ۳) Restore

### ویندوز Native

```powershell
# بازیابی کامل (دیتابیس + رسانهٔ خودکار متناظر):
.\Restore-DigiStore.ps1 -BackupFile "backups\adhoc\digistore-....db" -Confirm

# با فایل رسانهٔ مشخص:
.\Restore-DigiStore.ps1 -BackupFile "...\digistore-....db" -MediaFile "...\digistore-media-....tar.gz" -Confirm
```
- بدون `-Confirm`، سؤال تعاملی پرسیده می‌شود (پاسخ `YES` لازم است) — **هیچ جایگزینی بدون تأیید صریح انجام نمی‌شود.**
- چک‌سام فایل‌ها پیش از بازیابی راستی‌آزمایی و **Integrity دیتابیس با `PRAGMA integrity_check`** بررسی می‌شود؛ ناسازگاری = توقف.
- پیش از جایگزینی، سرویس‌ها متوقف و از «وضعیت فعلی» بکاپ ایمنی (برچسب `pre-restore`) گرفته می‌شود.
- پس از Restore، سرویس‌ها اجرا و Health Check می‌شود؛ شکست = گزارش صریح + مسیر بازگشت.
- در صورت خطا، فایل قبلی با پسوند `.pre-restore-<زمان>` کنار دیتابیس محفوظ است.

### لینوکس VPS

```bash
./restore.sh "backups/<dir>/digistore-<stamp>.db" --yes
# یا تعاملی (بدون --yes — سؤال می‌پرسد)
./restore.sh "backups/<dir>/digistore-<stamp>.db" --media "backups/<dir>/digistore-media-<stamp>.tar.gz" --yes
```
همان ضمانت‌ها: تأیید صریح، راستی‌آزمایی SHA-256، بکاپ ایمنی `pre-restore` از وضعیت فعلی، و گزارش صریح در صورت شکست.

## ۴) انتقال به سرور/سیستم دیگر (Migration کامل)

1. **روی سیستم فعلی:** یک Backup کامل بگیرید (بالا) و پوشهٔ آن را جمع کنید.
2. **فایل `.env` را هم کنارش ببرید** (این همان کلیدهای رمزنگاری/احراز هویت است — از کانال امن انتقال دهید؛ نه ایمیل/چت عمومی).
   - ⚠ **به‌خصوص `ENCRYPTION_KEY`**: رازهای وب‌هوک و کلیدهای درگاه‌ها با این کلید رمز شده‌اند — بدون آن، این داده‌ها بعد از Restore «خوانده نمی‌شوند». اگر مقصد سیستم جدیدی است، همین مقدار قبلی را عیناً ببرید (جایگزینش نکنید).
3. **روی مقصد:** بستهٔ همان نسخه را Extract و نصب کنید (ویندوز: `Install.bat` — لینوکس: `./install.sh`) تا سرویس سالم با دیتابیس خالی بالا بیاید.
4. **Restore:** ویندوز `.\Restore-DigiStore.ps1 -BackupFile ... -MediaFile ... -Confirm` | لینوکس `./restore.sh "<db>" --media "<media>" --yes`
5. **مدیریت/رسانه‌ها** همه از همان بکاپ می‌آیند؛ حساب مدیر از بکاپ جایگزین می‌شود.

### سازگاری نسخه
فایل `meta.json` هر بکاپ، آخرین Migration اعمال‌شده را ثبت می‌کند. اگر مقصد «همان نسخه یا جدیدتر» باشد، Restore مستقیم امن است. اگر مقصد قدیمی‌تر است، اول بستهٔ مقصد را با `UPGRADE-FA.md` به نسخهٔ مبدا برسانید.

## ۵) تست سلامت Backup (توصیه دوره‌ای)

بکاپ تست‌نشده = نداشتن بکاپ.

- **ویندوز Native:** فایل بکاپ را با `Restore-DigiStore.ps1` روی یک پوشهٔ نصب آزمایشی برگردانید (ساده‌ترین روش)، یا فقط Integrity فایل را چک کنید:
  ```powershell
  $f="backups\adhoc\digistore-<stamp>.db"
  (Get-FileHash $f -Algorithm SHA256).Hash -eq ((Get-Content "$f.sha256").Split(" ")[0])
  ```
- **لینوکس (داخل کانتینر، بدون دست زدن به دادهٔ اصلی):**
  ```bash
  docker compose -f docker-compose.prod.yml exec -T app \
    bash scripts/backup/restore.sh /app/backups/adhoc/<digistore-....db> \
    --target file:/tmp/verify-restore.db --yes
  ```

## ۶) عیب‌یابی

| خطا | معنا/راه‌حل |
|---|---|
| «sha256 مطابقت ندارد» | فایل در انتقال خراب/ناقص است؛ دوباره منتقل کنید. |
| «فایل رسانه‌ای همراه این نسخه نیست» | در زمان آن Backup پوشهٔ uploads خالی بوده — طبیعی است. |
| «Restore بدون --yes انجام نمی‌شود» | عمدی است؛ لینوکس `--yes`، ویندوز `-Confirm` یا پاسخ `YES` تعاملی لازم است. |
| بعد از Restore سایت بالا نیامد | لاگ‌ها را ببینید؛ بکاپ `pre-restore` را با همین اسکریپت برگردانید. |
| «integrity_check ناموفق» (ویندوز) | فایل بکاپ سالم نیست — از نسخهٔ دیگری از بکاپ استفاده کنید. |

نکتهٔ امنیتی: Secretها و رمزها **هرگز** داخل Backup نیستند؛ نگهداری امن فایل `.env` مسئولیت شماست.
