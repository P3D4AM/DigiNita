# =============================================================
#  DigiStore Windows Native — پشتیبان‌گیری کامل (دیتابیس + رسانه‌ها)
#  استفاده:
#    .\Backup-DigiStore.ps1                 (بکاپ adhoc با تاریخ/ساعت)
#    .\Backup-DigiStore.ps1 -Label "before-edit"
#
#  خروجی در backups\adhoc\ (ساختهٔ scripts\backup\backup.ts):
#    - digistore-<stamp>.db            (اسنپ‌شات تراکنشی SQLite با VACUUM INTO)
#    - digistore-<stamp>.db.sha256     (چک‌سام)
#    - digistore-<stamp>.meta.json     (نسخه Schema/زمان/شمارش رکوردها)
#    - digistore-media-<stamp>.tar.gz[.sha256]   (رسانه‌های public\uploads)
#
#  ⚠ Secretها (JWT_SECRET / ENCRYPTION_KEY و…) هرگز داخل بکاپ نیستند —
#     برای بازیابی روی سیستم جدید، فایل .env را جداگانه نگه دارید
#     (ENCRYPTION_KEY برای خواندن داده‌های رمزگذاری‌شده الزامی است).
# =============================================================
[CmdletBinding()]
param(
    [string]$Label = ''
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — پشتیبان‌گیری (Native)' -ForegroundColor Magenta

# سرویس لازم نیست اجرا باشد — VACUUM INTO اسنپ‌شات تراکنشی است؛
# اما اگر اجراست خروجی سازگار است (بدون توقف لازم).
if (Test-DigiStoreServiceRunning 'app') {
    Write-Info 'فروشگاه در حال اجراست — بکاپ به‌صورت تراکنشی (بدون اختلال) گرفته می‌شود'
}

Write-Step 'گرفتن بکاپ (دیتابیس VACUUM INTO + رسانه‌ها + چک‌سام)'
$ok = Invoke-BunCmd @('scripts\backup\backup.ts','adhoc')
if (-not $ok) {
    Write-Fail 'بکاپ ناموفق بود — خروجی بالا را ببینید.'
    exit 1
}

# ---------- راستی‌آزمایی چک‌سام فایل‌های تازه ----------
Write-Step 'راستی‌آزمایی چک‌سام (SHA-256)'
$adhoc = Join-Path (Get-LocalBackupDir) 'adhoc'
if (-not (Test-Path $adhoc)) { Write-Fail 'پوشه خروجی بکاپ پیدا نشد.'; exit 1 }
$verified = 0; $failed = @()
Get-ChildItem $adhoc -File -Filter '*.sha256' | ForEach-Object {
    $dataFile = $_.FullName -replace '\.sha256$',''
    if (-not (Test-Path $dataFile)) { return }
    $expected = (Get-Content $_.FullName -Encoding UTF8 -Raw).Trim() -split '\s+' | Select-Object -First 1
    $actual = (Get-FileHash $dataFile -Algorithm SHA256).Hash.ToLower()
    if ($expected -and ($expected.ToLower() -eq $actual)) {
        $verified++
        Write-Ok ((Split-Path $dataFile -Leaf) + ' — sha256 مطابقت دارد')
    } else {
        $failed += (Split-Path $dataFile -Leaf)
        Write-Fail ((Split-Path $dataFile -Leaf) + ' — sha256 مطابقت ندارد!')
    }
}
if ($failed.Count -gt 0) {
    Write-Fail 'چک‌سام برخی فایل‌ها نخورد — این بکاپ را معتبر فرض نکنید!'
    exit 1
}

# ---------- خلاصه ----------
Write-Step 'نتیجه'
$db = (Get-EnvValue 'DATABASE_URL') -replace '^file:','' -replace '/','\'
$latest = Get-ChildItem $adhoc -File -Filter 'digistore-*.db' | Sort-Object Name -Descending | Select-Object -First 1
$total = 0
Get-ChildItem $adhoc -File | Where-Object { $_.LastWriteTime -gt (Get-Date).AddMinutes(-5) } | ForEach-Object { $total += $_.Length }
Write-Ok ('محل: ' + $adhoc)
if ($latest) { Write-Ok ('نسخه دیتابیس بکاپ: ' + $latest.Name) }
if ($total -gt 0) { Write-Ok ('حجم فایل‌های تازه: ' + [math]::Round($total/1MB, 2) + ' مگابایت') }
Write-Ok ('چک‌سام تأییدشده: ' + $verified.ToString() + ' فایل')
Write-Host ''
Write-Info 'بازیابی:  .\Restore-DigiStore.ps1 -BackupFile "<مسیر digistore-....db>" -Confirm'
Write-Info 'انتقال به سیستم دیگر: پوشه backups + فایل .env (به‌خصوص ENCRYPTION_KEY) — BACKUP-RESTORE-FA.md'
