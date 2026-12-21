<div dir="rtl">

# 🛍️ دیجی‌استور (DigiStore) — سایت‌ساز فروشگاه اینترنتی

کلون کامل و حرفه‌ای **دیجی‌کالا** با Next.js 16 + React 19 + Prisma + TypeScript + Tailwind CSS 4 — فروشگاه چندفروشندگی کامل با پنل مدیریت ماژولار، صفحه‌ساز بصری، سیستم سئو یواست‌گونه و درگاه‌های پرداخت ایرانی.

> 💡 **نکته:** این بسته شامل دیتابیس کامل با داده نمونه است (۴۶ محصول واقعی با عکس، ۱۶ مقاله، ۷ فروشنده، ۴۲ سفارش، منوها و صفحه‌خانه دیجی‌کالایی). یعنی بعد از نصب، فروشگاه همان لحظه پر از محتواست — نیازی به seed ندارید.

---

## ✨ امکانات کلیدی

- 🏪 **فروشگاه کامل** — دسته‌بندی سلسله‌مراتبی با مگامنوی تصویری، جستجوی زنده فارسی، شگفت‌انگیزها با شمارش معکوس، مقایسه تا ۴ کالا، سبد خرید و پرداخت
- 🎨 **صفحه‌ساز بصری (ویژوال کامپوزر)** — درگ‌اند‌دراپ + ویرایش زنده + ۴۰+ ویجت + ویرایش قالب صفحات سیستمی (محصول/دسته/مجله/فروشنده) + انتشار وردپرسی
- 🛠 **پنل مدیریت ۲۵+ ماژولی** — داشبورد و آنالیتیکس، محصولات، سفارش‌ها، مالی (کیف پول/تسویه)، باشگاه مشتریان، گیمیفیکیشن، وبلاگ، رسانه، منوها و…
- 🔍 **سئوی یاست‌گونه** — تحلیل زنده ۲۰ چک فارسی سئو+خوانایی، کلیدواژه کانونی، پیش‌نمایش SERP، sitemap و robots و JSON-LD خودکار
- 💳 **درگاه‌های پرداخت** — صادرات / ملت / آقای‌پرداخت (حالت شبیه‌سازی برای تست + پیکربندی واقعی از پنل)
- 📱 **پیامک و ایمیل** — ۵ پنل پیامکی ایرانی + SMTP با قالب‌های ایمیلی و لاگ تحویل
- 🚚 **چندفروشندگی (مارکت‌پلیس)** — پنل فروشنده مستقل با محصول/سفارش/تسویه/چت
- ⚡ **Realtime** — چت و اعلان زنده با Socket.io (سرویس مستقل پورت ۳۰۰۳)
- 🌙 **دارک‌مود + ۵ تم رنگی** — رابط کامل RTL فارسی با فونت وزیرمتن و اعداد فارسی

---

## 📋 پیش‌نیازها

| ابزار | نسخه | لازم برای |
|---|---|---|
| **Bun** | 1.1+ | توصیه‌شده — نصب وابستگی‌ها و اسکریپت‌های seed |
| Node.js | 20+ | جایگزین npm (اجرا/بیلد/اسکریپت‌های node) |
| Docker | — | روش نصب کانتینری (اختیاری) |

> اسکریپت‌های راه‌اندازی یک‌کلیکی، Bun را در صورت نبود به‌صورت خودکار نصب می‌کنند.

---

## 🚀 شروع سریع روی لوکال (۳ دقیقه)

### روش ۱ — یک‌کلیکی (Linux / macOS)

```bash
bash scripts/setup-local.sh
```

اسکریپت idempotent است: Bun را می‌سازد، وابستگی‌ها را نصب می‌کند، `.env` با کلیدهای امنیتی تصادفی می‌سازد، دیتابیس را در صورت خالی‌بودن seed می‌کند و سرور توسعه + سرویس Realtime را اجرا می‌کند.

فلگ‌ها: `--prod` (بیلد پروداکشن) · `--no-realtime` · `--reset-db` ⚠️

### روش ۲ — یک‌کلیکی (Windows)

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1
```

فلگ‌ها: `-Prod` · `-NoRealtime` · `-ResetDb`

### روش ۳ — دستی

```bash
bun install          # یا: npm install
npm run setup:env    # ساخت .env با کلیدهای تصادفی (JWT و…)
npm run dev          # http://localhost:3000
```

چون دیتابیس `db/custom.db` از قبل داخل بسته با داده کامل هست، همین کافی است. اگر خواستید از صفر شروع کنید:

```bash
rm db/custom.db
npm run db:migrate   # ساخت دیتابیس از مسیر Migration استاندارد (docs/MIGRATIONS.md)
bun run scripts/seed.ts && bun run scripts/seed-blog.ts
ADMIN_PHONE=09121234567 ADMIN_PASSWORD='<رمز قوی حداقل ۱۰ کاراکتر>' bun run scripts/seed-admin.ts
```

### روش ۴ — Docker (کل استک: اپ + Realtime)

```bash
docker compose up -d --build
# اپ روی :3000 و سرویس Realtime روی :3003 (loopback) و :3004 (داخلی)
```

ساخت «تک‌سرویسی» هر ایمیج — Stage آخر Dockerfile سرویس Realtime است،
بنابراین build بدون target الزاماً ایمیج فروشگاه نمی‌سازد؛ برای هر
سرویس target صریح بدهید (سرور بدون Secretهای واقعی بالا نمی‌آید —
fail-fast؛ کلیدها را از قبل در فایل .env کنار compose بسازید):

```bash
# .env — یک‌بار بسازید (نیازی به commit نیست):
#   printf 'JWT_SECRET=%s\nWS_INTERNAL_SECRET=%s\nENCRYPTION_KEY=%s\n' \
#     "$(openssl rand -hex 32)" "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > .env
docker build --target runner   -t digistore-app .      # ایمیج فروشگاه
docker build --target realtime -t digistore-realtime . # ایمیج Realtime
docker run -d -p 3000:3000 --env-file .env \
  -v digistore-data:/app/db -v digistore-uploads:/app/public/uploads \
  digistore-app
# Realtime تک‌سرویسی (فقط loopback):
docker run -d --env-file .env -p 127.0.0.1:3003:3003 digistore-realtime
```

> هر دو سرویس با کاربر غیر root (کاربر آمادهٔ `bun` با UID 1000 در
> ایمیج پایه `oven/bun:1`) اجرا می‌شوند.

---

## 👤 حساب‌های آزمایشی و مدیر

| نقش | شماره موبایل | رمز |
|---|---|---|
| مشتری دمو | `09121234567` | `demo1234` |

> هیچ حساب مدیریتی پیش‌فرضی وجود ندارد. مدیر فقط با Secret ساخته می‌شود:
>
> ```bash
> ADMIN_PHONE=09121234567 ADMIN_PASSWORD='<رمز قوی>' bun scripts/seed-admin.ts
> # یا ADMIN_PHONE_FILE / ADMIN_PASSWORD_FILE (Docker Secret)
> ```
>
> رمز باید حداقل ۱۰ کاراکتر و شامل حرف و رقم باشد؛ در لاگ نمایش داده نمی‌شود
> و هیچ حساب کاربری موجودی به‌صورت خودکار به مدیر ارتقا نمی‌یابد.

کدهای تخفیف فعال: `DIGI15` · `WELCOME100` · `DIGI30` · `MOBILE500` · `NOROOZ25`

---

## 🧙 ویزارد نصاب تعاملی

پس از اجرای سایت، آدرس **`/install`** ویزارد نصب گرافیکی را باز می‌کند با ۴ محیط:

- 🐧 **VPS لینوکس** — اسکریپت کامل نصب + systemd + Nginx
- 🪟 **ویندوز سرور** — PowerShell + سرویس‌سازی
- 🌐 **هاست اشتراکی (cPanel)** — راهنمای گام‌به‌گام + اسکریپت آماده
- 💻 **لوکال** — ۴ روش (یک‌کلیکی / دستی / npm / Docker)

ویزارد، اسکریپت نصب را متناسب با انتخاب شما (حتی شماره مدیر دلخواه) تولید و قابل کپی می‌کند. (در production به‌صورت پیش‌فرض خاموش است — `INSTALL_ENABLED`)

---

## 🖥 استقرار روی VPS لینوکس (Ubuntu/Debian)

```bash
# ۱) پیش‌نیازها
sudo apt update && sudo apt install -y nginx
curl -fsSL https://bun.sh/install | bash

# ۲) سورس و وابستگی‌ها
sudo mkdir -p /opt/digistore && sudo chown $USER /opt/digistore
# سورس را در /opt/digistore باز کنید، سپس:
cd /opt/digistore
bun install

# ۳) پیکربندی
npm run setup:env        # .env با کلیدهای تصادفی
nano .env                # DATABASE_URL و NEXT_PUBLIC_SITE_URL را تنظیم کنید

# ۴) بیلد پروداکشن
npm run build            # خروجی: .next/standalone

# ۵) سرویس systemd
sudo tee /etc/systemd/system/digistore.service <<'EOF'
[Unit]
Description=DigiStore
After=network.target

[Service]
WorkingDirectory=/opt/digistore
EnvironmentFile=/opt/digistore/.env
Environment=NODE_ENV=production
Environment=PORT=3000
ExecStart=/root/.bun/bin/bun .next/standalone/server.js
Restart=always
User=www-data

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now digistore
```

**پروکسی معکوس Nginx** (`/etc/nginx/sites-available/digistore`):

```nginx
server {
    listen 80;
    server_name shop.example.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # سرویس Realtime (چت/اعلان زنده) — اختیاری
    location /realtime/ {
        proxy_pass http://127.0.0.1:3003/;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

سپس: `sudo ln -s … /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx` و برای SSL: `sudo apt install certbot python3-certbot-nginx && sudo certbot --nginx`

> برای اجرای سرویس Realtime به‌صورت دائمی: `bun mini-services/realtime/index.ts` را در یک systemd unit دوم اجرا کنید (الگوی بالا).

---

## 🪟 استقرار روی ویندوز سرور

```powershell
# راه‌اندازی با بیلد پروداکشن
powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1 -Prod -NoRealtime
```

برای اجرای دائمی به‌عنوان سرویس، یکی از دو راه:

- **NSSM**: `nssm install digistore "C:\Users\...\bun.exe" ".next\standalone\server.js"`
- **pm2**: `npm i -g pm2 && pm2 start .next/standalone/server.js --name digistore && pm2 save`

جلوی برنامه می‌توانید **IIS با URL Rewrite + ARR** یا **Nginx for Windows** بگذارید.

---

## 🌐 استقرار روی هاست اشتراکی (cPanel)

هاست باید قابلیت **«Setup Node.js App»** داشته باشد (مثل اغلب هاست‌های ایرانی با LiteSpeed/CloudLinux).

1. cPanel → **Setup Node.js App** → Create Application (Node 20+، ریشه `digistore`، دامنه)
2. سورس این بسته را (بدون `node_modules`) در پوشه اپ آپلود کنید
3. در صفحه Node.js App روی **Run NPM Install** بزنید
4. از ترمینال cPanel: `npm run setup:env` و در صورت دیتابیس خالی `npm run db:migrate` (یا ارتقای ایمن نسخه موجود — همان دستور)
5. Startup file را روی `.next/standalone/server.js` بگذارید و اپ را Restart کنید
6. اگر منابع هاست برای `npm run build` کافی نبود، روی لوکال بیلد بگیرید و فقط `.next/standalone` را آپلود کنید

**محدودیت‌های هاست اشتراکی:** اتصال WebSocket پایدار معمولاً ممکن نیست (چت زنده و اعلان لحظه‌ای غیرفعال می‌شود)، SQLite کاملاً سازگار است، برای ترافیک بالا به VPS مهاجرت کنید.

---

## 🗄 دیتابیس

- **پیش‌فرض:** SQLite در `db/custom.db` — بدون هیچ تنظیمی کار می‌کند؛ داده کامل داخل همین بسته است
- **PostgreSQL (برای production پرمترافیک):**

```bash
bash scripts/setup-postgres.sh                  # ساخت دیتابیس + pg schema
bun run scripts/migrate-to-pg.ts               # انتقال داده از SQLite به PG
# سپس در .env:
# DATABASE_URL=postgresql://user:pass@127.0.0.1:5432/digistore
```

**بکاپ و بازیابی:**

```bash
npm run backup                  # بکاپ روزانه (دیتابیس + رسانه‌ها — نگهداری ۷ نسخه)
bun scripts/backup/backup.ts adhoc   # بکاپ بدون حذف قدیمی‌ها
bash scripts/backup/restore.sh  # بازیابی آخرین بکاپ (دیتابیس + رسانه با --yes)
bun scripts/backup/restore-test.ts   # تست بازیابی ایزوله + ۳۰+ بررسی سلامت
```

جزئیات بیشتر: `docs/BACKUP.md` و `docs/MIGRATIONS.md` — ضمناً اگر `db/custom.db` پاک/خالی شود، هنگام `npm run dev` به‌طور خودکار از بکاپ‌ها بازیابی می‌شود (db-guard).

---

## 📂 ساختار پروژه

```
├── src/
│   ├── app/                  # صفحات App Router + API routes (۵۰+ اندپوینت)
│   ├── components/
│   │   ├── digistore/        # فروشگاه + InstallWizard + صفحه‌ساز (builder/)
│   │   ├── admin/            # پنل مدیریت (۲۵+ ماژول + صفحه‌ساز + SeoPanel)
│   │   ├── seller/           # پنل فروشنده
│   │   └── ui/               # کامپوننت‌های shadcn/ui
│   ├── lib/                  # منطق کسب‌وکار (پرداخت، سئو، پیامک، ایمیل، امنیت…)
│   └── store/                # وضعیت Zustand
├── prisma/                   # اسکیمای SQLite + پوشه migrations (نسخه‌بندی‌شده)
├── prisma-pg/                # اسکیمای PostgreSQL + migrations مستقل
├── db/custom.db              # دیتابیس (با داده کامل)
├── scripts/                  # راه‌اندازی، seed، بکاپ، تست
│   ├── setup-local.sh/.ps1   # نصب یک‌کلیکی لوکال
│   ├── db/                   # Migration Runner امن (migrate/push-dev/reset-dev)
│   └── backup/               # سیستم بکاپ/بازیابی
├── mini-services/realtime/   # سرویس چت/اعلان زنده (Socket.io)
├── docker/ + Dockerfile + docker-compose.yml
└── docs/guides/              # جزوه‌های PDF (نصب، امکانات، فناوری)
```

---

## 🔐 چک‌لیست امنیتی production

- [ ] `JWT_SECRET` و `WS_INTERNAL_SECRET` جدید (هرگز از کلیدهای نمونه استفاده نکنید)
- [ ] `INSTALL_ENABLED=false` — ویزارد `/install` خاموش
- [ ] `SIMULATE_PAYMENTS=false` — صفحه بانک شبیه‌سازی خاموش
- [ ] `DEV_API_ENABLED=false`
- [ ] `TRUSTED_PROXIES` را فقط روی IP پروکسی خودتان بگذارید
- [ ] `REDIS_URL` برای rate-limit توزیع‌شده (در صورت چند instance)
- [ ] رمز مدیر را تغییر دهید و HTTPS را فعال کنید

---

## 🩺 عیب‌یابی سریع

| مشکل | راه‌حل |
|---|---|
| سرور بالا نمی‌آید | `.env` را چک کنید → `npm run setup:env` |
| پورت ۳۰۰۰ اشغال است | `npx next dev -p 3001` |
| خطای Prisma client | `npm run db:generate` و ری‌استارت |
| دیتابیس خالی شد | `npm run dev` — بازیابی خودکار از backups/daily |
| صفحه فارسی به‌هم‌ریخته | فونت وزیرمتن از CDN بارگذاری می‌شود؛ اینترنت را چک کنید |

</div>
