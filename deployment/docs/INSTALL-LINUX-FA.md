# راهنمای نصب روی سرور لینوکسی (VPS) — Digi Store

این راهنما برای بستهٔ `DigiStore-Linux-VPS-<version>.tar.gz` است: استقرار عملیاتی و امن دیجی‌استور روی یک سرور لینوکسی.

---

## ۱) پیش‌نیازها

| پیش‌نیاز | حداقل | توضیح |
|---|---|---|
| توزیع لینوکس | Ubuntu 22.04/24.04 یا Debian 12 (تست‌شده) | توزیع‌های دیگر اگر Docker سالم داشته باشند کار می‌کنند |
| **Docker + Compose v2** | Docker 24+ | تنها پیش‌نیاز نرم‌افزاری؛ `install.sh` بررسی و راهنما می‌دهد |
| رم/دیسک | 1GB RAM / 2GB آزاد | کمتر هم کار می‌کند ولی توصیه نمی‌شود |
| دسترسی | ترمینال سرور (SSH) | مجوز root لازم نیست؛ کاربر باید به گروه `docker` دسترسی داشته باشد |

**نصب Docker** (اگر نیست — `install.sh` هم همین راهنما را نشان می‌دهد):
```bash
# روش رسمی:
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker "$USER"   # سپس خروج و ورود مجدد
# یا: ./install.sh --install-docker  (نصب با تأیید صریح و تعاملی)
```

## ۲) نصب

```bash
# ۱) بسته را روی سرور بگذارید (مثلاً با scp از سیستم خودتان):
#    scp DigiStore-Linux-VPS-*.tar.gz user@SERVER:/opt/
ssh user@SERVER
sudo mkdir -p /opt/digistore && sudo chown "$USER" /opt/digistore
tar -xzf DigiStore-Linux-VPS-*.tar.gz -C /opt/digistore --strip-components=1
cd /opt/digistore

# ۲) نصب (شناسایی توزیع، تولید کلیدهای امن، Build، Health Check):
./install.sh

# ۳) مدیر فروشگاه (توصیه: هم‌زمان با نصب):
./install.sh --admin-phone 09121234567 --admin-password 'YourStrongPass123'
```

خروجی `install.sh` شامل: شناسایی توزیع، بررسی منابع، ساخت `.env` با کلیدهای تصادفی (مجوز 600)، Build ایمیج‌ها، اجرای Migrationهای امن و نتیجهٔ Health Check است.

> ساخت مدیر هم‌زمان: `./install.sh --admin-phone 09121234567 --admin-password 'YourStrongPass123'`

نصب مجدد روی نصب موجود بی‌خطر است (idempotent) و داده‌ها را نگه می‌دارد؛ برای تغییر نسخه از `upgrade.sh` استفاده کنید.

## ۳) بعد از نصب — دسترسی از اینترنت (Reverse Proxy + HTTPS)

پورت‌های اپ **عمداً فقط روی `127.0.0.1`** منتشر شده‌اند (امنیت). برای دسترسی عمومی، یکی از نمونه‌های آمادهٔ پوشهٔ `caddy/` را استفاده کنید:

**گزینهٔ ساده — Caddy (HTTPS خودکار):**
```bash
sudo apt install -y caddy
sudo nano /etc/caddy/Caddyfile          # محتوای caddy/Caddyfile.example را با دامنهٔ خودتان بگذارید
sudo systemctl reload caddy
```

**گزینهٔ Nginx + certbot:**
```bash
sudo cp caddy/nginx.conf.example /etc/nginx/sites-available/digistore.conf
sudo nano /etc/nginx/sites-available/digistore.conf       # دامنه را عوض کنید
sudo ln -s /etc/nginx/sites-available/digistore.conf /etc/nginx/sites-enabled/
sudo certbot --nginx -d shop.example.com
sudo nginx -t && sudo systemctl reload nginx
```

هر دو نمونه Realtime (WebSocket) را هم پوشش می‌دهند (`?XTransformPort=3003`).

> اگر Caddy/Nginx روی همان سرور است، `.env` را باز کنید و `TRUSTED_PROXIES=127.0.0.1/32` را نگه دارید (پیش‌فرض درست است).

## ۴) مدیریت روزمره

```bash
./digistore.sh status     # وضعیت کانتینرها + سلامت
./digistore.sh health     # Health Check هر دو سرویس
./digistore.sh logs app   # لاگ فروشگاه (یا realtime)
./digistore.sh restart    # شروع مجدد + سلامت‌سنجی
./digistore.sh stop       # توقف (داده‌ها حفظ می‌شوند)
./backup.sh               # پشتیبان کامل (دیتابیس + رسانه‌ها + چک‌سام)
./restore.sh backups/<dir>/digistore-<stamp>.db --yes    # بازیابی (تأیید صریح)
./upgrade.sh /path/to/DigiStore-Linux-VPS-<new>           # ارتقا (UPGRADE-FA.md)
```

## ۵) داده‌ها کجا هستند؟

| محل | محتوا |
|---|---|
| Volume `digistore-data` | دیتابیس SQLite (`/app/db/custom.db`) |
| Volume `digistore-uploads` | تصاویر/فایل‌های آپلودی کاربران |
| Volume `digistore-backups` | بکاپ‌های درون‌کانتینری |
| `./backups/` (کنار بسته) | بکاپ‌های خروجی قابل انتقال + `upgrade.log` |
| `./.env` | کلیدهای امنیتی — **جای امن نگه دارید، در بکاپ نیست!** |

## ۶) فایروال

بسته به‌صورت خودکار فایروالتان را تغییر نمی‌دهد. فقط پورت‌های وب (80/443) باید باز باشند؛ پورت‌های 3000/3003/3004 روی اینترنت منتشر نشده‌اند (bind به loopback).
اگر `ufw` دارید:
```bash
sudo ufw allow 80/tcp && sudo ufw allow 443/tcp
```

## ۷) نصب تمیز چگونه تست شده است؟

روی CI (GitHub Actions، ubuntu-latest) این مسیر واقعاً اجرا و تأیید شده: استخراج بسته → `install.sh` از صفر → Migrationهای اولیه → Health → Restart و بررسی ماندگاری داده → Backup → Restore → شبیه‌سازی ارتقا → بررسی bind فقط loopback بودن پورت‌ها. خروجی هر اجرا در تب Actions مخزن قابل مشاهده است.

## ۸) محدودیت‌ها

- چندنمونه‌ای (scale>1) نیازمند `REDIS_URL` است (تنظیم در `.env`).
- استقرار PostgreSQL (به‌جای SQLite پیش‌فرض) ممکن است ولی خارج از این بسته است — مستندات مخزن اصلی را ببینید.
- پس از تغییر دامنه، `NEXT_PUBLIC_SITE_URL` را در `.env` بدهید و `./digistore.sh restart` کنید.
