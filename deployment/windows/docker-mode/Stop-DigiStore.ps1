# =============================================================
#  DigiStore Windows — توقف سرویس‌ها
#  استفاده:  .\Stop-DigiStore.ps1
#
#  ⚠ داده‌ها در Docker Volumeهای مانا (digistore-data /
#     digistore-uploads / digistore-backups) هستند و با این
#     توقف «حذف نمی‌شوند». هیچ‌کدام از اسکریپت‌های این بسته
#     Volumeها را حذف نمی‌کنند.
# =============================================================
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — توقف سرویس‌ها' -ForegroundColor Magenta

$docker = Test-DockerReady
if (-not $docker.Engine) {
    Write-Fail 'Docker Engine روشن نیست — چیزی برای توقف نیست.'
    exit 0
}

if (-not (Test-StoreRunning)) {
    Write-Info 'سرویس‌های Digi Store در حال اجرا نیستند.'
    exit 0
}

Write-Step 'توقف کانتینرها (بدون حذف داده‌ها)'
$ok = Invoke-Compose @('stop')
if (-not $ok) {
    Write-Fail 'توقف ناموفق بود — خروجی بالا را ببینید.'
    exit 1
}
Write-Ok 'هر دو سرویس متوقف شدند.'
Write-Info 'داده‌ها (دیتابیس/رسانه‌ها/بکاپ‌ها) در Volumeهای مانا محفوظ‌اند.'
Write-Info 'شروع مجدد: .\Start-DigiStore.ps1'
