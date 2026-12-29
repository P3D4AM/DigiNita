# =============================================================
#  DigiStore Windows Native — بازیابی نسخه پشتیبان
#  استفاده:
#    .\Restore-DigiStore.ps1 -BackupFile "backups\adhoc\digistore-....db" -Confirm
#    .\Restore-DigiStore.ps1 -BackupFile ... -MediaFile "...\digistore-media-....tar.gz" -Confirm
#
#  ایمنی:
#    - بدون -Confirm (یا پاسخ منفی به سؤال) هیچ چیزی جایگزین نمی‌شود.
#    - قبل از بازیابی، چک‌سام فایل‌ها راستی‌آزمایی می‌شود.
#    - Integrity فایل بکاپ با PRAGMA integrity_check بررسی می‌شود.
#    - قبل از جایگزینی، از وضعیت فعلی بکاپ ایمنی گرفته می‌شود.
#    - سرویس‌ها هنگام جایگزینی متوقف و پس از آن اجرا می‌شوند.
#    - Secretها (ENCRYPTION_KEY و…) جایگزین نمی‌شوند — همان‌های فعلی می‌مانند.
# =============================================================
[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$BackupFile,
    [string]$MediaFile = '',
    [switch]$Confirm
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — بازیابی نسخه پشتیبان (Native)' -ForegroundColor Magenta

# ---------- اعتبارسنجی فایل‌ها ----------
$BackupFile = (Resolve-Path $BackupFile -ErrorAction Stop).Path
if ($BackupFile -notlike '*.db') {
    Write-Fail 'فایل بکاپ SQLite باید پسوند .db داشته باشد.'
    exit 1
}
if ($MediaFile -ne '') {
    $MediaFile = (Resolve-Path $MediaFile -ErrorAction Stop).Path
}

# جفت رسانه را خودکار پیدا کن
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

# ---------- Integrity دیتابیس بکاپ ----------
Write-Step 'بررسی سلامت فایل بکاپ (PRAGMA integrity_check)'
$bun = Resolve-Bun
if (-not $bun.Found) { Write-Fail 'Bun پیدا نشد.'; exit 1 }
$dbPath = $BackupFile -replace '\\','/'
# ⚠ نکتهٔ ۵.۱: stderr ری‌دایرکت‌شده + EAP=Stop = خروج ناگهانی → EAP موقت Continue
$prevEAP = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try {
    $integrity = & $bun.Path -e "const{Database}=require('bun:sqlite');const d=new Database(process.argv[1],{readonly:true});const r=d.query('PRAGMA integrity_check;').get();console.log(r.integrity_check||Object.values(r)[0]);d.close()" "$dbPath" 2>$null
} finally { $ErrorActionPreference = $prevEAP }
if ("$integrity".Trim() -ne 'ok') {
    Write-Fail ('integrity_check ناموفق: ' + "$integrity".Trim() + ' — فایل بکاپ سالم نیست، بازیابی متوقف شد.')
    exit 1
}
Write-Ok 'فایل بکاپ سالم است'

# ---------- تأیید صریح ----------
Write-Step 'تأیید بازیابی'
$target = (Get-EnvValue 'DATABASE_URL') -replace '^file:','' -replace '/','\'
if ([string]::IsNullOrWhiteSpace($target)) { $target = Get-DbFile }
if (-not $Confirm) {
    Write-Host ''
    Write-Host ('  فایل: ' + (Split-Path $BackupFile -Leaf)) -ForegroundColor Yellow
    if ($MediaFile -ne '') { Write-Host ('  رسانه: ' + (Split-Path $MediaFile -Leaf)) -ForegroundColor Yellow }
    Write-Host ('  مقصد: ' + $target) -ForegroundColor Yellow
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

# ---------- توقف سرویس‌ها (همهٔ اتصال‌های نوشتن بسته شوند) ----------
Write-Step 'توقف موقت سرویس‌ها'
Stop-DigiStoreServices | Out-Null
Start-Sleep -Seconds 2
Write-Ok 'متوقف شد'

# ---------- جایگزینی دیتابیس ----------
Write-Step 'جایگزینی دیتابیس'
try {
    if (Test-Path $target) {
        $safety = "$target.pre-restore-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
        Copy-Item $target $safety -Force
        Write-Ok ('بکاپ فایل قبلی: ' + (Split-Path $safety -Leaf))
    }
    Copy-Item $BackupFile $target -Force
    # WAL/SHM قدیمی حذف — محتوای جدید را بازنویسی نکنند
    Remove-Item "$target-wal","$target-shm" -Force -ErrorAction SilentlyContinue
    Write-Ok 'دیتابیس جایگزین شد'
} catch {
    Write-Fail ('جایگزینی دیتابیس ناموفق: ' + $_.Exception.Message)
    Write-Host '  فایل بکاپ ایمنی pre-restore در پوشه backups آماده بازگشت است.' -ForegroundColor Yellow
    exit 1
}

# ---------- بازیابی رسانه‌ها ----------
if ($MediaFile -ne '') {
    Write-Step 'بازیابی فایل‌های آپلود/رسانه'
    # آرشیو بکاپ از پوشهٔ uploads ساخته شده (root آرشیو = uploads/) → در public باز می‌شود
    # ⚠ مسیر مطلق tar — PATH نشست ممکن است (پس از نصب‌کنندهٔ Bun) دست‌خورده باشد
    $tarExe = Join-Path $env:SystemRoot 'System32\tar.exe'
    Push-Location (Get-StoreRoot)
    try {
        & $tarExe -xzf $MediaFile -C public
        if ($LASTEXITCODE -ne 0) { throw ('tar exit ' + $LASTEXITCODE) }
        Write-Ok 'رسانه‌ها در public\uploads بازیابی شد'
    } catch {
        Write-Fail ('بازیابی رسانه‌ها ناموفق: ' + $_.Exception.Message + ' — دیتابیس بازیابی شده است؛ رسانه‌ها را از ' + $MediaFile + ' دستی باز کنید')
        exit 1
    } finally { Pop-Location }
    if (-not (Test-Path (Get-UploadsDir))) { New-Item -ItemType Directory -Path (Get-UploadsDir) -Force | Out-Null }
}

# ---------- اجرای سرویس‌ها و سلامت ----------
Write-Step 'اجرای مجدد سرویس‌ها و بررسی سلامت'
$envFile = Get-EnvFile
if (Test-Path $envFile) { Copy-Item $envFile (Join-Path (Get-StandaloneDir) '.env') -Force }
$started = Start-DigiStoreServices
if (-not $started) { exit 1 }
$appOk = Wait-AppHealthy -TimeoutSec 300
if (-not $appOk) {
    Write-Fail 'پس از بازیابی فروشگاه پاسخ نداد — لاگ: .\Logs-DigiStore.ps1'
    Write-Host ''
    Write-Host '  بازگشت به وضعیت قبل: دوباره همین اسکریپت را با بکاپ pre-restore اجرا کنید.' -ForegroundColor Yellow
    exit 1
}
Write-Ok 'بازیابی کامل شد و فروشگاه سالم است'
Show-Urls
