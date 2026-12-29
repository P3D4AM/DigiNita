# =============================================================
#  DigiStore Windows Native — توابع مشترک اسکریپت‌های مدیریت
#  اجرای مستقیم روی ویندوز با Bun + SQLite (بدون Docker)
#
#  این فایل به‌صورت dot-source توسط بقیه اسکریپت‌ها استفاده
#  می‌شود و به‌تنهایی اجرا نمی‌شود.
#  سازگار با Windows PowerShell 5.1 و PowerShell 7+
#
#  روش جایگزین Docker در پوشهٔ docker-mode/ است.
# =============================================================

# ---------- خروجی رنگی و مرحله‌ای ----------
function Write-Step { param([string]$Text) Write-Host ""; Write-Host ("== " + $Text) -ForegroundColor Cyan }
function Write-Ok   { param([string]$Text) Write-Host ("  [OK] " + $Text) -ForegroundColor Green }
function Write-Info { param([string]$Text) Write-Host ("  [i]  " + $Text) -ForegroundColor Gray }
function Write-Warn2{ param([string]$Text) Write-Host ("  [!]  " + $Text) -ForegroundColor Yellow }
function Write-Fail { param([string]$Text) Write-Host ("  [X]  " + $Text) -ForegroundColor Red }

# ---------- مسیرها ----------
# ریشه بسته = پوشه‌ای که این فایل در آن است (کنار package.json)
function Get-StoreRoot { return $PSScriptRoot }
function Get-EnvFile   { return (Join-Path (Get-StoreRoot) '.env') }
function Get-DbFile    { return (Join-Path (Get-StoreRoot) 'db\custom.db') }
function Get-UploadsDir{ return (Join-Path (Get-StoreRoot) 'public\uploads') }
function Get-LogsDir   { return (Join-Path (Get-StoreRoot) 'logs') }
function Get-RunDir    { return (Join-Path (Get-StoreRoot) 'runtime') }
function Get-LocalBackupDir { return (Join-Path (Get-StoreRoot) 'backups') }
function Get-StandaloneDir { return (Join-Path (Get-StoreRoot) '.next\standalone') }

# ---------- فایل .env ----------
# خواندن یک کلید از فایل .env (فقط مقدار؛ اگر نبود $null)
function Get-EnvValue {
    param([string]$Key)
    $envFile = Get-EnvFile
    if (-not (Test-Path $envFile)) { return $null }
    $line = Get-Content $envFile -Encoding UTF8 |
        Where-Object { $_ -match ('^\s*' + [regex]::Escape($Key) + '\s*=') } |
        Select-Object -First 1
    if (-not $line) { return $null }
    return ($line -replace '^\s*[^=]*=', '').Trim().Trim('"')
}

# نوشتن/به‌روزرسانی یک کلید در .env (اگر نبود اضافه می‌شود)
function Set-EnvValue {
    param([string]$Key, [string]$Value)
    $envFile = Get-EnvFile
    if (Test-Path $envFile) {
        $lines = @(Get-Content $envFile -Encoding UTF8)
        $found = $false
        for ($i = 0; $i -lt $lines.Count; $i++) {
            if ($lines[$i] -match ('^\s*' + [regex]::Escape($Key) + '\s*=')) {
                $lines[$i] = "$Key=$Value"
                $found = $true
                break
            }
        }
        if (-not $found) { $lines += "$Key=$Value" }
        [System.IO.File]::WriteAllLines($envFile, $lines)
    } else {
        [System.IO.File]::WriteAllLines($envFile, @("$Key=$Value"))
    }
}

# ---------- رمزنگاری ----------
# تولید رشته تصادفی هگز (رمزنگاری‌امن) — پیاده‌سازی ضدخطا
# (RandomNumberGenerator انتزاعی + BitConverter؛ سازگار با همهٔ نسخه‌ها)
function New-RandomHex {
    param([int]$Bytes = 32)
    $data = New-Object byte[] $Bytes
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($data) } finally { $rng.Dispose() }
    return ([System.BitConverter]::ToString($data)).Replace('-','').ToLowerInvariant()
}

# ---------- Bun Runtime ----------
# مسیر Bun که Install.ps1 رزرو کرده (برای لانچرهای سرویس — چون حساب SYSTEM
# در PATH کاربر جستجو نمی‌کند، مسیر مطلق باید ذخیره شود)
function Get-CachedBunPath {
    $f = Join-Path (Get-RunDir) 'bun-path.txt'
    if (Test-Path $f) {
        $p = (Get-Content $f -Raw -ErrorAction SilentlyContinue)
        if ($p) { $p = $p.Trim() }
        if ($p -and (Test-Path $p)) { return $p }
    }
    return $null
}
function Set-CachedBunPath {
    param([string]$BunPath)
    New-Item -ItemType Directory -Path (Get-RunDir) -Force | Out-Null
    [System.IO.File]::WriteAllText((Join-Path (Get-RunDir) 'bun-path.txt'), $BunPath)
}

# یافتن Bun با اولویت:
#   ۰) مسیر کش‌شدهٔ نصب   ۱) tools\bun\bun.exe بستهٔ آفلاین
#   ۲) نصب رسمی %USERPROFILE%\.bun\bin\bun.exe   ۳) bun روی PATH
# خروجی: hashtable { Found, Path, Version, Bundled }
function Resolve-Bun {
    $r = @{ Found = $false; Path = ''; Version = ''; Bundled = $false }
    $cached = Get-CachedBunPath
    if ($cached) {
        $r.Found = $true; $r.Path = $cached
        $r.Version = (& $cached --version | Select-Object -First 1)
        return $r
    }
    $bundled = Join-Path (Get-StoreRoot) 'tools\bun\bun.exe'
    if (Test-Path $bundled) {
        $r.Found = $true; $r.Path = $bundled; $r.Bundled = $true
        $r.Version = (& $bundled --version | Select-Object -First 1)
        return $r
    }
    $official = Join-Path $env:USERPROFILE '.bun\bin\bun.exe'
    if (Test-Path $official) {
        $r.Found = $true; $r.Path = $official
        $r.Version = (& $official --version | Select-Object -First 1)
        return $r
    }
    $cmd = Get-Command bun -ErrorAction SilentlyContinue
    if ($cmd) {
        $r.Found = $true; $r.Path = $cmd.Source
        $r.Version = (& bun --version | Select-Object -First 1)
        return $r
    }
    return $r
}

# حداقل نسخهٔ Bun با پشتیبانی رسمی ویندوز
function Test-BunVersionOk {
    param([string]$Version)
    if (-not $Version) { return $false }
    $v = $null
    if (-not [version]::TryParse(($Version -replace '-.*$',''), [ref]$v)) { return $false }
    return ($v -ge [version]'1.1.0')
}

# ---------- تنظیمات شبکه ----------
# پیش‌فرض امن: فقط localhost. پورت/میزبان از .env قابل تغییر است.
function Get-AppHost { $v = Get-EnvValue 'APP_HOST'; if ([string]::IsNullOrWhiteSpace($v)) { return '127.0.0.1' } ; return $v }
function Get-AppPort { $v = Get-EnvValue 'APP_PORT'; $p = 0; if ([int]::TryParse("$v", [ref]$p) -and $p -gt 0) { return $p }; return 3000 }

# ---------- سلامت‌سنجی ----------
# بررسی سلامت اپ (HTTP) — خروجی $true اگر 200
function Test-AppHttp {
    param([int]$TimeoutSec = 10)
    $host_ = Get-AppHost; $port = Get-AppPort
    $url = "http://${host_}:${port}/api/products?perPage=1"
    try {
        $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $TimeoutSec
        return ($resp.StatusCode -eq 200)
    } catch { return $false }
}

# بررسی سلامت Realtime — API داخلی روی 3004 (بدون Docker مستقیم روی همان ماشین)
function Test-RealtimeHealth {
    param([int]$TimeoutSec = 10)
    try {
        $resp = Invoke-WebRequest -Uri 'http://127.0.0.1:3004/health' -UseBasicParsing -TimeoutSec $TimeoutSec
        return ($resp.StatusCode -eq 200)
    } catch { return $false }
}

# انتظار برای سبز شدن سلامت اپ — خروجی $true/$false
function Wait-AppHealthy {
    param([int]$TimeoutSec = 300)
    Write-Info ("انتظار برای پاسخ فروشگاه (حداکثر " + $TimeoutSec + " ثانیه)...")
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if (Test-AppHttp -TimeoutSec 5) { return $true }
        Start-Sleep -Seconds 5
    }
    return $false
}

# انتظار برای سبز شدن سلامت Realtime
function Wait-RealtimeHealthy {
    param([int]$TimeoutSec = 120)
    Write-Info ("انتظار برای سرویس Realtime (حداکثر " + $TimeoutSec + " ثانیه)...")
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if (Test-RealtimeHealth -TimeoutSec 5) { return $true }
        Start-Sleep -Seconds 3
    }
    return $false
}

# اجرای فرمان Native با خروجی/خطای بی‌صدا — بدون دام ۵.۱:
# «خطای stderr ری‌دایرکت‌شده + ErrorActionPreference=Stop = خروج ناگهانی».
# با cmd /c ایزوله می‌شود؛ کد خروج فرمان برگردانده می‌شود (0 = موفق).
# ⚠ مسیرهای مطلق — نصب‌کنندهٔ رسمی Bun ممکن است $env:Path نشست را
# بازنویسی کند (درس ران CI: «schtasks.exe is not recognized»).
function Invoke-NativeQuiet {
    param([Parameter(Mandatory=$true)][string]$CmdLine)
    $cmdExe = Join-Path $env:SystemRoot 'System32\cmd.exe'
    & $cmdExe /c ($CmdLine + ' >nul 2>&1')
    return ($LASTEXITCODE -eq 0)
}
function Get-SchTasksExe { return (Join-Path $env:SystemRoot 'System32\schtasks.exe') }

# ---------- مدیریت سرویس (Task Scheduler + فرایند) ----------
$script:TASK_APP       = 'DigiStoreApp'
$script:TASK_REALTIME  = 'DigiStoreRealtime'

function Test-IsAdmin {
    $id = [Security.Principal.WindowsIdentity]::GetCurrent()
    return (New-Object Security.Principal.WindowsPrincipal($id)).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

# وجود تسک در Task Scheduler
function Test-DigiStoreTask {
    param([string]$TaskName)
    return (Invoke-NativeQuiet ('schtasks.exe /Query /TN "' + $TaskName + '"'))
}

# ثبت سرویس‌ها (idempotent): ONSTART+SYSTEM در حالت Administrator،
# وگرنه ONLOGON با کاربر جاری. خروجی $true/$false
function Register-DigiStoreTasks {
    $root = Get-StoreRoot
    $appRun = Join-Path $root 'DigiStore.AppService.ps1'
    $rtRun  = Join-Path $root 'DigiStore.RealtimeService.ps1'
    foreach ($f in @($appRun, $rtRun)) {
        if (-not (Test-Path $f)) { Write-Fail ("فایل لانچر سرویس نبود: " + $f); return $false }
    }
    $isAdmin = Test-IsAdmin
    # همیشه powershell.exe 5.1 مطلق — حساب SYSTEM مسیرهای کاربر را در PATH ندارد
    $pwsh = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $created = @()
    foreach ($pair in @(@($script:TASK_APP, $appRun), @($script:TASK_REALTIME, $rtRun))) {
        $name = $pair[0]; $file = $pair[1]
        # نقل‌قول‌های تو در تو در /TR باید به‌صورت \" دستی باشند (قرارداد argv ویندوز)؛
        # بدون این، مسیر حاوی فاصله/فارسی در ثبت تسک می‌شکند.
        $tr = '\"' + $pwsh + '\" -NoProfile -ExecutionPolicy Bypass -File \"' + $file + '\"'
        # EAP موقت Continue — دام ۵.۱: stderr ری‌دایرکت‌شده + Stop = خروج ناگهانی
        $prevEAP = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        try {
            $schtasksExe = Get-SchTasksExe
            if ($isAdmin) {
                & $schtasksExe /Create /F /TN $name /TR $tr /SC ONSTART /RU SYSTEM /RL HIGHEST *> $null
            } else {
                & $schtasksExe /Create /F /TN $name /TR $tr /SC ONLOGON *> $null
            }
            $ok = ($LASTEXITCODE -eq 0)
        } finally { $ErrorActionPreference = $prevEAP }
        if (-not $ok) {
            Write-Warn2 ("ثبت تسک " + $name + " ناموفق بود — سرویس با فرایند مخفی اجرا می‌شود (وابسته به نشست).")
            return $false
        }
        $created += $name
    }
    if ($isAdmin) { Write-Ok "تسک‌های ویندوز ثبت شد (اجرای خودکار در بوت، کاربر SYSTEM)" }
    else { Write-Warn2 "تسک‌ها با کاربر جاری ثبت شد (اجرای خودکار هنگام ورود به ویندوز — بدون Administrator)" }
    return $true
}

# حذف تسک‌ها
function Unregister-DigiStoreTasks {
    foreach ($n in @($script:TASK_APP, $script:TASK_REALTIME)) {
        [void](Invoke-NativeQuiet ('schtasks.exe /Delete /F /TN ' + $n))
    }
}

# اجرای سرویس‌ها: ابتدا تسک (پایدار)، در صورت نبود فرایند مخفی مستقیم
function Start-DigiStoreServices {
    foreach ($n in @($script:TASK_APP, $script:TASK_REALTIME)) {
        if (Test-DigiStoreTask $n) {
            $ok = Invoke-NativeQuiet ('schtasks.exe /Run /TN ' + $n)
            if (-not $ok) { Write-Fail ("اجرای تسک " + $n + " ناموفق بود"); return $false }
        } else {
            # fallback: فرایند مخفی مستقیم (وابسته به این نشست)
            $file = if ($n -eq $script:TASK_APP) { 'DigiStore.AppService.ps1' } else { 'DigiStore.RealtimeService.ps1' }
            $psExe = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
            $p = Start-Process -FilePath $psExe `
                -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File',(Join-Path (Get-StoreRoot) $file)) `
                -WorkingDirectory (Get-StoreRoot) -WindowStyle Hidden -PassThru
            if (-not $p) { Write-Fail ("اجرای " + $file + " ناموفق بود"); return $false }
            Write-Warn2 ($n + " با فرایند مخفی اجرا شد (تسک ثبت نشده — بعد از Restart ویندوز خودکار بالا نمی‌آید)")
        }
    }
    return $true
}

# توقف سرویس‌ها (تسک + فرایند)
function Stop-DigiStoreServices {
    foreach ($n in @($script:TASK_APP, $script:TASK_REALTIME)) {
        if (Test-DigiStoreTask $n) { [void](Invoke-NativeQuiet ('schtasks.exe /End /TN ' + $n)) }
    }
    # فرایندهای باقی‌مانده از حالت بدون تسک — از فایل PID
    foreach ($pf in @('app.pid','realtime.pid')) {
        $pidFile = Join-Path (Get-RunDir) $pf
        if (Test-Path $pidFile) {
            $procId = 0
            $txt = (Get-Content $pidFile -Raw -ErrorAction SilentlyContinue)
            if ([int]::TryParse("$txt".Trim(), [ref]$procId) -and $procId -gt 0) {
                # والد (لانچر حلقهٔ ری‌استارت) را «قبل» از بستن فرزند پیدا کن؛
                # وگرنه پس از مرگ فرزند، والد یافت نمی‌شود و بعد از ۵ ثانیه دوباره بالا می‌آید.
                $parentId = $null
                try {
                    $proc = Get-CimInstance Win32_Process -Filter "ProcessId = $procId" -ErrorAction SilentlyContinue
                    if ($proc -and $proc.ParentProcessId) { $parentId = $proc.ParentProcessId }
                } catch {}
                # اول فرزند (bun) بسته شود
                try { Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue } catch {}
                # بعد لانچر (حلقهٔ keep-alive) تا ری‌استارت نکند
                if ($parentId) { try { Stop-Process -Id $parentId -Force -ErrorAction SilentlyContinue } catch {} }
            }
            Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
        }
    }
    # اطمینان: پورت‌های اپ/Realtime آزاد شدند (اگر پروسهٔ یتیم مانده)
    Start-Sleep -Seconds 2
    return $true
}

# آیا سرویس در حال اجراست؟ (بررسی تسک + PID + HTTP)
function Test-DigiStoreServiceRunning {
    param([string]$Which)   # 'app' یا 'realtime'
    if ($Which -eq 'app') {
        if (Test-AppHttp -TimeoutSec 5) { return $true }
        $pidFile = Join-Path (Get-RunDir) 'app.pid'
    } else {
        if (Test-RealtimeHealth -TimeoutSec 5) { return $true }
        $pidFile = Join-Path (Get-RunDir) 'realtime.pid'
    }
    if (Test-Path $pidFile) {
        $procId = 0
        if ([int]::TryParse("$(Get-Content $pidFile -Raw -ErrorAction SilentlyContinue)".Trim(), [ref]$procId) -and $procId -gt 0) {
            return [bool](Get-Process -Id $procId -ErrorAction SilentlyContinue)
        }
    }
    return $false
}

# ---------- اجرای Bun ----------
# اجرای یک اسکریپت/فرمان Bun در ریشه بسته — خروجی $true/$false
# ⚠ نکتهٔ ۵.۱: stderr ری‌دایرکت‌شده + EAP=Stop = خروج ناگهانی؛
# داخل این تابع EAP موقتاً Continue می‌شود تا هشدارهای بی‌خطر bun/prisma
# (که روی stderr می‌آیند) نصب را نکشند و فقط نمایش داده شوند.
# 🔒 نکتهٔ سخت‌گیری (درس ران CI): اگر فرمان Bun اصلاً بالا نیاید
# (CommandNotFound و مانند آن)، $LASTEXITCODE مقدار «قبلی» را نگه می‌دارد
# و نتیجه دروغگو صادر می‌شد. پیش از هر اجرا با یک فرمان سیستمی معلوم،
# کد خروج را روی 9009 می‌گذاریم تا «اجرا نشدن» هرگز با «موفقیت» اشتباه شود.
# خروجی همیشه چاپ می‌شود (نه capture) — مصرف‌کننده فقط $true/$false می‌گیرد.
function Invoke-BunCmd {
    param(
        [Parameter(Mandatory=$true)][string[]]$BunArgs,
        [string]$WorkingDir = ''
    )
    $bun = Resolve-Bun
    if (-not $bun.Found) { Write-Fail 'Bun پیدا نشد — ابتدا .\Install.ps1 را اجرا کنید.'; return $false }
    if ($WorkingDir -eq '') { $WorkingDir = Get-StoreRoot }
    $prevEAP = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $cmdExe = Join-Path $env:SystemRoot 'System32\cmd.exe'
    try {
        Push-Location $WorkingDir
        try {
            $env:NODE_ENV = 'production'
            & $cmdExe /c "exit 9009" | Out-Null   # نشانگر: بالا نیامدن = 9009 ≠ 0
            $out = & $bun.Path @BunArgs 2>&1
            $code = $LASTEXITCODE
            foreach ($line in @($out)) { Write-Host ("  " + "$line") }
            if ($code -ne 0) {
                Write-Fail ("فرمان Bun کد خروج $code داد: bun " + ($BunArgs -join ' '))
                return $false
            }
            return $true
        } finally {
            Remove-Item Env:NODE_ENV -ErrorAction SilentlyContinue
            Pop-Location
        }
    } finally {
        $ErrorActionPreference = $prevEAP
    }
}

# ---------- نمایش ----------
function Show-Urls {
    $host_ = Get-AppHost; $port = Get-AppPort
    Write-Host ""
    Write-Host "  ----------------------------------------" -ForegroundColor Magenta
    if ($host_ -eq '127.0.0.1' -or $host_ -eq 'localhost') {
        Write-Host ("  فروشگاه:    http://localhost:" + $port) -ForegroundColor Magenta
        Write-Host ("  پنل مدیریت: http://localhost:" + $port + "/admin") -ForegroundColor Magenta
    } else {
        Write-Host ("  فروشگاه:    http://" + $host_ + ":" + $port) -ForegroundColor Magenta
        Write-Host ("  پنل مدیریت: http://" + $host_ + ":" + $port + "/admin") -ForegroundColor Magenta
    }
    Write-Host "  ----------------------------------------" -ForegroundColor Magenta
}
