# راهنمای نصب روی ویندوز — Digi Store (بستهٔ Windows)

این راهنما برای بستهٔ `DigiStore-Windows-<version>.zip` است: اجرای کامل دیجی‌استور (فروشگاه + پنل + چت/اعلان زنده + دیتابیس) روی کامپیوتر ویندوزی شما، مناسب **تست، ارزیابی و توسعهٔ محلی**.

---

## ۱) پیش‌نیازها (شفاف — بدون این‌ها بسته کار نمی‌کند)

| پیش‌نیاز | توضیح |
|---|---|
| **Docker Desktop** | موتور اجرای بسته. ویندوز این بسته را از طریق Docker (ایمیج لینوکسی روی WSL2) اجرا می‌کند. |
| ویندوز 10 نسخه 2004 (Build 19041+) یا ویندوز 11 | الزام Docker Desktop/WSL2. نسخهٔ قدیمی‌تر ممکن است کار کند ولی توصیه نمی‌شود. |
| ~۲ گیگابایت فضای آزاد | ایمیج‌ها + داده‌ها |
| اینترنت (فقط بار اول) | دانلود ایمیج پایه و وابستگی‌ها هنگام Build |

**نصب Docker Desktop** (خودکار نصب نمی‌شود — خودتان اجرا کنید):
- دانلود: https://www.docker.com/products/docker-desktop/
- یا در ترمینال: `winget install -e --id Docker.DockerDesktop`
- پس از نصب، Docker Desktop را باز کنید و منتظر بمانید آیکون آن سبز شود (Engine فعال).

## ۲) نصب و راه‌اندازی (دو کلیک)

1. فایل ZIP را Extract کنید (مثلاً `D:\DigiStore-Windows`).
2. روی **`Install.bat`** دابل‌کلیک کنید.

همین! لانچر `Start-DigiStore.ps1` را اجرا می‌کند که:
- ویندوز، Docker و Compose را بررسی می‌کند (در نبود پیش‌نیاز، راهنمای دقیق چاپ می‌شود؛ هیچ نرم‌افزاری بی‌صدا نصب نمی‌شود)
- در اولین اجرا فایل `.env` با **کلیدهای امنیتی تصادفی** می‌سازد
- ایمیج‌ها را Build و سرویس‌ها را بالا می‌آورد (بار اول چند دقیقه)
- Health Check می‌کند و وقتی همه‌چیز سبز شد، مرورگر را روی `http://localhost:3000` باز می‌کند

> اگر فایل ZIP را از اینترنت دانلود کرده‌اید، ویندوز ممکن است اجرای اسکریپت PowerShell را بلاک کند. `Install.bat` فقط برای همین فایل، سیاست اجرا را Bypass می‌کند (تغییر سیستمی اعمال نمی‌شود). اگر Windows SmartScreen نشان داد: More info → Run anyway.

### ساخت مدیر فروشگاه (لازم برای ورود به پنل)

```powershell
# PowerShell را در پوشهٔ بسته باز کنید و:
.\Start-DigiStore.ps1 -AdminPhone 09121234567 -AdminPassword "YourStrongPass123"
```

یا مشخصات را مستقیم در `.env` بنویسید (`ADMIN_PHONE=` و `ADMIN_PASSWORD=`) و `.\Restart-DigiStore.ps1` بزنید. **هیچ رمز پیش‌فرضی وجود ندارد.**

## ۳) مدیریت روزمره

| کار | دستور (PowerShell در پوشهٔ بسته) |
|---|---|
| وضعیت سرویس‌ها | `.\Status-DigiStore.ps1` |
| توقف (داده‌ها حفظ می‌شوند) | `.\Stop-DigiStore.ps1` |
| شروع مجدد (اعمال تغییرات `.env`) | `.\Restart-DigiStore.ps1` |
| ساخت مجدد کامل ایمیج | `.\Restart-DigiStore.ps1 -Rebuild` |
| لاگ‌ها | `.\Logs-DigiStore.ps1 -Service app -Tail 200 -Follow` |
| پشتیبان‌گیری | `.\Backup-DigiStore.ps1` |
| بازیابی | `.\Restore-DigiStore.ps1 -BackupFile "backups\...\digistore-....db" -Confirm` |

آدرس‌ها: فروشگاه `http://localhost:3000` — پنل `http://localhost:3000/admin`

## ۴) داده‌ها کجا هستند؟

در Docker Volumeهای مانا (توقف/حذف کانتینر آن‌ها را حذف نمی‌کند):

| Volume | محتوا |
|---|---|
| `digistore-data` | دیتابیس SQLite (`/app/db/custom.db`) |
| `digistore-uploads` | تصاویر/فایل‌های آپلودی (`/app/public/uploads`) |
| `digistore-backups` | بکاپ‌های داخل کانتینر |

بکاپ‌های «خروجی» (قابل انتقال) در پوشهٔ `backups\` کنار بسته ذخیره می‌شوند.

### حفظ اطلاعات هنگام به‌روزرسانی برنامه
سورس را جایگزین کنید (فایل‌های ZIP جدید را Extract کنید؛ `.env` و `backups\` را کپی کنید) و `.\Start-DigiStore.ps1` را اجرا کنید. Migrationها به‌صورت امن و خودکار اجرا می‌شوند و داده‌ها دست نمی‌خورند. جزئیات: `UPGRADE-FA.md`.

### حذف کامل (همراه داده‌ها)
اسکریپت‌های بسته هرگز Volumeها را حذف نمی‌کنند. اگر **عمداً** می‌خواهید همه‌چیز پاک شود:
```powershell
.\Stop-DigiStore.ps1
docker volume rm digistore-data digistore-uploads digistore-backups
```

## ۵) خطاهای رایج

- **«Docker Engine روشن نیست»** → Docker Desktop را باز کنید و منتظر سبز شدن بمانید.
- **پورت 3000 اشغال است** → پورت را در `docker-compose.yml` عوض کنید (مثلاً `"3001:3000"`) و `.\Restart-DigiStore.ps1`.
- **خطای Build در اولین اجرا** → `.\Logs-DigiStore.ps1` را ببینید؛ اکثر خطاها شبکه‌ای‌اند.

راهنمای کامل خطاها: `TROUBLESHOOTING-FA.md`

## ۶) محدودیت‌های این بسته

- این بسته برای **تست/توسعهٔ محلی** است؛ استقرار عملیاتی روی اینترنت با بستهٔ Linux VPS انجام شود.
- اجرای واقعی روی ویندوز به Docker Desktop وابسته است و در پس‌زمینهً یک ماشین لینوکسی (WSL2) استفاده می‌شود — این رفتار عادی و مطابق طراحی ایمیج رسمی پروژه است.
- پس از هر Restart ویندوز، قبل از Start یک‌بار Docker Desktop را باز کنید تا Engine بالا بیاید.
