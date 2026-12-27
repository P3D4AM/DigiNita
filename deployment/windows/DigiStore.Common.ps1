# =============================================================
#  DigiStore Windows — توابع مشترک اسکریپت‌های مدیریت
#  این فایل به‌صورت dot-source توسط بقیه اسکریپت‌ها استفاده می‌شود
#  و به‌تنهایی اجرا نمی‌شود.
#
#  سازگار با Windows PowerShell 5.1 و PowerShell 7+
# =============================================================

# خروجی رنگی و مرحله‌ای
function Write-Step { param([string]$Text) Write-Host ""; Write-Host ("== " + $Text) -ForegroundColor Cyan }
function Write-Ok   { param([string]$Text) Write-Host ("  [OK] " + $Text) -ForegroundColor Green }
function Write-Info { param([string]$Text) Write-Host ("  [i]  " + $Text) -ForegroundColor Gray }
function Write-Warn2{ param([string]$Text) Write-Host ("  [!]  " + $Text) -ForegroundColor Yellow }
function Write-Fail { param([string]$Text) Write-Host ("  [X]  " + $Text) -ForegroundColor Red }

# ریشه بسته = پوشه‌ای که این فایل در آن است (docker-compose.yml هم همان‌جاست)
function Get-StoreRoot { return $PSScriptRoot }

# تولید رشته تصادفی هگز (رمزنگاری‌امن)
function New-RandomHex {
    param([int]$Bytes = 32)
    $rng = [System.Security.Cryptography.RNGCryptoServiceProvider]::Create()
    $data = New-Object byte[] $Bytes
    try { $rng.GetBytes($data) } finally { $rng.Dispose() }
    $sb = New-Object System.Text.StringBuilder
    foreach ($b in $data) { [void]$sb.Append($b.ToString('x2')) }
    return $sb.ToString()
}

# مسیر فایل .env
function Get-EnvFile { return (Join-Path (Get-StoreRoot) '.env') }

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

# آیا docker نصب است و Engine روشن است؟
# خروجی: hashtable { Docker=$true/$false; Engine=$true/$false; Compose=$true/$false; Detail=... }
function Test-DockerReady {
    $r = @{ Docker = $false; Engine = $false; Compose = $false; Detail = '' }

    $cmd = Get-Command docker -ErrorAction SilentlyContinue
    if (-not $cmd) {
        $r.Detail = 'docker not found'
        return $r
    }
    $r.Docker = $true

    # Engine روشن است؟ (docker info خطای غیرصفر می‌دهد اگر Desktop خاموش باشد)
    & docker info --format '{{.ServerVersion}}' *>$null
    if ($LASTEXITCODE -ne 0) {
        $r.Detail = 'engine not running'
        return $r
    }
    $r.Engine = $true

    & docker compose version *>$null
    if ($LASTEXITCODE -ne 0) {
        $r.Detail = 'compose v2 not available'
        return $r
    }
    $r.Compose = $true
    return $r
}

# اجرای docker compose در ریشه بسته — خروجی $true/$false
function Invoke-Compose {
    param([Parameter(Mandatory=$true)][string[]]$ComposeArgs)
    Push-Location (Get-StoreRoot)
    try {
        & docker compose @ComposeArgs 2>&1 | ForEach-Object { "$_" }
        if ($LASTEXITCODE -ne 0) { return $false }
        return $true
    } finally {
        Pop-Location
    }
}

# آیا پروژه در حال اجراست؟ (حداقل یک کانتینر در حالت running)
function Test-StoreRunning {
    Push-Location (Get-StoreRoot)
    try {
        $out = & docker compose ps --format json 2>$null
        if ($LASTEXITCODE -ne 0) { return $false }
        # compose v2 یک آبجکت JSON یا آرایه می‌دهد — پارس دفاعی
        $text = ($out | Out-String).Trim()
        if ([string]::IsNullOrWhiteSpace($text)) { return $false }
        try {
            $parsed = $text | ConvertFrom-Json
        } catch { return $false }
        $items = @($parsed)
        foreach ($it in $items) {
            if ($it.State -eq 'running' -or $it.Status -match 'running' -or $it.Running -eq $true) { return $true }
        }
        return $false
    } finally {
        Pop-Location
    }
}

# بررسی سلامت اپ از بیرون (HTTP) — خروجی $true اگر 200
function Test-AppHttp {
    param([int]$TimeoutSec = 10)
    $url = 'http://localhost:3000/api/products?perPage=1'
    try {
        $resp = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec $TimeoutSec
        return ($resp.StatusCode -eq 200)
    } catch {
        return $false
    }
}

# بررسی سلامت سرویس Realtime (پروب داخل کانتینر روی پورت داخلی 3004)
function Test-RealtimeHealth {
    $ok = Invoke-Compose @('exec','-T','realtime','bun','-e',"fetch('http://127.0.0.1:3004/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))")
    return $ok
}

# انتظار برای سبز شدن سلامت اپ — خروجی $true/$false
function Wait-AppHealthy {
    param([int]$TimeoutSec = 300)
    Write-Info ("انتظار برای آماده شدن فروشگاه (حداکثر " + $TimeoutSec + " ثانیه)...")
    $deadline = (Get-Date).AddSeconds($TimeoutSec)
    while ((Get-Date) -lt $deadline) {
        if (Test-AppHttp -TimeoutSec 5) { return $true }
        Start-Sleep -Seconds 5
    }
    return $false
}

# مسیر پوشه بکاپ محلی (کنار بسته)
function Get-LocalBackupDir { return (Join-Path (Get-StoreRoot) 'backups') }

# نمایش آدرس‌ها
function Show-Urls {
    Write-Host ""
    Write-Host "  ----------------------------------------" -ForegroundColor Magenta
    Write-Host "  فروشگاه:    http://localhost:3000" -ForegroundColor Magenta
    Write-Host "  پنل مدیریت: http://localhost:3000/admin" -ForegroundColor Magenta
    Write-Host "  ----------------------------------------" -ForegroundColor Magenta
}
