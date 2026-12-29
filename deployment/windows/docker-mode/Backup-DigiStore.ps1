# =============================================================
#  DigiStore Windows — پشتیبان‌گیری کامل (دیتابیس + رسانه‌ها)
#  استفاده:
#    .\Backup-DigiStore.ps1                 (بکاپ adhoc با تاریخ/ساعت)
#    .\Backup-DigiStore.ps1 -Label "before-edit"
#
#  خروجی: پوشه backups\<yyyy-MM-dd-HHmmss>[-label] کنار این اسکریپت، شامل:
#    - digistore-<stamp>.db            (اسنپ‌شات تراکنشی SQLite با VACUUM INTO)
#    - digistore-<stamp>.db.sha256     (چک‌سام)
#    - digistore-<stamp>.meta.json     (نسخه Schema/زمان/حجم)
#    - digistore-media-<stamp>.tar.gz[.sha256]   (رسانه‌های public/uploads)
#
#  ⚠ Secretها (JWT_SECRET و…) هرگز داخل بکاپ نیستند —
#     برای Restore کامل روی سیستم جدید، فایل .env هم نگه دارید.
# =============================================================
[CmdletBinding()]
param(
    [string]$Label = ''
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — پشتیبان‌گیری' -ForegroundColor Magenta

$docker = Test-DockerReady
if (-not $docker.Engine) {
    Write-Fail 'Docker Engine روشن نیست — ابتدا .\Start-DigiStore.ps1'
    exit 1
}
if (-not (Test-StoreRunning)) {
    Write-Fail 'سرویس فروشگاه در حال اجرا نیست — برای بکاپ باید روشن باشد (.\Start-DigiStore.ps1).'
    exit 1
}

# فهرست فایل‌های قبلی — برای تشخیص فایل‌های تازه
function Get-RemoteBackupFiles {
    Push-Location (Get-StoreRoot)
    try {
        $out = & docker compose exec -T app sh -c 'ls -1 /app/backups/adhoc 2>/dev/null' 2>$null
        if ($LASTEXITCODE -ne 0) { return @() }
        return @($out | Where-Object { $_ -match '\S' })
    } finally { Pop-Location }
}

$before = Get-RemoteBackupFiles

Write-Step 'گرفتن بکاپ داخل کانتینر (VACUUM INTO + رسانه‌ها)'
$ok = Invoke-Compose @('exec','-T','app','bun','scripts/backup/backup.ts','adhoc')
if (-not $ok) {
    Write-Fail 'بکاپ داخل کانتینر ناموفق بود — خروجی بالا را ببینید.'
    exit 1
}

$after = Get-RemoteBackupFiles
$newFiles = @($after | Where-Object { $before -notcontains $_ })
if ($newFiles.Count -eq 0) {
    Write-Warn2 'فایل جدیدی ساخته نشد (بکاپ قبلاً همین لحظه گرفته شده بود) — جدیدترین فایل‌ها کپی می‌شوند.'
    # جدیدترین مجموعه بر اساس نام (شامل timestamp مرتب‌شده)
    $sorted = @($after | Where-Object { $_ -match '^digistore-.*\.db$' } | Sort-Object -Descending)
    if ($sorted.Count -eq 0) {
        Write-Fail 'هیچ فایل بکاپی در کانتینر یافت نشد.'
        exit 1
    }
    $stampBase = ($sorted[0] -replace '^digistore-','') -replace '\.db$',''
    $newFiles = @($after | Where-Object { $_ -match $stampBase })
}

# پوشه مقصد
$stamp = Get-Date -Format 'yyyy-MM-dd-HHmmss'
if ($Label -ne '') { $stamp = $stamp + '-' + ($Label -replace '[^A-Za-z0-9._-]','_') }
$dest = Join-Path (Get-LocalBackupDir) $stamp
New-Item -ItemType Directory -Path $dest -Force | Out-Null

Write-Step ('کپی به ' + $dest)
foreach ($f in $newFiles) {
    $target = Join-Path $dest $f
    $copied = Invoke-Compose @('cp', ("app:/app/backups/adhoc/" + $f), $target)
    if (-not $copied) {
        Write-Fail ('کپی ناموفق: ' + $f)
        exit 1
    }
}
Write-Ok ($newFiles.Count.ToString() + ' فایل کپی شد')

# ---------- راستی‌آزمایی sha256 ----------
Write-Step 'راستی‌آزمایی چک‌سام (SHA-256)'
$verified = 0
$failed = @()
foreach ($f in $newFiles) {
    $sumFile = Join-Path $dest ($f + '.sha256')
    if (Test-Path $sumFile) {
        $expected = (Get-Content $sumFile -Encoding UTF8 -Raw).Trim() -split '\s+' | Select-Object -First 1
        $actual = (Get-FileHash (Join-Path $dest $f) -Algorithm SHA256).Hash.ToLower()
        if ($expected -and ($expected.ToLower() -eq $actual)) {
            $verified++
            Write-Ok ($f + ' — sha256 مطابقت دارد')
        } else {
            $failed += $f
            Write-Fail ($f + ' — sha256 مطابقت ندارد!')
        }
    }
}
if ($failed.Count -gt 0) {
    Write-Fail 'بکاپ کپی شد ولی چک‌سام برخی فایل‌ها نخورد — این پوشه را معتبر فرض نکنید!'
    exit 1
}

# ---------- خلاصه نتیجه ----------
Write-Step 'نتیجه'
$total = 0
Get-ChildItem $dest -File | ForEach-Object { $total += $_.Length }
Write-Ok ('مقصد: ' + $dest)
Write-Ok ('حجم کل: ' + [math]::Round($total/1MB, 2) + ' مگابایت')
Write-Ok ('چک‌سام تأییدشده: ' + $verified.ToString() + ' فایل')
Write-Host ''
Write-Info 'بازیابی:  .\Restore-DigiStore.ps1 -BackupFile "<مسیر digistore-....db>" [-MediaFile "<مسیر digistore-media-....tar.gz>"] -Confirm'
Write-Info 'انتقال به سیستم دیگر: کل پوشه backups و فایل .env را با هم منتقل کنید (BACKUP-RESTORE-FA.md)'
