# =============================================================
#  DigiStore Windows Native — توقف سرویس‌ها
#  استفاده:  .\Stop-DigiStore.ps1
#
#  فقط سرویس‌ها متوقف می‌شوند؛ دیتابیس، تنظیمات، آپلودها و
#  Volume داده‌ها دست نمی‌خورند (هیچ داده‌ای حذف نمی‌شود).
# =============================================================
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — توقف سرویس‌ها (Native)' -ForegroundColor Magenta

Write-Step 'توقف فروشگاه و Realtime'
Stop-DigiStoreServices | Out-Null

Start-Sleep -Seconds 2
$appStopped  = -not (Test-DigiStoreServiceRunning 'app')
$rtStopped   = -not (Test-DigiStoreServiceRunning 'realtime')
if ($appStopped) { Write-Ok 'فروشگاه متوقف شد' } else { Write-Warn2 'فروشگاه هنوز پاسخ می‌دهد — logs\app.log را ببینید' }
if ($rtStopped)  { Write-Ok 'Realtime متوقف شد' } else { Write-Warn2 'Realtime هنوز پاسخ می‌دهد' }
if ($appStopped -and $rtStopped) { Write-Ok 'تمام سرویس‌ها متوقف شدند (داده‌ها دست‌نخورده‌اند)' }

Write-Info 'اجرای مجدد: .\Start-DigiStore.ps1'
