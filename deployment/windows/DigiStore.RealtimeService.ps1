# =============================================================
#  DigiStore.RealtimeService.ps1 — لانچر سرویس Realtime
#  --------------------------------------------------------------
#  توسط Task Scheduler (تسک DigiStoreRealtime) یا Start-DigiStore.ps1
#  اجرا می‌شود؛ پنجره‌ای ندارد و به باز ماندن PowerShell وابسته نیست.
#
#  - WebSocket روی 3003 و API داخلی روی 3004 (پورت WS قراردادی است؛
#    API با REALTIME_API_PORT از .env قابل تغییر است)
#  - bind پیش‌فرض 127.0.0.1 (فقط localhost) — با REALTIME_HOST از .env
#  - خودش .env ریشه را می‌خواند (../../.env نسبت به mini-services/realtime)
#  - لاگ در logs\realtime.log + ری‌استارت خودکار (حداکثر ۵ بار در ۱۰ دقیقه)
# =============================================================
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot
$rtDir = Join-Path $root 'mini-services\realtime'

# اجرای هم‌زمان دو نمونه ممنوع
$runDir = Join-Path $root 'runtime'
if (Test-Path (Join-Path $runDir 'realtime.pid')) {
    $old = 0
    if ([int]::TryParse("$(Get-Content (Join-Path $runDir 'realtime.pid') -Raw -ErrorAction SilentlyContinue)".Trim(), [ref]$old) -and $old -gt 0) {
        if (Get-Process -Id $old -ErrorAction SilentlyContinue) { exit 0 }
    }
}
New-Item -ItemType Directory -Path $runDir -Force | Out-Null
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

# ---------- یافتن Bun (اول مسیر کش‌شدهٔ نصب — حساب SYSTEM در PATH کاربر جستجو نمی‌کند) ----------
$runDir0 = Join-Path $root 'runtime'
$bun = $null
$cached = Join-Path $runDir0 'bun-path.txt'
if (Test-Path $cached) { $p0 = (Get-Content $cached -Raw).Trim(); if ($p0 -and (Test-Path $p0)) { $bun = $p0 } }
if (-not $bun) { $bun = Join-Path $root 'tools\bun\bun.exe' }
if (-not (Test-Path $bun)) { $bun = Join-Path $env:USERPROFILE '.bun\bin\bun.exe' }
if (-not (Test-Path $bun)) {
    $cmd = Get-Command bun -ErrorAction SilentlyContinue
    if ($cmd) { $bun = $cmd.Source } else {
        "[$(Get-Date -Format s)] FATAL: bun not found" | Out-File (Join-Path $logDir 'realtime.log') -Append -Encoding utf8
        exit 1
    }
}
if (-not (Test-Path (Join-Path $rtDir 'index.ts'))) {
    "[$(Get-Date -Format s)] FATAL: mini-services\realtime\index.ts not found" |
        Out-File (Join-Path $logDir 'realtime.log') -Append -Encoding utf8
    exit 1
}
if (-not (Test-Path (Join-Path $rtDir 'node_modules'))) {
    "[$(Get-Date -Format s)] FATAL: realtime deps missing — run Install.ps1 first" |
        Out-File (Join-Path $logDir 'realtime.log') -Append -Encoding utf8
    exit 1
}

# ---------- bind امن فقط localhost (مگر کاربر عمداً تغییر داده باشد) ----------
function Read-EnvKey {
    param([string]$Key, [string]$Default = '')
    $f = Join-Path $root '.env'
    if (-not (Test-Path $f)) { return $Default }
    $line = Get-Content $f -Encoding UTF8 -ErrorAction SilentlyContinue |
        Where-Object { $_ -match ('^\s*' + [regex]::Escape($Key) + '\s*=') } | Select-Object -First 1
    if (-not $line) { return $Default }
    $v = ($line -replace '^\s*[^=]*=', '').Trim().Trim('"')
    if ([string]::IsNullOrWhiteSpace($v)) { return $Default }
    return $v
}
$env:REALTIME_HOST = Read-EnvKey 'REALTIME_HOST' '127.0.0.1'
$apiPort = Read-EnvKey 'REALTIME_API_PORT' '3004'
$env:REALTIME_API_PORT = $apiPort

# ---------- چرخش لاگ بزرگ ----------
$logFile = Join-Path $logDir 'realtime.log'
if ((Test-Path $logFile) -and ((Get-Item $logFile).Length -gt 10MB)) {
    Move-Item $logFile (Join-Path $logDir 'realtime.log.old') -Force
}

# ---------- حلقهٔ اجرای پایدار ----------
$crashTimes = New-Object System.Collections.Generic.List[datetime]
while ($true) {
    "[$(Get-Date -Format s)] starting realtime service (bind $($env:REALTIME_HOST), api :$apiPort)" |
        Out-File $logFile -Append -Encoding utf8
    $p = Start-Process -FilePath $bun -ArgumentList @('index.ts') `
        -WorkingDirectory $rtDir -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $logFile -RedirectStandardError (Join-Path $logDir 'realtime.err.log')
    "$($p.Id)" | Out-File (Join-Path $runDir 'realtime.pid') -Encoding ascii -NoNewline

    Wait-Process -Id $p.Id -ErrorAction SilentlyContinue
    "[$(Get-Date -Format s)] realtime exited with code $($p.ExitCode)" | Out-File $logFile -Append -Encoding utf8

    $now = Get-Date
    while ($crashTimes.Count -gt 0 -and $now.Subtract($crashTimes[0]).TotalMinutes -gt 10) { $crashTimes.RemoveAt(0) }
    if ($crashTimes.Count -ge 5) {
        "[$(Get-Date -Format s)] FATAL: too many crashes (5 in 10min) — giving up. See logs\realtime.err.log" |
            Out-File $logFile -Append -Encoding utf8
        Remove-Item (Join-Path $runDir 'realtime.pid') -Force -ErrorAction SilentlyContinue
        exit 1
    }
    $crashTimes.Add($now) | Out-Null
    Start-Sleep -Seconds 5
}
