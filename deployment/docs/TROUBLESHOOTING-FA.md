# رفع خطاهای رایج — Digi Store

فهرست خطاهای متداول نصب و اجرای هر دو بسته. اگر مشکلی اینجا نبود، لاگ‌ها را ببینید (پایین فایل) و در مخزن GitHub مسئله (Issue) باز کنید.

---

## ویندوز

### «دستور docker پیدا نشد» / Docker نصب نیست
- Docker Desktop را از https://www.docker.com/products/docker-desktop/ نصب کنید (یا `winget install -e --id Docker.DockerDesktop`).
- بعد از نصب، سیستم را Restart کنید و Docker Desktop را باز بگذارید.

### «Docker Engine روشن نیست»
- Docker Desktop را از منوی Start باز کنید و منتظر بمانید آیکون آن سبز شود.
- اگر درخواست فعال‌سازی WSL2 داد، طبق پیام آن پیش بروید (PowerShell as Admin → `wsl --update`).
- سرور پایگاه داکر خاموش است؛ گاهی بعد از آپدیت ویندوز اتفاق می‌افتد — یک‌بار Restart کامل Docker Desktop.

### PowerShell اسکریپت اجرا نمی‌شود («running scripts is disabled»)
- از `Install.bat` استفاده کنید (سیاست اجرا را فقط برای همان فایل Bypass می‌کند)، یا:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Start-DigiStore.ps1
```

### پورت 3000 اشغال است
```powershell
.\Stop-DigiStore.ps1
# در docker-compose.yml مقدار "3000:3000" را به "3001:3000" تغییر دهید
.\Start-DigiStore.ps1
# سپس: http://localhost:3001
```

### Build اول خیلی طول کشید/شکست خورد
- اولین Build وابستگی‌ها را دانلود می‌کند (چند دقیقه بسته به اینترنت). اگر خطای شبکه/registry داد: Docker Desktop → Settings → Docker Engine → DNS را `8.8.8.8` بگذارید و Retry کنید: `.\Start-DigiStore.ps1 -Rebuild`.

### «صفحه باز شد ولی 404/خطای سرور می‌دهد»
- `.\Status-DigiStore.ps1` → اگر کانتینر اجراست ولی HTTP نیست، یعنی Migration اولیه در جریان است؛ یک دقیقه صبر و `.\Logs-DigiStore.ps1` را ببینید (خطای Migration = کانتینر عمداً بالا نمی‌آید: fail-closed).

### حافظه/دیسک کم (WSL2)
- Docker Desktop → Settings → Resources → Memory را حداقل 2GB کنید.

### «بعد از ری‌استارت ویندوز سایت بالا نمی‌آید»
- ابتدا Docker Desktop را باز کنید (Engine بعد از بوت ویندوز خودکار بالا نمی‌آید) بعد `.\Start-DigiStore.ps1`.

---

## لینوکس VPS

### «permission denied while trying to connect to the Docker daemon»
- کاربر شما در گروه docker نیست: `sudo usermod -aG docker "$USER"` سپس **خروج و ورود مجدد**.

### Docker نصب نیست
- `./install.sh --install-docker` (با تأیید صریح) یا نصب رسمی: https://docs.docker.com/engine/install/

### «در فایل .env کلید JWT_SECRET لازم است»
- `.env` ساخته نشده یا خراب است. اگر اولین نصب است: `rm .env && ./install.sh`. اگر نصب فعال دارید، `.env` را از Backup خود بازگردانید (بدون آن داده‌های رمزشده خوانده نمی‌شوند).

### سایت از اینترنت باز نمی‌شود (ولی روی سرور با curl کار می‌کند)
- طبیعی است: پورت‌ها فقط روی loopback منتشر شده‌اند. Reverse Proxy (Caddy/Nginx) را طبق `INSTALL-LINUX-FA.md` راه بیندازید.
- رکورد A دامنه به IP سرور اشاره می‌کند؟ `dig +short example.com`
- فایروال: `sudo ufw status` → 80/443 باز باشند.

### Realtime/چت کار نمی‌کند (پشت Proxy)
- نمونهٔ Proxy شما باید `?XTransformPort=3003` را به `127.0.0.1:3003` ببرد (نمونه‌های آمادهٔ `caddy/` درست تنظیم شده‌اند) و هدر Upgrade WebSocket را رد کند.
- تست: `./digistore.sh health` → هر دو سرویس باید سبز باشند.

### ارتقا «FAILED» شد
- گزارش اسکریپت را بخوانید: `./digistore.sh logs`
- Rollback کد: در `.env` مقدار `DIGISTORE_VERSION` را به نسخهٔ قبل برگردانید و `./digistore.sh restart`.
- Rollback داده: `./restore.sh "backups/<pre-upgrade>/digistore-<stamp>.db" --yes`
- جزئیات کامل: `UPGRADE-FA.md`.

### دیسک پر شد
- لاگ‌های داکر محدود شده‌اند (۱۰MB×3 برای هر سرویس). بکاپ‌های قدیمی `backups/` را آرشیو/حذف کنید. Volume بکاپ درون‌کانتینری هم حالت daily فقط ۷ نسخه نگه می‌دارد.

---

## مشترک

### لاگ‌ها را چطور ببینم؟
```powershell
# ویندوز
.\Logs-DigiStore.ps1 -Service app -Tail 200 -Follow
```
```bash
# لینوکس
./digistore.sh logs app 200
docker compose -f docker-compose.prod.yml logs -f app   # مستقیم
```
> در لاگ‌ها مقادیر حساس (رمز/توکن/کلید/Connection String) به‌صورت خودکار ماسک می‌شوند.

### Migrationها امن‌اند؟
- بله: دیتابیس خالی → نصب استاندارد؛ دیتابیس موجود → ارتقای نسخه‌بندی‌شده + Backup خودکار قبل از تغییر؛ دیتابیس Legacy بدون تاریخچه → Baseline بدون دست‌زدن به داده. هیچ `db push` یا عملیات تخریبی وجود ندارد؛ شکست Migration = توقف کامل Startup (سرور نیمه‌کاره بالا نمی‌آید).

### داده‌های من کجاست و چطور مطمئن شوم پاک نمی‌شوند؟
- دیتابیس در Volume `digistore-data`، رسانه‌ها در `digistore-uploads`، بکاپ‌ها در `digistore-backups` (درون‌کانتینری) و `./backups/` (خروجی).
- هیچ اسکریپتی در بسته‌ها Volumeها را حذف نمی‌کند. حذف کامل عمداً فقط با دستور صریح `docker volume rm ...` (مستند در INSTALL-WINDOWS-FA.md) انجام می‌شود.

### نام کاربری/رمز مدیر را فراموش کردم
- یک مدیر جدید بسازید (idempotent): ویندوز `.\Start-DigiStore.ps1 -AdminPhone 09... -AdminPassword '...'` / لینوکس `./install.sh --admin-phone 09... --admin-password '...'` سپس Restart.
