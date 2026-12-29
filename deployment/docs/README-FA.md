# دیجی‌استور (Digi Store) — بسته‌های نصب و استقرار

نسخهٔ این بسته‌ها: **v1.1.0-rc.1** (پیش‌انتشار) · مبنا: مخزن [`P3D4AM/DigiNita`](https://github.com/P3D4AM/DigiNita)

این پوشه منبع ساخت بسته‌های استقرار آماده از یک سورس واحد است:

| بسته | فایل خروجی | مخاطب |
|---|---|---|
| ویندوز — **Native (روش اصلی)** | `DigiStore-Windows-<version>.zip` | نصب/اجرای مستقیم روی ویندوز **بدون Docker** (Bun + SQLite) |
| ویندوز — **Offline** | `DigiStore-Windows-Offline-<version>.zip` | همان نصب Native + Runtime/وابستگی‌ها/Build از پیش بسته‌بندی‌شده (بدون اینترنت) — فقط در CI ساخته می‌شود |
| لینوکس VPS | `DigiStore-Linux-VPS-<version>.tar.gz` | استقرار عملیاتی روی سرور لینوکسی با Docker Compose |

## فلسفهٔ بسته‌ها

- **ویندوز (Native — روش اصلی):** تجربهٔ نسخهٔ قدیمی دیجی‌استور بازگشته: نصب مستقیم روی ویندوز با **Bun** به‌عنوان Runtime، **SQLite** به‌عنوان دیتابیس، اجرای مستقیم Next.js و سرویس Realtime — **بدون Docker Desktop و بدون WSL**. نصب‌کننده Bun را نصب می‌کند، Migrationهای نسخه‌بندی‌شده را اجرا می‌کند، مدیر را با مشخصات خودتان می‌سازد (بدون رمز پیش‌فرض) و برنامه را به‌صورت سرویس پایدار ویندوز اجرا می‌کند. روش داکری قبلی به‌عنوان «روش جایگزین» داخل پوشهٔ `docker-mode\` بسته باقی مانده است.
- **لینوکس VPS:** ایمیج‌های رسمی (`oven/bun:1`، دبیان) با Compose سخت‌شدهٔ Production (پورت‌های فقط loopback، no-new-privileges، چرخش لاگ، تگ نسخه) + اسکریپت نصب/ارتقا/مدیریت + نمونه Reverse Proxy.

**هر دو بسته از یک سورس، یک قرارداد متغیر `.env` و یک Migration-runner واحد ساخته می‌شوند — هیچ انشعاب منطقی در کد اصلی وجود ندارد.**

## ساختار مخزن (این شاخه)

```
deployment/
├── windows/                       ← بستهٔ ویندوز — Native (روش اصلی، بدون Docker)
│   ├── Install.bat                لانچر داکلیک (درخواست Administrator + اجرای Install.ps1)
│   ├── Install.ps1                منطق نصب: Bun → deps → Prisma → SQLite → Migrations → سرویس‌ها
│   ├── DigiStore.AppService.ps1     لانچر پایدار فروشگاه (Task Scheduler + ری‌استارت خودکار)
│   ├── DigiStore.RealtimeService.ps1 لانچر پایدار سرویس Realtime
│   ├── Start-DigiStore.ps1        اجرا
│   ├── Stop-DigiStore.ps1         توقف (بدون حذف داده)
│   ├── Restart-DigiStore.ps1      شروع مجدد
│   ├── Status-DigiStore.ps1       وضعیت مستقل هر سرویس
│   ├── Logs-DigiStore.ps1          لاگ‌ها (app / realtime / خطاها / follow)
│   ├── Backup-DigiStore.ps1       پشتیبان‌گیری کامل + چک‌سام
│   ├── Restore-DigiStore.ps1      بازیابی با تأیید صریح
│   ├── DigiStore.Common.ps1       توابع مشترک Native
│   └── docker-mode/               ← روش جایگزین Docker (Docker Desktop لازم دارد)
│       ├── Install.bat / Start / Stop / Restart / Status / Logs / Backup / Restore + Common
├── linux/                         ← فایل‌های بستهٔ لینوکس (Docker — بدون تغییر)
│   ├── docker-compose.prod.yml / install.sh / upgrade.sh / digistore.sh
│   ├── backup.sh / restore.sh / .env.prod.example
│   └── caddy/Caddyfile.example + nginx.conf.example
├── docs/                          ← راهنماهای فارسی (در هر دو بسته کپی می‌شوند)
└── build-packages.sh              ساخت بسته‌های آنلاین + SHA256SUMS (بستهٔ آفلاین در CI ویندوزی ساخته می‌شود)
```

## معماری زمان اجرا

```
ویندوز (Native — روش اصلی):
  مرورگر ──▶ http://127.0.0.1:3000  (Next.js standalone با Bun)
  مرورگر ──▶ 127.0.0.1:3003          (Realtime WebSocket — socket.io)
  app ──▶ 127.0.0.1:3004/emit        (API داخلی Realtime — فقط localhost)
  داده‌ها: db\custom.db (SQLite) + public\uploads\ + backups\
  مدیریت: Task Scheduler (DigiStoreApp / DigiStoreRealtime) + ری‌استارت خودکار کرش

لینوکس VPS (Docker — بدون تغییر):
  کاربر ──▶ [Reverse Proxy: Caddy/Nginx با HTTPS]
              │  ترافیک عادی → 127.0.0.1:3000 (app)
              │  ?XTransformPort=3003 → 127.0.0.1:3003 (realtime WS)
              ▼
    ┌──────────────── Docker ────────────────┐
    │  app (Next.js standalone, غیر root)   │──▶ realtime:3004 (API داخلی)
    │  realtime (socket.io, غیر root)       │
    │  Volumes: data / uploads / backups     │
    └────────────────────────────────────────┘
```

- **Migrationها** در هر دو محیط با یک رانر امن واحد (`scripts/db/migrate.ts`) اجرا می‌شوند: دیتابیس خالی → نصب؛ دیتابیس موجود → ارتقای نسخه‌بندی‌شده + Backup خودکار؛ شکست = توقف (fail-closed؛ هیچ `db push` وجود ندارد).
- **دیتابیس قدیمی Native** (`db\custom.db`) به‌طور خودکار شناسایی و با مسیر ارتقای سازگار بالا برده می‌شود (Baseline امن LEGACY).

## ساخت بسته‌ها

```bash
# از ریشهٔ مخزن، روی شاخهٔ feature/deployment-packages:
bash deployment/build-packages.sh
# خروجی در dist/ :
#   DigiStore-Windows-<version>.zip        (Native + docker-mode)
#   DigiStore-Linux-VPS-<version>.tar.gz
#   SHA256SUMS.txt
```

بستهٔ **آفلاین ویندوز** (شامل Bun + node_modules + Build از پیش انجام‌شده) فقط روی رانر ویندوزی CI ساخته می‌شود (وابستگی‌های win32) — workflow `deployment-packages.yml`.

CI همین اسکریپت را اجرا می‌کند، **E2E نصب Native را روی ویندوز واقعی بدون Docker** اجرا می‌کند، بسته‌ها را به‌صورت Artifact قابل دریافت تولید می‌کند و در Release (پیش‌انتشار) ضمیمه می‌کند.

## امنیت — نکات کلیدی

- هیچ Secret واقعی در بسته‌ها نیست؛ نصب‌کننده‌ها (`Install.ps1` و `install.sh`) در زمان نصب، کلیدهای تصادفی امن تولید می‌کنند.
- مدیر اولیه فقط با مشخصاتی که خودتان می‌دهید ساخته می‌شود (بدون هیچ رمز پیش‌فرض؛ رمز هنگام تایپ دیده نمی‌شود و در لاگ نمی‌نشیند).
- در ویندوزِ Native همهٔ پورت‌ها (3000/3003/3004) **فقط localhost** هستند و هیچ قاعدهٔ Firewall ساخته نمی‌شود؛ باز کردن LAN فقط با انتخاب آگاهانهٔ شما (`.env`).
- پورت‌های داخلی (3004 API رلتایم) هرگز روی اینترنت منتشر نمی‌شوند؛ در Production لینوکس پورت‌های 3000/3003 فقط روی `127.0.0.1` هستند.
- لاگ‌ها مقادیر حساس را ماسک می‌کنند (Redaction مرکزی).
- Restore بدون تأیید صریح انجام نمی‌شود و همیشه ابتدا از وضعیت فعلی Backup ایمنی می‌گیرد.
