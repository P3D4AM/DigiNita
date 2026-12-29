# رفع خطاهای رایج — Digi Store

فهرست خطاهای متداول نصب و اجرای هر دو بسته. اگر مشکلی اینجا نبود، لاگ‌ها را ببینید (پایین فایل) و در مخزن GitHub مسئله (Issue) باز کنید.

---

## ویندوز — نصب Native (روش اصلی، بدون Docker)

### «Bun پیدا نشد» یا نصب رسمی Bun خطا داد
- Install.ps1 خودش Bun را از bun.sh نصب می‌کند؛ اگر خطا داد دستی:
  `powershell -c "irm bun.sh/install.ps1 | iex"`
- بعد از نصب دستی، **پنجرهٔ جدید** باز کنید و دوباره `Install.bat` را اجرا کنید (PATH تازه لازم است).
- نصب دستی و آفلاین: فایل `bun-windows-x64.zip` را از https://bun.sh دانلود، باز کنید و `bun.exe` را در `tools\bun\bun.exe` بسته قرار دهید.

### «نسخهٔ Bun قدیمی است»
- Bun نسخهٔ 1.1.0 به بالا برای ویندوز لازم است: `bun --version` را چک کنید و از https://bun.sh به‌روز کنید.

### «Install.ps1 اجرا نمی‌شود» (running scripts is disabled)
- از `Install.bat` استفاده کنید (سیاست اجرا را فقط برای همان فایل Bypass می‌کند — تغییر سیستمی نیست)، یا:
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Install.ps1
```

### «Migration ناموفق بود» بعد از نصب
- نصب سالم متوقف شده؛ دیتابیس شما در وضعیت نیمه‌تغییریافته رها نشده (Migrationها تراکنشی‌اند).
- Backup قبل از ارتقا در `backups\pre-migrate\` موجود است.
- اگر LEGACY ناقص بوده (پیام «امضای Migration ناتمام»): دیتابیس با Migrationهای این نسخه هم‌خوان نیست — از بکاپ قدیمی‌تر خودتان استفاده کنید یا از پشتیبانی بخواهید.
- جزئیات خطا در `logs\install-*.log` هست؛ `TROUBLESHOOTING-FA.md` همین فایل.

### «Build پروداکشن» طول می‌کشد یا خطای حافظه داد
- بار اول ۲ تا ۵ دقیقه طبیعی است. اگر RAM کم است، بقیهٔ برنامه‌ها را ببندید و دوباره `Install.bat` را اجرا کنید (از همان‌جا ادامه می‌یابد).

### فروشگاه بالا نیامد («فروشگاه پاسخ نداد»)
```powershell
.\Logs-DigiStore.ps1 -Errors        # خطاها
.\Logs-DigiStore.ps1 -Service app -Tail 100
.\Status-DigiStore.ps1
```
- پرکاربردترین علت‌ها: پورت 3000 اشغال (پایین)، `.env` ناقص، آنتی‌ویروس که `bun.exe` را محدود کرده (پایین).

### Realtime بالا نیامد ولی فروشگاه سالم است
- چت/اعلان زنده غیرفعال است ولی فروشگاه کار می‌کند:
```powershell
.\Logs-DigiStore.ps1 -Service realtime -Errors
.\Status-DigiStore.ps1
.\Restart-DigiStore.ps1
```
- علت رایج: `.env` بدون `WS_INTERNAL_SECRET` یا اشغال بودن پورت 3003/3004.

### پورت 3000/3003/3004 اشغال است
- در `.env` مقدار `APP_PORT` را عوض کنید (مثلاً 3005) و `.\Restart-DigiStore.ps1`.
- پورت 3003 (WebSocket) قراردادی است؛ اگر اشغال است برنامهٔ آن پورت را ببندید.

### آنتی‌ویروس/Windows Defender روی bun.exe هشدار داد
- مسیر استثنا: پوشهٔ نصب دیجی‌استور (شامل `tools\bun\bun.exe` و `node_modules`). Bun یک Runtime رسمی و open-source است (bun.sh).

### «بیش از یک فایل دیتابیس پیدا شد» — نصب متوقف شد
- عمداً! برای جلوگیری از انتخاب اشتباه. در پوشهٔ نصب فقط یک دیتابیس نگه دارید: `db\custom.db` (یا `DATABASE_URL` را در `.env` روی مسیر درست تنظیم کنید) و بقیه را به پوشهٔ دیگری منتقل کنید.

### پس از Restart ویندوز برنامه بالا نیامد
- اگر Install را بدون Administrator اجرا کرده‌اید، تسک‌ها «هنگام ورود» ثبت‌اند: یک‌بار وارد ویندوز شوید یا دستی `.\Start-DigiStore.ps1`.
- اگر با Administrator نصب کرده‌اید: `schtasks /Query /TN DigiStoreApp` را چک کنید؛ نبود یعنی تسک‌ها پاک شده‌اند — یک‌بار `Install.ps1` را دوباره اجرا کنید (Idempotent است).
- وضعیت واقعی را `.\Status-DigiStore.ps1` نشان می‌دهد.

### از LAN به فروشگاه دسترسی ندارم
- پیش‌فرض عمداً فقط localhost است. برای باز کردن (با آگاهی از ریسک): در `.env` → `APP_HOST=0.0.0.0` و `REALTIME_HOST=0.0.0.0`، سپس `.\Restart-DigiStore.ps1` و باز کردن پورت در Firewall بر عهدهٔ شماست.

---

## ویندوز — روش جایگزین Docker (پوشهٔ docker-mode)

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
