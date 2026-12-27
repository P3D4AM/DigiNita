# دیجی‌استور (Digi Store) — بسته‌های نصب و استقرار

نسخهٔ این بسته‌ها: **v1.1.0-rc.1** (پیش‌انتشار) · مبنا: مخزن [`P3D4AM/DigiNita`](https://github.com/P3D4AM/DigiNita)

این پوشه منبع ساخت دو بسته استقرار آماده از یک سورس واحد است:

| بسته | فایل خروجی | مخاطب |
|---|---|---|
| ویندوز | `DigiStore-Windows-<version>.zip` | نصب/اجرای محلی روی کامپیوتر ویندوزی برای تست، ارزیابی و توسعه |
| لینوکس VPS | `DigiStore-Linux-VPS-<version>.tar.gz` | استقرار عملیاتی روی سرور لینوکسی |

## فلسفهٔ بسته‌ها

دیجی‌استور یک اپلیکیشن **داکرمحور** است: ایمیج رسمی آن (`oven/bun:1`، دبیان) شامل سرور Next.js standalone + سرویس Realtime (socket.io) + دیتابیس SQLite روی Volume ماناست.

- **ویندوز:** Docker Desktop (موتور لینوکسی روی WSL2) تنها روش «واقعی» اجرای همان ایمیج پروداکشن روی ویندوز است؛ بسته ویندوز همین مسیر را با اسکریپت‌های PowerShell ساده می‌کند. (مسیر توسعهٔ بدون Docker جداگانه در مخزن اصلی: `scripts/setup-local.ps1`)
- **لینوکس VPS:** همان ایمیج‌ها با Compose سخت‌شدهٔ Production (پورت‌های فقط loopback، no-new-privileges، چرخش لاگ، تگ نسخه) + اسکریپت نصب/ارتقا/مدیریت + نمونه Reverse Proxy.

**هر دو بسته از یک Dockerfile، یک قرارداد متغیر `.env` و یک Migration-runner واحد ساخته می‌شوند — هیچ انشعاب منطقی در کد اصلی وجود ندارد.**

## ساختار مخزن (این شاخه)

```
deployment/
├── windows/                     ← فایل‌های بستهٔ ویندوز
│   ├── Start-DigiStore.ps1        راه‌اندازی (بررسی پیش‌نیاز + .env + Compose + Health)
│   ├── Stop-DigiStore.ps1         توقف (بدون حذف داده‌ها)
│   ├── Restart-DigiStore.ps1      شروع مجدد
│   ├── Status-DigiStore.ps1       وضعیت
│   ├── Logs-DigiStore.ps1          لاگ‌ها
│   ├── Backup-DigiStore.ps1       پشتیبان‌گیری کامل + چک‌سام
│   ├── Restore-DigiStore.ps1      بازیابی با تأیید صریح
│   ├── Install.bat                لانچر داکلیک (فارسی در PS)
│   ├── DigiStore.Common.ps1       توابع مشترک
│   └── (نمونهٔ کلیدها: .env.example در ریشهٔ بسته — همان مرجع جامع مخزن)
├── linux/                       ← فایل‌های بستهٔ لینوکس
│   ├── docker-compose.prod.yml    Compose سخت‌شدهٔ Production
│   ├── install.sh                 نصب کامل (شناسایی توزیع، Secret، Health)
│   ├── upgrade.sh                 ارتقای امن (Backup → کد جدید → Migration → Health)
│   ├── digistore.sh               مدیر سرویس (start/stop/restart/status/health/logs)
│   ├── backup.sh                  پشتیبان‌گیری کامل + چک‌سام
│   ├── restore.sh                 بازیابی با تأیید صریح
│   ├── caddy/Caddyfile.example    نمونهٔ Caddy (دامنه + HTTPS خودکار)
│   ├── caddy/nginx.conf.example   نمونهٔ Nginx (WebSocket پشتیبانی می‌شود)
│   └── .env.prod.example          نمونهٔ کلیدها
├── docs/                        ← راهنماهای فارسی (در هر دو بسته کپی می‌شوند)
│   ├── INSTALL-WINDOWS-FA.md
│   ├── INSTALL-LINUX-FA.md
│   ├── UPGRADE-FA.md
│   ├── BACKUP-RESTORE-FA.md
│   └── TROUBLESHOOTING-FA.md
└── build-packages.sh            ساخت هر دو بسته + SHA256SUMS
```

## معماری زمان اجرا (هر دو بسته)

```
کاربر/مرورگر ──▶ [Reverse Proxy: فقط لینوکس — Caddy/Nginx با HTTPS]
                    │  ترافیک عادی → 127.0.0.1:3000 (app)
                    │  ?XTransformPort=3003 → 127.0.0.1:3003 (realtime WS)
                    ▼
        ┌──────────────── Docker ────────────────┐
        │  app (Next.js standalone, غیر root)   │──▶ realtime:3004 (API داخلی، محرمانه)
        │  realtime (socket.io, غیر root)       │
        │  Volumes: digistore-data / -uploads /  │
        │           -backups (مانا)              │
        └────────────────────────────────────────┘
```

- **Migrationها** هنگام بوتِ کانتینر اپ با رانر امن اجرا می‌شوند: دیتابیس خالی → نصب؛ دیتابیس موجود → ارتقای نسخه‌بندی‌شده + Backup خودکار؛ شکست = توقف Startup (fail-closed؛ هیچ `db push` وجود ندارد).
- **داده‌ها** (دیتابیس/رسانه/بکاپ) در Volumeهای مانا هستند؛ توقف یا حذف کانتینر آن‌ها را حذف نمی‌کند.

## ساخت بسته‌ها

```bash
# از ریشهٔ مخزن، روی شاخهٔ feature/deployment-packages:
bash deployment/build-packages.sh
# خروجی در dist/ :
#   DigiStore-Windows-<version>.zip
#   DigiStore-Linux-VPS-<version>.tar.gz
#   SHA256SUMS.txt
```

CI (workflow `deployment-packages.yml`) همین اسکریپت را اجرا و بسته‌ها را به‌صورت Artifact قابل دریافت تولید می‌کند و در Release (پیش‌انتشار) ضمیمه می‌کند.

## امنیت — نکات کلیدی

- هیچ Secret واقعی در بسته‌ها نیست؛ `install.sh` و `Start-DigiStore.ps1` در زمان نصب، کلیدهای تصادفی امن تولید می‌کنند (`.env` با مجوز `600`).
- مدیر اولیه فقط با Secret ساخته می‌شود (بدون هیچ رمز پیش‌فرض).
- پورت‌های داخلی (3004 API رلتایم) هرگز روی اینترنت منتشر نمی‌شوند؛ در Production پورت‌های 3000/3003 فقط روی `127.0.0.1` هستند.
- لاگ‌ها مقادیر حساس را ماسک می‌کنند (Redaction مرکزی).
- Restore بدون تأیید صریح انجام نمی‌شود و همیشه ابتدا از وضعیت فعلی Backup ایمنی می‌گیرد.
