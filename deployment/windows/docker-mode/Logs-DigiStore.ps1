# =============================================================
#  DigiStore Windows — مشاهده لاگ‌ها
#  استفاده:
#    .\Logs-DigiStore.ps1                      (هر دو سرویس، ۱۰۰ خط آخر)
#    .\Logs-DigiStore.ps1 -Service app         (فقط فروشگاه)
#    .\Logs-DigiStore.ps1 -Service realtime    (فقط Realtime)
#    .\Logs-DigiStore.ps1 -Tail 300 -Follow    (لحظه‌ای)
# =============================================================
[CmdletBinding()]
param(
    [ValidateSet('all','app','realtime')]
    [string]$Service = 'all',
    [int]$Tail = 100,
    [switch]$Follow
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — لاگ سرویس‌ها' -ForegroundColor Magenta

$docker = Test-DockerReady
if (-not $docker.Engine) {
    Write-Fail 'Docker Engine روشن نیست.'
    exit 1
}

if (-not (Test-StoreRunning)) {
    Write-Warn2 'سرویس‌ها در حال اجرا نیستند — لاگ‌های آخرین اجرا نمایش داده می‌شوند.'
}

$logArgs = @('logs','--tail', [string]$Tail)
if ($Follow) { $logArgs += '--follow' }

if ($Service -eq 'all') {
    Write-Step 'لاگ فروشگاه (app)'
    [void](Invoke-Compose ($logArgs + @('app')))
    Write-Step 'لاگ Realtime (realtime)'
    [void](Invoke-Compose ($logArgs + @('realtime')))
} else {
    [void](Invoke-Compose ($logArgs + @($Service)))
}

Write-Host ''
Write-Info 'نکته: مقادیر حساس (رمز/توکن/کلید) در لاگ‌ها به‌صورت خودکار ماسک می‌شوند.'
