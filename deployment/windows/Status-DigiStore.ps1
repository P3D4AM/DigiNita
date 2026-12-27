# =============================================================
#  DigiStore Windows — وضعیت سرویس‌ها
#  استفاده:  .\Status-DigiStore.ps1
# =============================================================
$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — وضعیت سرویس‌ها' -ForegroundColor Magenta

$docker = Test-DockerReady
if (-not $docker.Docker) {
    Write-Fail 'Docker نصب نیست — .\Start-DigiStore.ps1 راهنمای نصب را نشان می‌دهد.'
    exit 1
}
if (-not $docker.Engine) {
    Write-Fail 'Docker Engine روشن نیست — Docker Desktop را باز کنید.'
    exit 1
}

Write-Step 'کانتینرها'
Invoke-Compose @('ps') | Out-Null

Write-Step 'سلامت فروشگاه (HTTP روی پورت 3000)'
if (Test-StoreRunning) {
    if (Test-AppHttp -TimeoutSec 10) { Write-Ok 'فروشگاه در حال اجراست و پاسخ 200 می‌دهد' }
    else { Write-Warn2 'کانتینر اجراست ولی HTTP هنوز پاسخ نمی‌دهد (در حال بوت/Migration؟)' }
    Write-Step 'سلامت Realtime (پورت داخلی 3004)'
    if (Test-RealtimeHealth) { Write-Ok 'Realtime سالم است' }
    else { Write-Warn2 'Realtime پاسخ سلامت نداد — .\Logs-DigiStore.ps1 -Service realtime' }
} else {
    Write-Info 'سرویس‌ها اجرا نمی‌شوند — شروع: .\Start-DigiStore.ps1'
}

Write-Step 'داده‌های مانا (Volumeها)'
Invoke-Compose @('volume','ls') | Out-Null

Write-Host ''
Write-Info 'آخرین بکاپ محلی: ' -NoNewline
if (Test-Path (Get-LocalBackupDir)) {
    $latest = Get-ChildItem (Get-LocalBackupDir) -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
    if ($latest) { Write-Host $latest.Name -ForegroundColor White } else { Write-Host 'هنوز بکاپی گرفته نشده (.\Backup-DigiStore.ps1)' }
} else {
    Write-Host 'هنوز بکاپی گرفته نشده (.\Backup-DigiStore.ps1)'
}
