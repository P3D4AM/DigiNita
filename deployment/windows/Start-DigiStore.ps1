# =============================================================
#  DigiStore Windows Native — اجرای فروشگاه
#  استفاده:  .\Start-DigiStore.ps1
#            .\Start-DigiStore.ps1 -NoBrowser   (مرورگر باز نشود)
#
#  سرویس‌ها با Task Scheduler اجرا می‌شوند — به باز ماندن این پنجره
#  وابسته نیستند (پیش‌نیاز: یک بار Install.ps1 اجرا شده باشد).
# =============================================================
[CmdletBinding()]
param(
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — اجرای سرویس‌ها (Native)' -ForegroundColor Magenta

# ---------- پیش‌نیاز ----------
$bun = Resolve-Bun
if (-not $bun.Found) {
    Write-Fail 'Bun پیدا نشد — ابتدا .\Install.ps1 را اجرا کنید.'
    exit 1
}
$serverJs = Join-Path (Get-StandaloneDir) 'server.js'
if (-not (Test-Path $serverJs)) {
    Write-Fail 'Build موجود نیست (.next\standalone\server.js) — ابتدا .\Install.ps1'
    exit 1
}
if (-not (Test-Path (Get-EnvFile))) {
    Write-Fail 'فایل .env موجود نیست — ابتدا .\Install.ps1'
    exit 1
}

# ---------- اجرا ----------
Write-Step 'راه‌اندازی فروشگاه و Realtime'
if (Test-DigiStoreServiceRunning 'app') { Write-Ok 'فروشگاه از قبل در حال اجراست' }
if (Test-DigiStoreServiceRunning 'realtime') { Write-Ok 'Realtime از قبل در حال اجراست' }

if (-not (Test-DigiStoreServiceRunning 'app') -or -not (Test-DigiStoreServiceRunning 'realtime')) {
    # .env تازه داخل standalone (تغییر تنظیمات بدون بیلد اعمال شود)
    $envFile = Get-EnvFile
    if (Test-Path $envFile) { Copy-Item $envFile (Join-Path (Get-StandaloneDir) '.env') -Force }
    $started = Start-DigiStoreServices
    if (-not $started) { exit 1 }
}

# ---------- سلامت — هر سرویس مستقل ----------
$appOk = Wait-AppHealthy -TimeoutSec 240
$rtOk  = Wait-RealtimeHealthy -TimeoutSec 120

Write-Host ''
if ($appOk) { Write-Ok 'فروشگاه در حال اجراست و پاسخ 200 می‌دهد' }
else {
    Write-Fail 'فروشگاه پاسخ نداد — لاگ: .\Logs-DigiStore.ps1 | عیب‌یابی: TROUBLESHOOTING-FA.md'
    exit 1
}
if ($rtOk) { Write-Ok 'Realtime سالم است (چت/اعلان زنده)' }
else { Write-Warn2 'Realtime آماده نشد — فروشگاه کار می‌کند اما چت/اعلان زنده غیرفعال است' }

Show-Urls
Write-Info 'وضعیت: .\Status-DigiStore.ps1 | توقف: .\Stop-DigiStore.ps1 | لاگ: .\Logs-DigiStore.ps1'

if (-not $NoBrowser) {
    try { Start-Process ("http://localhost:" + (Get-AppPort)) } catch { Write-Warn2 'مرورگر باز نشد — آدرس را دستی باز کنید' }
}
