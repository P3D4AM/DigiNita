# =============================================================
#  DigiStore.AppService.ps1 — لانچر سرویس فروشگاه (Next.js)
#  --------------------------------------------------------------
#  توسط Task Scheduler (تسک DigiStoreApp) یا Start-DigiStore.ps1
#  اجرا می‌شود؛ پنجره‌ای ندارد و به باز ماندن PowerShell وابسته نیست.
#
#  - env را از .env ریشه می‌خواند و به‌صورت متغیر فرایند تزریق می‌کند
#    (HOSTNAME/PORT — پیش‌فرض امن 127.0.0.1:3000 فقط localhost)
#  - .env تازه را به .next\standalone کپی می‌کند (تغییر تنظیمات بدون بیلد)
#  - خروجی را در logs\app.log می‌نویسد (چرخش خودکار در ۱۰MB)
#  - اگر فرایند کرش کند تا ۵ بار در هر ۱۰ دقیقه خودش بالا می‌آید
#  - PID در runtime\app.pid ثبت می‌شود (برای Stop پاک‌سازی اطمینانی)
# =============================================================
$ErrorActionPreference = 'Continue'
$root = $PSScriptRoot

# اجرای هم‌زمان دو نمونه ممنوع
$runDir = Join-Path $root 'runtime'
if (Test-Path (Join-Path $runDir 'app.pid')) {
    $old = 0
    if ([int]::TryParse("$(Get-Content (Join-Path $runDir 'app.pid') -Raw -ErrorAction SilentlyContinue)".Trim(), [ref]$old) -and $old -gt 0) {
        if (Get-Process -Id $old -ErrorAction SilentlyContinue) { exit 0 }
    }
}
New-Item -ItemType Directory -Path $runDir -Force | Out-Null
$logDir = Join-Path $root 'logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null

# ---------- خواندن .env (فقط مقادیر لازم برای اجرای سرویس) ----------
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

$appHost = Read-EnvKey 'APP_HOST' '127.0.0.1'
$appPort = Read-EnvKey 'APP_PORT' '3000'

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
        "[$(Get-Date -Format s)] FATAL: bun not found" | Out-File (Join-Path $logDir 'app.log') -Append -Encoding utf8
        exit 1
    }
}

# ---------- .env تازه → standalone ----------
$standalone = Join-Path $root '.next\standalone'
$serverJs = Join-Path $standalone 'server.js'
if (-not (Test-Path $serverJs)) {
    "[$(Get-Date -Format s)] FATAL: .next\standalone\server.js not found — run Install.ps1 first (build step)" |
        Out-File (Join-Path $logDir 'app.log') -Append -Encoding utf8
    exit 1
}
$rootEnv = Join-Path $root '.env'
if (Test-Path $rootEnv) {
    Copy-Item $rootEnv (Join-Path $standalone '.env') -Force
}

# ---------- چرخش لاگ بزرگ ----------
$logFile = Join-Path $logDir 'app.log'
$eventsFile = Join-Path $logDir 'app.events.log'
foreach ($lf in @($logFile, $eventsFile)) {
    if ((Test-Path $lf) -and ((Get-Item $lf).Length -gt 10MB)) {
        Move-Item $lf ($lf + '.old') -Force
    }
}

# ---------- حلقهٔ اجرای پایدار ----------
# ⚠ آرگومان «server.js» نسبت به WorkingDirectory (=$standalone) است؛
# مسیر کامل نمی‌شود .next\standalone\server.js بدهد چون cwd خودش standalone است
# (درس ران CI: «file not found» و کرش فوری بدون listener روی 3000).
$crashTimes = New-Object System.Collections.Generic.List[datetime]
while ($true) {
    $env:NODE_ENV = 'production'
    $env:HOSTNAME = $appHost          # bind فقط localhost (پیش‌فرض امن)
    $env:PORT = $appPort
    "[$(Get-Date -Format s)] starting digistore app on ${appHost}:${appPort}" | Out-File $eventsFile -Append -Encoding utf8

    $p = Start-Process -FilePath $bun -ArgumentList @('server.js') `
        -WorkingDirectory $standalone -WindowStyle Hidden -PassThru `
        -RedirectStandardOutput $logFile -RedirectStandardError (Join-Path $logDir 'app.err.log')
    "$($p.Id)" | Out-File (Join-Path $runDir 'app.pid') -Encoding ascii -NoNewline

    # منتظر پایان فرایند (Stop سرویس این درخت را کامل می‌کشد)
    Wait-Process -Id $p.Id -ErrorAction SilentlyContinue
    "[$(Get-Date -Format s)] app exited with code $($p.ExitCode)" | Out-File $eventsFile -Append -Encoding utf8

    # ترمز کرش: حداکثر ۵ ری‌استارت در ۱۰ دقیقه
    $now = Get-Date
    while ($crashTimes.Count -gt 0 -and $now.Subtract($crashTimes[0]).TotalMinutes -gt 10) { $crashTimes.RemoveAt(0) }
    if ($crashTimes.Count -ge 5) {
        "[$(Get-Date -Format s)] FATAL: too many crashes (5 in 10min) — giving up. See logs\app.err.log and TROUBLESHOOTING-FA.md" |
            Out-File $eventsFile -Append -Encoding utf8
        Remove-Item (Join-Path $runDir 'app.pid') -Force -ErrorAction SilentlyContinue
        exit 1
    }
    $crashTimes.Add($now) | Out-Null
    Start-Sleep -Seconds 5
}
