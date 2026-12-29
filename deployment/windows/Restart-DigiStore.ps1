# =============================================================
#  DigiStore Windows Native — راه‌اندازی مجدد سرویس‌ها
#  استفاده:  .\Restart-DigiStore.ps1
# =============================================================
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — راه‌اندازی مجدد (Native)' -ForegroundColor Magenta

Write-Step 'توقف'
Stop-DigiStoreServices | Out-Null
Start-Sleep -Seconds 2
Write-Ok 'متوقف شد'

Write-Step 'اجرا'
$envFile = Get-EnvFile
if (Test-Path $envFile) { Copy-Item $envFile (Join-Path (Get-StandaloneDir) '.env') -Force }
$started = Start-DigiStoreServices
if (-not $started) { exit 1 }

$appOk = Wait-AppHealthy -TimeoutSec 240
$rtOk  = Wait-RealtimeHealthy -TimeoutSec 120

Write-Host ''
if ($appOk) { Write-Ok 'فروشگاه راه‌اندازی مجدد شد و پاسخ 200 می‌دهد' }
else { Write-Fail 'فروشگاه پس از راه‌اندازی مجدد پاسخ نداد — .\Logs-DigiStore.ps1'; exit 1 }
if ($rtOk) { Write-Ok 'Realtime سالم است' } else { Write-Warn2 'Realtime آماده نشد (فروشگاه مستقل کار می‌کند)' }

Show-Urls
