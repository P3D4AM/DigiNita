# =============================================================
#  دیجی‌استور CMS — راه‌اندازی لوکال یک‌کلیکی (Windows PowerShell)
#  استفاده:  PowerShell را باز کنید و:
#    cd C:\path\to\digistore
#    powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1
#
#  این اسکریپت به‌صورت idempotent است — هر بار اجرایش بی‌خطر است:
#  ✓ Bun را در صورت نبود نصب می‌کند
#  ✓ وابستگی‌ها را نصب می‌کند
#  ✓ .env با کلیدهای امنیتی می‌سازد (اگر نباشد)
#  ✓ دیتابیس SQLite را می‌سازد + داده نمونه (فقط اگر خالی باشد)
#  ✓ مدیر توسعه را با ADMIN_PHONE/ADMIN_PASSWORD می‌سازد (بدون رمز پیش‌فرض)
#
#  فلگ‌ها:
#    -Prod            بعد از آماده‌سازی، بیلد پروداکشن + اجرای start
#    -NoRealtime      سرویس Realtime (چت/اعلان زنده) را اجرا نکند
#    -ResetDb         دیتابیس را از نو می‌سازد (داده‌ها پاک می‌شوند!)
# =============================================================
param(
  [switch]$Prod,
  [switch]$NoRealtime,
  [switch]$ResetDb
)
$ErrorActionPreference = "Continue"

function Step($t) { Write-Host "`n========================================" -ForegroundColor Cyan; Write-Host "  $t" -ForegroundColor Cyan; Write-Host "========================================" -ForegroundColor Cyan }
function Ok($t)   { Write-Host "  [OK] $t" -ForegroundColor Green }
function Warn2($t){ Write-Host "  [!]  $t" -ForegroundColor Yellow }
function Fail($t) { Write-Host "  [X]  $t" -ForegroundColor Red; exit 1 }

Set-Location (Join-Path $PSScriptRoot "..")

Write-Host "  دیجی‌استور CMS — راه‌اندازی لوکال (ویندوز)" -ForegroundColor Magenta

# ---------- ۱) Bun ----------
Step "۱/۶ — بررسی Bun"
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
  Warn2 "Bun نصب نیست — نصب می‌کنیم…"
  powershell -NoProfile -Command "irm bun.sh/install.ps1 | iex"
  $env:Path += ";$env:USERPROFILE\.bun\bin"
}
if (Get-Command bun -ErrorAction SilentlyContinue) { Ok "Bun $(bun --version)" } else { Fail "Bun نصب نشد — از npm استفاده کنید: npm install && npx prisma migrate deploy && npm run dev" }

# ---------- ۲) وابستگی‌ها ----------
Step "۲/۶ — نصب وابستگی‌ها"
bun install
Ok "وابستگی‌ها آماده است"

# ---------- ۳) .env ----------
Step "۳/۶ — فایل .env (کلیدهای امنیتی)"
bun run setup:env
if ((Test-Path ".env") -and ((Get-Content ".env" -Raw) -match "JWT_SECRET=\S+") -and ((Get-Content ".env" -Raw) -match "WS_INTERNAL_SECRET=\S+")) {
  Ok ".env سالم است (کلیدهای امنیتی حاضرند)"
} else {
  Fail ".env ساخته نشد — دستی اجرا کنید: bun run setup:env"
}
if (-not ((Get-Content ".env" -Raw) -match "DATABASE_URL=")) {
  Add-Content ".env" 'DATABASE_URL="file:./db/custom.db"'
  Ok "DATABASE_URL اضافه شد"
}

# ---------- ۴) دیتابیس ----------
Step "۴/۶ — دیتابیس + داده نمونه"
if ($ResetDb) {
  Warn2 "⚠ -ResetDb: دیتابیس از نو ساخته می‌شود…"
  if (Test-Path "db\custom.db") { Remove-Item "db\custom.db" -Force }
}
if ((-not (Test-Path "db\custom.db")) -or ((Get-Item "db\custom.db" -ErrorAction SilentlyContinue).Length -eq 0)) {
  bun run db:migrate
  bun run scripts/seed.ts
  bun run scripts/seed-blog.ts
  Ok "دیتابیس ساخته شد + داده نمونه (محصولات/بلاگ)"
} else {
  Ok "دیتابیس موجود است — دست نمی‌زنیم (برای بازسازی: -ResetDb)"
}

# ---------- ۵) مدیر ----------
Step "۵/۶ — مدیر توسعه (بدون رمز پیش‌فرض)"
# مقادیر از Secret/محیط خوانده می‌شود؛ در تعامل با کاربر پرسیده می‌شود
if (-not $env:ADMIN_PHONE) { $env:ADMIN_PHONE = Read-Host "  شماره موبایل مدیر (09xxxxxxxxx)" }
if (-not $env:ADMIN_PASSWORD) {
  $sec = Read-Host "  رمز مدیر (حداقل ۱۰ کاراکتر)" -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
}
bun run scripts/seed-admin.ts
Remove-Item Env:\ADMIN_PASSWORD -ErrorAction SilentlyContinue
Ok "مدیر توسعه آماده شد — شماره: $env:ADMIN_PHONE"

# ---------- ۶) اجرا ----------
Step "۶/۶ — اجرا"
$jobs = @()
if (-not $NoRealtime) {
  Push-Location "mini-services\realtime"
  $jobs += Start-Process -PassThru -NoNewWindow bun -ArgumentList "run","dev"
  Pop-Location
  Ok "سرویس Realtime (چت/اعلان زنده) روی ws://localhost:3003"
}

if ($Prod) {
  Step "بیلد پروداکشن (تست واقعی دیپلوی لوکال)"
  bun run build
  Ok "بیلد کامل شد — اجرای production روی پورت ۳۰۰۰"
  $jobs += Start-Process -PassThru -NoNewWindow bun -ArgumentList "run","start"
} else {
  $jobs += Start-Process -PassThru -NoNewWindow bun -ArgumentList "run","dev"
}

Start-Sleep -Seconds 6
try {
  $r = Invoke-WebRequest -Uri "http://localhost:3000/api/products?perPage=1" -UseBasicParsing -TimeoutSec 15
  Ok "فروشگاه بالا آمد: http://localhost:3000 (پاسخ $($r.StatusCode))"
} catch {
  Warn2 "سرور هنوز آماده نیست — چند لحظه صبر کنید و http://localhost:3000 را رفرش کنید"
  Warn2 "لاگ: tail dev.log یا dev-server لاگ ترمینال"
}

Write-Host ""
Write-Host "  ════════════════════════════════════════" -ForegroundColor Green
Write-Host "   دیجی‌استور لوکال آماده است! 🎉" -ForegroundColor Green
Write-Host "  ════════════════════════════════════════" -ForegroundColor Green
Write-Host ""
Write-Host "   فروشگاه:     http://localhost:3000"
Write-Host "   پنل مدیریت:  http://localhost:3000/admin"
Write-Host "   مدیر:        $env:ADMIN_PHONE (رمز در لاگ نمایش داده نمی‌شود)"
Write-Host "   WebSocket:   ws://localhost:3003"
Write-Host ""
Write-Host "   توقف: پنجره را ببندید یا Ctrl+C" -ForegroundColor Yellow
Write-Host ""
Wait-Process -Id ($jobs.Id) -ErrorAction SilentlyContinue
