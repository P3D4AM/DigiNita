# =============================================================
#  DigiStore Windows — بازیابی نسخه پشتیبان
#  استفاده:
#    .\Restore-DigiStore.ps1 -BackupFile "backups\2026-01-01-120000\digistore-2026-01-01T11-59-59.db" -Confirm
#    .\Restore-DigiStore.ps1 -BackupFile ... -MediaFile "...\digistore-media-....tar.gz" -Confirm
#
#  ایمنی:
#    - بدون -Confirm (یا پاسخ منفی به سؤال) هیچ چیزی جایگزین نمی‌شود.
#    - قبل از جایگزینی، از وضعیت فعلی بکاپ ایمنی گرفته می‌شود.
#    - چک‌سام فایل‌ها پیش از بازیابی راستی‌آزمایی می‌شود.
#    - رسانه‌های فعلی هم پیش از جایگزینی بکاپ ایمنی می‌گیرند.
# =============================================================
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$BackupFile,
    [string]$MediaFile = '',
    [switch]$Confirm
)

$ErrorActionPreference = 'Stop'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — بازیابی نسخه پشتیبان' -ForegroundColor Magenta

$docker = Test-DockerReady
if (-not $docker.Engine) {
    Write-Fail 'Docker Engine روشن نیست — ابتدا .\Start-DigiStore.ps1'
    exit 1
}
if (-not (Test-StoreRunning)) {
    Write-Fail 'سرویس‌ها باید در حال اجرا باشند (.\Start-DigiStore.ps1).'
    exit 1
}

# ---------- اعتبارسنجی فایل‌ها ----------
$BackupFile = (Resolve-Path $BackupFile -ErrorAction Stop).Path
if (-not (Test-Path $BackupFile)) { Write-Fail 'فایل بکاپ پیدا نشد.'; exit 1 }
if ($BackupFile -notlike '*.db') {
    Write-Fail 'فایل بکاپ SQLite باید پسوند .db داشته باشد.'
    exit 1
}
if ($MediaFile -ne '') {
    $MediaFile = (Resolve-Path $MediaFile -ErrorAction Stop).Path
    if (-not (Test-Path $MediaFile)) { Write-Fail 'فایل رسانه پیدا نشد.'; exit 1 }
}

# اگر رسانه داده نشد، خودکار جفتش را پیدا کن
if ($MediaFile -eq '') {
    $stampPart = (Split-Path $BackupFile -Leaf) -replace '^digistore-',''
    $stampPart = $stampPart -replace '\.db$',''
    $autoMedia = Join-Path (Split-Path $BackupFile) ('digistore-media-' + $stampPart + '.tar.gz')
    if (Test-Path $autoMedia) {
        $MediaFile = $autoMedia
        Write-Info ('فایل رسانه متناظر پیدا شد: ' + (Split-Path $MediaFile -Leaf))
    }
}

# ---------- راستی‌آزمایی چک‌سام ----------
Write-Step 'راستی‌آزمایی چک‌سام (SHA-256)'
foreach ($f in @(@($BackupFile) + @($MediaFile) | Where-Object { $_ -ne '' })) {
    $sumFile = ($f + '.sha256')
    if (Test-Path $sumFile) {
        $expected = (Get-Content $sumFile -Encoding UTF8 -Raw).Trim() -split '\s+' | Select-Object -First 1
        $actual = (Get-FileHash $f -Algorithm SHA256).Hash.ToLower()
        if (-not ($expected -and ($expected.ToLower() -eq $actual))) {
            Write-Fail ('چک‌سام مطابقت ندارد — فایل خراب/دستکاری‌شده: ' + $f)
            exit 1
        }
        Write-Ok ((Split-Path $f -Leaf) + ' — sha256 مطابقت دارد')
    } else {
        Write-Warn2 ('فایل چک‌سام کنار ' + (Split-Path $f -Leaf) + ' نیست — بدون راستی‌آزمایی ادامه می‌دهیم.')
    }
}

# ---------- تأیید صریح ----------
Write-Step 'تأیید بازیابی'
if (-not $Confirm) {
    Write-Host ''
    Write-Host ('  فایل: ' + (Split-Path $BackupFile -Leaf)) -ForegroundColor Yellow
    if ($MediaFile -ne '') { Write-Host ('  رسانه: ' + (Split-Path $MediaFile -Leaf)) -ForegroundColor Yellow }
    Write-Host '  ⚠ دیتابیس و رسانه‌های «فعلی» با این نسخه جایگزین می‌شوند.' -ForegroundColor Yellow
    Write-Host '  (از وضعیت فعلی، بکاپ ایمنی گرفته می‌شود)' -ForegroundColor Yellow
    $answer = Read-Host '  برای ادامه YES تایپ کنید'
    if ($answer -cne 'YES') {
        Write-Info 'لغو شد — هیچ تغییری انجام نشد.'
        exit 0
    }
} else {
    Write-Info '-Confirm داده شده — بدون سؤال ادامه می‌دهیم.'
}

# ---------- بکاپ ایمنی از وضعیت فعلی ----------
Write-Step 'بکاپ ایمنی از وضعیت فعلی (قبل از جایگزینی)'
& (Join-Path $PSScriptRoot 'Backup-DigiStore.ps1') -Label 'pre-restore'
if ($LASTEXITCODE -ne 0) {
    Write-Fail 'بکاپ ایمنی ناموفق بود — بازیابی متوقف شد (وضعیت فعلی دست‌نخورده است).'
    exit 1
}

# ---------- کپی فایل‌ها به داخل کانتینر ----------
Write-Step 'انتقال فایل بکاپ به کانتینر'
$copiedDb = Invoke-Compose @('cp', $BackupFile, 'app:/tmp/restore.db')
if (-not $copiedDb) { Write-Fail 'کپی دیتابیس به کانتینر ناموفق بود.'; exit 1 }
$restoreArgs = @('exec','-T','app','bash','scripts/backup/restore.sh','/tmp/restore.db','--target','file:/app/db/custom.db','--yes')
if ($MediaFile -ne '') {
    $copiedMedia = Invoke-Compose @('cp', $MediaFile, 'app:/tmp/restore-media.tar.gz')
    if (-not $copiedMedia) { Write-Fail 'کپی رسانه به کانتینر ناموفق بود.'; exit 1 }
    $restoreArgs += @('--media','/tmp/restore-media.tar.gz')
}
Write-Ok 'فایل‌ها منتقل شدند'

# ---------- اجرای بازیابی داخل کانتینر ----------
Write-Step 'بازیابی دیتابیس' + $(if ($MediaFile -ne '') {' و رسانه‌ها'})
$ok = Invoke-Compose $restoreArgs
if (-not $ok) {
    Write-Fail 'بازیابی ناموفق بود — خروجی بالا را ببینید.'
    Write-Host ''
    Write-Host '  وضعیت فعلی: بکاپ ایمنی pre-restore در پوشه backups آماده بازگشت است.' -ForegroundColor Yellow
    Write-Host '  (restore.sh خودش هم قبل از جایگزینی فایل pre-restore در volume می‌سازد)' -ForegroundColor Yellow
    exit 1
}

# ---------- ری‌استارت و سلامت ----------
Write-Step 'راه‌اندازی مجدد اپ (اتصال‌های دیتابیس تازه شوند) و بررسی سلامت'
[void](Invoke-Compose @('restart','app'))
if (-not (Wait-AppHealthy -TimeoutSec 300)) {
    Write-Fail 'بعد از بازیابی، فروشگاه پاسخ نداد — لاگ: .\Logs-DigiStore.ps1'
    Write-Host ''
    Write-Host '  بازگشت به وضعیت قبل: دوباره همین اسکریپت را با بکاپ pre-restore اجرا کنید.' -ForegroundColor Yellow
    exit 1
}
Write-Ok 'بازیابی کامل شد و فروشگاه سالم است'
Show-Urls
