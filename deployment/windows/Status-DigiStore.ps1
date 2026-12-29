# =============================================================
#  DigiStore Windows Native — وضعیت سرویس‌ها (مستقل برای هر سرویس)
#  استفاده:  .\Status-DigiStore.ps1
# =============================================================
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — وضعیت (Native)' -ForegroundColor Magenta

$root = Get-StoreRoot
$appHost = Get-AppHost; $appPort = Get-AppPort

# ---------- سرویس ۱: فروشگاه ----------
Write-Step ('سرویس ۱/۲ — فروشگاه Next.js  (http://' + $appHost + ':' + $appPort + ')')
$appRunning = Test-DigiStoreServiceRunning 'app'
if ($appRunning -and (Test-AppHttp -TimeoutSec 8)) {
    Write-Ok 'در حال اجرا — پاسخ HTTP 200'
} elseif ($appRunning) {
    Write-Warn2 'فرایند بالا است ولی HTTP هنوز پاسخ نمی‌دهد (در حال بوت؟ چند لحظه بعد دوباره بررسی کنید)'
} else {
    Write-Info 'متوقف است — اجرا: .\Start-DigiStore.ps1'
}
# تسک پایدار
if (Test-DigiStoreTask $script:TASK_APP) {
    Write-Ok 'سرویس ویندوز (Task Scheduler) ثبت است — پس از Restart ویندوز خودکار بالا می‌آید'
} else {
    Write-Warn2 'تسک ویندوز ثبت نشده — برنامه به نشست کاربر وابسته است (Install.ps1 را با Administrator اجرا کنید)'
}

# ---------- سرویس ۲: Realtime ----------
Write-Step 'سرویس ۲/۲ — Realtime (WebSocket 3003 / API داخلی 3004)'
$rtRunning = Test-DigiStoreServiceRunning 'realtime'
if ($rtRunning -and (Test-RealtimeHealth -TimeoutSec 8)) {
    Write-Ok 'در حال اجرا — سلامت OK (/health)'
} elseif ($rtRunning) {
    Write-Warn2 'فرایند بالا است ولی /health پاسخ نمی‌دهد — logs\realtime.log را ببینید'
} else {
    Write-Info 'متوقف است — چت/اعلان زنده غیرفعال است (فروشگاه مستقل کار می‌کند)'
    Write-Host '    اجرای Realtime: .\Start-DigiStore.ps1' -ForegroundColor Gray
}
if (Test-DigiStoreTask $script:TASK_REALTIME) { Write-Ok 'تسک ویندوز Realtime ثبت است' }

# ---------- دسترسی شبکه ----------
Write-Step 'دسترسی شبکه'
if ($appHost -eq '127.0.0.1' -or $appHost -eq 'localhost') {
    Write-Ok 'فروشگاه فقط روی localhost در دسترس است (پیش‌فرض امن)'
} else {
    Write-Warn2 ('میزبان ' + $appHost + ' — فروشگاه از بیرون این ماشین قابل دسترسی است (تنظیم آگاهانهٔ شما)')
}
$rtHost = [string](Get-EnvValue 'REALTIME_HOST')
if ([string]::IsNullOrWhiteSpace($rtHost) -or $rtHost -eq '127.0.0.1') {
    Write-Ok 'Realtime فقط روی localhost در دسترس است'
} else {
    Write-Warn2 ('Realtime روی ' + $rtHost + ' می‌گیررد — از بیرون قابل دسترسی است')
}

# ---------- داده‌ها ----------
Write-Step 'داده‌ها'
$db = (Get-EnvValue 'DATABASE_URL') -replace '^file:','' -replace '/','\'
if ([string]::IsNullOrWhiteSpace($db)) { $db = Get-DbFile }
if (Test-Path $db) {
    $size = [math]::Round((Get-Item $db).Length / 1MB, 1)
    Write-Ok ('دیتابیس: ' + $db + '  (' + $size + ' MB)')
} else {
    Write-Warn2 ('فایل دیتابیس پیدا نشد: ' + $db)
}
$uploads = Get-UploadsDir
if (Test-Path $uploads) {
    $n = (Get-ChildItem $uploads -Recurse -File -ErrorAction SilentlyContinue | Measure-Object).Count
    Write-Ok ('آپلودها: ' + $uploads + '  (' + $n + ' فایل)')
}
Write-Info 'لاگ‌ها: logs\ | بکاپ‌ها: backups\'

# آخرین بکاپ
$latest = $null
if (Test-Path (Get-LocalBackupDir)) {
    $latest = Get-ChildItem (Get-LocalBackupDir) -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
}
Write-Host ''
if ($latest) { Write-Info ('آخرین بکاپ: ' + $latest.Name) }
else { Write-Info 'هنوز بکاپی گرفته نشده — .\Backup-DigiStore.ps1' }
