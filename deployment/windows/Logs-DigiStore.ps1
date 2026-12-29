# =============================================================
#  DigiStore Windows Native — مشاهده لاگ سرویس‌ها
#  استفاده:
#    .\Logs-DigiStore.ps1                 (آخرین ۵۰ خط هر دو سرویس)
#    .\Logs-DigiStore.ps1 -Service app    (فروشگاه)
#    .\Logs-DigiStore.ps1 -Service realtime
#    .\Logs-DigiStore.ps1 -Tail 200       (تعداد خط بیشتر)
#    .\Logs-DigiStore.ps1 -Follow        (پایان‌نامه — Ctrl+C برای خروج)
#    .\Logs-DigiStore.ps1 -Errors        (فقط خطاها از *.err.log)
# =============================================================
[CmdletBinding()]
param(
    [ValidateSet('app','realtime','all')][string]$Service = 'all',
    [int]$Tail = 50,
    [switch]$Follow,
    [switch]$Errors
)
$ErrorActionPreference = 'Continue'
. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

function Show-Log {
    param([string]$Name, [string]$File)
    Write-Host ""
    Write-Host ("===== " + $Name + " — " + $File) -ForegroundColor Cyan
    if (-not (Test-Path $File)) {
        Write-Host "  (لاگی نیست — سرویس احتمالا هنوز اجرا نشده)" -ForegroundColor Gray
        return
    }
    if ($Follow) { Get-Content $File -Tail $Tail -Wait }
    else { Get-Content $File -Tail $Tail }
}

$logs = Get-LogsDir
$services = @('app','realtime')
if ($Service -ne 'all') { $services = @($Service) }

foreach ($s in $services) {
    if ($Errors) {
        Show-Log -Name ($s + ' (خطاها)') -File (Join-Path $logs ($s + '.err.log'))
    } else {
        Show-Log -Name $s -File (Join-Path $logs ($s + '.log'))
    }
}
Write-Host ""
Write-Info 'نصب: logs\install-*.log | چرخش خودکار لاگ در ۱۰MB (*.log.old)'
