# =============================================================
#  DigiStore Windows — شروع مجدد سرویس‌ها
#  استفاده:  .\Restart-DigiStore.ps1
#            .\Restart-DigiStore.ps1 -Rebuild    (ساخت مجدد اجباری ایمیج)
#
#  تفاوت با Start: کانتینرها را با تنظیمات روز (شامل تغییرات .env)
#  بازسازی می‌کند و سلامت را بررسی می‌کند.
# =============================================================
[CmdletBinding()]
param(
    [switch]$Rebuild
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — شروع مجدد' -ForegroundColor Magenta

$docker = Test-DockerReady
if (-not $docker.Engine) {
    Write-Fail 'Docker Engine روشن نیست — ابتدا Docker Desktop را باز کنید.'
    exit 1
}

if (-not (Test-Path (Join-Path (Get-StoreRoot) '.env'))) {
    Write-Fail '.env پیدا نشد — ابتدا .\Start-DigiStore.ps1 را اجرا کنید.'
    exit 1
}

Write-Step 'بازسازی/راه‌اندازی کانتینرها (تغییرات .env اعمال می‌شود)'
$composeArgs = @('up','-d','--build')
if ($Rebuild) { $composeArgs += '--no-cache' }
$ok = Invoke-Compose $composeArgs
if (-not $ok) {
    Write-Fail 'راه‌اندازی ناموفق بود — .\Logs-DigiStore.ps1 را ببینید.'
    exit 1
}
Write-Ok 'کانتینرها بالا آمدند'

if (Wait-AppHealthy -TimeoutSec 300) { Write-Ok 'فروشگاه سالم است' }
else {
    Write-Warn2 'فروشگاه هنوز پاسخ کامل نداد — چند لحظه بعد .\Status-DigiStore.ps1 را ببینید.'
}
Show-Urls
