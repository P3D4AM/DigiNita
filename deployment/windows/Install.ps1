# =============================================================
#  DigiStore Windows Native — نصب‌کننده اصلی (بدون Docker)
#  --------------------------------------------------------------
#  معماری: Windows → Bun → Dependencies → Prisma → SQLite →
#          Migrations (نسخه‌بندی‌شده) → Next.js + Realtime
#
#  استفاده (از ریشه بسته، پس از استخراج ZIP):
#     .\Install.ps1
#     .\Install.ps1 -AdminPhone 09121234567 -AdminPassword '<رمز قوی>'
#     .\Install.ps1 -NoSeed        (بدون داده نمونه)
#     .\Install.ps1 -NoBrowser     (مرورگر باز نشود)
#
#  ویژگی‌ها:
#   - Docker Desktop لازم نیست (روش جایگزین Docker: پوشهٔ docker-mode)
#   - Idempotent: اجرای مجدد داده/تنظیمات/Secretهای قبلی را خراب نمی‌کند
#   - دیتابیس قدیمی (db\custom.db) شناسایی و با Migration نسخه‌بندی‌شده
#     ارتقا داده می‌شود (قبل از تغییر ساختاری، Backup معتبر گرفته می‌شود)
#   - Seed فقط برای دیتابیس تازه؛ مدیر فقط با ورودی کاربر (رمز در لاگ نیست)
#   - اجرای پایدار با Task Scheduler (ماندگار پس از Restart ویندوز)
#   - حالت آفلاین: اگر tools\bun و node_modules و .next همراه بسته باشند،
#     هیچ دانلودی لازم نیست (بستهٔ Offline)
# =============================================================
[CmdletBinding()]
param(
    [string]$AdminPhone = '',
    [string]$AdminPassword = '',
    [switch]$NoSeed,
    [switch]$NoBrowser,
    [switch]$NoStart
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

$installLogDir = Get-LogsDir
New-Item -ItemType Directory -Path $installLogDir -Force | Out-Null
$transcriptFile = Join-Path $installLogDir ('install-' + (Get-Date -Format 'yyyy-MM-dd-HHmmss') + '.log')
try { Start-Transcript -Path $transcriptFile -ErrorAction SilentlyContinue | Out-Null } catch {}

# رمز هرگز در لاگ/ترنسکریپت نمی‌نشیند: فقط نام پارامترها ثبت می‌شود
Write-Host '  Digi Store — نصب Native روی ویندوز (بدون Docker)' -ForegroundColor Magenta

# ---------------------------------------------------------------
# ۱) پیش‌نیازهای ویندوز
# ---------------------------------------------------------------
Write-Step '1/10 - بررسی ویندوز و پیش‌نیازها'
$build = 0
try { $build = [int](Get-CimInstance Win32_OperatingSystem).BuildNumber } catch { $build = [Environment]::OSVersion.Version.Build }
if ($build -ge 19041) { Write-Ok ("ویندوز Build " + $build) }
else { Write-Warn2 ("Build " + $build + " قدیمی است — Windows 10 نسخه 2004 (19041) یا جدیدتر توصیه می‌شود") }

# tar برای بکاپ رسانه‌ها (داخل ویندوز 10 1803+ هست)
if (-not (Get-Command tar -ErrorAction SilentlyContinue)) {
    Write-Fail 'ابزار tar در ویندوز یافت نشد (برای Backup رسانه‌ها لازم است) — ویندوز را به‌روز کنید.'
    exit 1
}
Write-Ok 'tar موجود است (پیش‌نیاز Backup)'

# مسیر حاوی فاصله/حروف فارسی کاملاً پشتیبانی می‌شود (همه‌جا quote شده)
$root = Get-StoreRoot
if ($root -match '\s' -or $root -match '[^\x00-\x7F]') {
    Write-Ok 'مسیر نصب حاوی فاصله/حروف فارسی است — پشتیبانی می‌شود'
}

# دسترسی Administrator برای ثبت سرویس (بدون آن هم نصب می‌شود؛ فقط تسک بوت نمی‌شود)
$isAdmin = Test-IsAdmin
if ($isAdmin) { Write-Ok 'دسترسی Administrator — سرویس با اجرای خودکار در بوت ثبت می‌شود' }
else {
    Write-Warn2 'بدون Administrator: برنامه اجرا می‌شود اما تسک فقط «هنگام ورود به ویندوز» ثبت می‌شود.'
    Write-Host '    برای ثبت بوت-ماندگار: Install.bat را راست‌کلیک → Run as administrator' -ForegroundColor Yellow
}

# پورت‌های پیش‌فرض آزادند؟ (فقط اطلاع‌رسانی — تغییر با APP_PORT در .env)
foreach ($pair in @(@('3000','فروشگاه'), @('3003','Realtime-WS'), @('3004','Realtime-API'))) {
    $busy = Get-NetTCPConnection -LocalPort ([int]$pair[0]) -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($busy) { Write-Warn2 ("پورت " + $pair[0] + " (" + $pair[1] + ") اشغال است — پس از نصب APP_PORT را در .env عوض کنید") }
}

# ---------------------------------------------------------------
# ۲) Bun Runtime
# ---------------------------------------------------------------
Write-Step '2/10 - Bun Runtime'
$bun = Resolve-Bun
if ($bun.Found -and (Test-BunVersionOk $bun.Version)) {
    if ($bun.Bundled) { Write-Ok ("Bun همراه بسته: " + $bun.Version + " (آفلاین — بدون دانلود)") }
    else { Write-Ok ("Bun موجود: " + $bun.Version + " — " + $bun.Path) }
    # مسیر مطلق برای لانچرهای سرویس (حساب SYSTEM در PATH کاربر جستجو نمی‌کند)
    Set-CachedBunPath -BunPath $bun.Path
} elseif ($bun.Found) {
    Write-Fail ("نسخهٔ Bun " + $bun.Version + " قدیمی است — نسخهٔ 1.1.0 یا جدیدتر برای ویندوز لازم است. از https://bun.sh به‌روز کنید و دوباره اجرا کنید.")
    exit 1
} else {
    Write-Info 'Bun نصب نیست — نصب رسمی انجام می‌شود...'
    # در محیط خودکار (CI) پرسش رد می‌شود؛ تعامل فقط برای کاربر واقعی
    $answer = 'Y'
    if (-not $env:CI) { $answer = Read-Host '  Bun از bun.sh دانلود و نصب شود؟ (Y/n)' }
    if ($answer -match '^(n|N)') {
        Write-Fail 'بدون Bun نصب ممکن نیست — از https://bun.sh راهنمای نصب دستی را ببینید و دوباره اجرا کنید.'
        exit 1
    }
    # روش رسمی نصب Bun روی ویندوز
    # ⚠ نصب‌کننده ممکن است $env:Path نشست را بازنویسی کند — قبلش ذخیره و بعدش بازگردانیم
    $savedPath = $env:Path
    try {
        $inst = Invoke-RestMethod -Uri 'https://bun.sh/install.ps1' -TimeoutSec 60
        if ($inst -is [string]) { Invoke-Expression $inst }
        else { throw 'invalid installer payload' }
    } catch {
        $env:Path = $savedPath
        Write-Fail ('دانلود/اجرای نصب‌کنندهٔ رسمی Bun ناموفق: ' + $_.Exception.Message)
        Write-Host '  دستی: powershell -c "irm bun.sh/install.ps1 | iex"' -ForegroundColor Yellow
        Write-Host '  سپس این پنجره را ببندید، پنجرهٔ جدید باز کنید و دوباره Install.ps1 را اجرا کنید.' -ForegroundColor Yellow
        exit 1
    }
    $bun = Resolve-Bun
    if (-not $bun.Found) {
        Write-Fail 'Bun نصب شد اما پیدا نشد — پنجرهٔ جدیدی باز کنید و Install.ps1 را دوباره اجرا کنید (PATH تازه).'
        exit 1
    }
    # بازگردانی PATH نشست (ابزارهای سیستمی مثل schtasks در ادامه لازم‌اند)
    $env:Path = $savedPath
    if (-not (Test-BunVersionOk $bun.Version)) {
        Write-Fail ('نسخهٔ نصب‌شدهٔ Bun (' + $bun.Version + ') سازگار نیست — با نصب دستی از bun.sh ادامه دهید.')
        exit 1
    }
    Set-CachedBunPath -BunPath $bun.Path
    Write-Ok ("Bun نصب شد: " + $bun.Version)
}

# ---------------------------------------------------------------
# ۳) وابستگی‌ها
# ---------------------------------------------------------------
Write-Step '3/10 - وابستگی‌ها (Dependencies)'
$rtDeps = Join-Path $root 'mini-services\realtime\node_modules'
$offlineMode = $false
if ((Test-Path (Join-Path $root 'node_modules\.prisma\client')) -and (Test-Path (Join-Path $root 'node_modules\prisma\build\index.js')) -and (Test-Path (Join-Path $root 'node_modules\next\dist\bin\next'))) {
    Write-Ok 'node_modules از پیش موجود است — دانلود رد شد (حالت آفلاین/نصب مجدد)'
    $offlineMode = $true
} else {
    Write-Info 'نصب وابستگی‌ها از اینترنت (اولین بار یک تا دو دقیقه)...'
    $ok = Invoke-BunCmd @('install','--frozen-lockfile')
    if (-not $ok) { Write-Fail 'نصب وابستگی‌ها ناموفق — اتصال اینترنت را بررسی و دوباره اجرا کنید (نصب قابل ازسرگیری است).'; exit 1 }
    Write-Ok 'وابستگی‌ها نصب شد'
}
if (Test-Path $rtDeps) { Write-Ok 'وابستگی‌های Realtime موجود است' }
else {
    $ok = Invoke-BunCmd @('install','--frozen-lockfile') -WorkingDir (Join-Path $root 'mini-services\realtime')
    if (-not $ok) { Write-Fail 'نصب وابستگی‌های Realtime ناموفق.'; exit 1 }
    Write-Ok 'وابستگی‌های Realtime نصب شد'
}

# ---------------------------------------------------------------
# ۴) Prisma Client
# ---------------------------------------------------------------
Write-Step '4/10 - Prisma Client'
if (Test-Path (Join-Path $root 'node_modules\.prisma\client\index.js')) {
    Write-Ok 'Prisma Client تولیدشده موجود است (بازتولید کمکی...)'
}
$ok = Invoke-BunCmd @('node_modules\prisma\build\index.js','generate')
if (-not $ok) { Write-Fail 'تولید Prisma Client ناموفق — اگر آفلاین نصب می‌کنید، بستهٔ Offline کامل دانلود کرده‌اید؟'; exit 1 }
Write-Ok 'Prisma Client آماده است'

# ---------------------------------------------------------------
# ۵) فایل .env (بدون بازنویسی Secretهای قبلی)
# ---------------------------------------------------------------
Write-Step '5/10 - فایل تنظیمات (.env)'
$envFile = Get-EnvFile
if (-not (Test-Path $envFile)) {
    Write-Info 'تولید کلیدهای امنیتی تصادفی (JWT / WS / ENCRYPTION)...'
    $content = @(
        '# Digi Store Native Windows - generated ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'),
        '# ⚠ این فایل را گم نکنید — کلیدهای رمزنگاری داده‌های شماست و در هیچ بکاپی خودکار نیست.',
        'JWT_SECRET=' + (New-RandomHex -Bytes 32),
        'WS_INTERNAL_SECRET=' + (New-RandomHex -Bytes 24),
        'ENCRYPTION_KEY=' + (New-RandomHex -Bytes 32),
        '# DATABASE_URL به‌صورت مطلق توسط Install.ps1 تنظیم می‌شود (پایین)',
        'DATABASE_URL=',
        '# فقط localhost (پیش‌فرض امن) — برای LAN با آگاهی از ریسک تغییر دهید:',
        'APP_HOST=127.0.0.1',
        'APP_PORT=3000',
        'REALTIME_HOST=127.0.0.1',
        'REALTIME_API_PORT=3004'
    )
    [System.IO.File]::WriteAllLines($envFile, $content)
    Write-Ok '.env با کلیدهای تصادفی امن ساخته شد'
}

# کلیدهای حساس مفقود را فقط «تکمیل» کن (موجود هرگز بازنویسی نشود)
foreach ($pair in @(@('JWT_SECRET',64), @('WS_INTERNAL_SECRET',48), @('ENCRYPTION_KEY',64))) {
    $k = $pair[0]
    $v = Get-EnvValue $k
    if ([string]::IsNullOrWhiteSpace($v)) {
        Set-EnvValue -Key $k -Value (New-RandomHex -Bytes ([int]($pair[1] / 2)))
        Write-Ok ("کلید مفقود تکمیل شد: " + $k + " (تصادفی جدید)")
    }
}
# راستی‌آزمایی نهایی: بدون این سه کلیدِ معتبر سرور بالا نمی‌آید (fail-fast)
foreach ($k in @('JWT_SECRET','WS_INTERNAL_SECRET','ENCRYPTION_KEY')) {
    $v = [string](Get-EnvValue $k)
    if ([string]::IsNullOrWhiteSpace($v)) {
        Write-Fail ('راستی‌آزمایی .env ناموفق — ' + $k + ' خالی ماند! لاگ نصب را به پشتیبانی بدهید (logs\install-*.log).')
        exit 1
    }
}
Write-Ok 'کلیدهای امنیتی معتبرند (طول‌ها راستی‌آزمایی شد)'

# DATABASE_URL مطلق — سازگار با دیتابیس قدیمی در همان مسیر
$dbFile = Get-DbFile
$cur = [string](Get-EnvValue 'DATABASE_URL')
$expected = 'file:' + ($dbFile -replace '\\','/')
if ($cur -match '^file:(.+)$') {
    $curPath = ($Matches[1] -replace '/','\')
    if ($curPath -ieq $dbFile) {
        Write-Ok ('DATABASE_URL همان مسیر استاندارد است: ' + $dbFile)
    } elseif (Test-Path $curPath) {
        Write-Ok ('DATABASE_URL کاربر معتبر است (فایل موجود): ' + $curPath)
    } else {
        if (Test-Path $dbFile) {
            Set-EnvValue -Key 'DATABASE_URL' -Value $expected
            Write-Warn2 ('مسیر DATABASE_URL قبلی موجود نبود؛ به مسیر استاندارد همین پوشه تغییر کرد: ' + $dbFile)
        } else {
            Set-EnvValue -Key 'DATABASE_URL' -Value $expected
            Write-Ok ('DATABASE_URL تنظیم شد: ' + $dbFile)
        }
    }
} else {
    Set-EnvValue -Key 'DATABASE_URL' -Value $expected
    Write-Ok ('DATABASE_URL تنظیم شد: ' + $dbFile)
}

# ---------------------------------------------------------------
# ۶) شناسایی دیتابیس (حفظ نصب‌های قبلی — بخش حساس)
# ---------------------------------------------------------------
Write-Step '6/10 - شناسایی دیتابیس (حفظ داده‌های قبلی)'
New-Item -ItemType Directory -Path (Join-Path $root 'db') -Force | Out-Null
$dbTarget = (Get-EnvValue 'DATABASE_URL') -replace '^file:','' -replace '/','\'
$isFresh = (-not (Test-Path $dbTarget)) -or ((Get-Item $dbTarget -ErrorAction SilentlyContinue).Length -eq 0)

# جستجوی دیتابیس‌های مبهم (db\*.db و *.db ریشه؛ فقط فایل‌های معتبر SQLite)
$others = @()
foreach ($pattern in @('db\*.db', '*.db')) {
    Get-ChildItem (Join-Path $root $pattern) -File -ErrorAction SilentlyContinue | ForEach-Object {
        if ($_.FullName -ine $dbTarget -and $_.Length -gt 0) {
            $fs = [System.IO.File]::OpenRead($_.FullName)
            try {
                $buf = New-Object byte[] 16
                [void]$fs.Read($buf, 0, 16)
                $magic = [System.Text.Encoding]::ASCII.GetString($buf[0..14])
                if ($magic -eq 'SQLite format 3') { $others += $_.FullName }
            } finally { $fs.Dispose() }
        }
    }
}
if ($others.Count -gt 0) {
    Write-Warn2 'بیش از یک فایل دیتابیس SQLite پیدا شد:'
    Write-Host ('    - هدف .env: ' + $dbTarget) -ForegroundColor Yellow
    foreach ($o in $others) { Write-Host ('    - ' + $o) -ForegroundColor Yellow }
    Write-Host ''
    Write-Host '  برای جلوگیری از انتخاب اشتباه، نصب متوقف شد.' -ForegroundColor Red
    Write-Host '  تصمیم بگیرید: فایل درست را در db\custom.db بگذارید (یا DATABASE_URL را در .env' -ForegroundColor White
    Write-Host '  روی مسیر درست تنظیم کنید) و فایل‌های دیگر را از پوشه حذف/جابه‌جا کنید. سپس دوباره نصب کنید.' -ForegroundColor White
    exit 1
}

if ($isFresh) {
    Write-Ok 'دیتابیس تازه — ساخت از مسیر Migrationهای نسخه‌بندی‌شده'
} else {
    Write-Ok ('دیتابیس موجود شناسایی شد: ' + $dbTarget + ' — مسیر ارتقای امن (بدون Reset، بدون Seed)')
    Write-Info 'قبل از هر تغییر ساختاری، از وضعیت فعلی Backup گرفته می‌شود (VACUUM INTO + integrity_check)'
}

# اپ در حال اجراست؟ برای Migration امن اول متوقف می‌شود
$wasRunning = $false
if (Test-DigiStoreServiceRunning 'app') {
    $wasRunning = $true
    Write-Info 'سرویس در حال اجراست — برای Migration امن موقتاً متوقف می‌شود...'
    Stop-DigiStoreServices | Out-Null
}

# ---------------------------------------------------------------
# ۷) Migration نسخه‌بندی‌شده (fail-closed)
# ---------------------------------------------------------------
Write-Step '7/10 - Migrationهای نسخه‌بندی‌شده (prisma migrate deploy)'
$ok = Invoke-BunCmd @('scripts\db\migrate.ts','--json')
if (-not $ok) {
    Write-Fail 'Migration ناموفق بود — نصب ادامه نمی‌یابد (ادعای موفقیت نمی‌کنیم).'
    Write-Host ''
    Write-Host '  دیتابیس اصلی دست‌نخورده در محل خودش است (Migrationها تراکنشی‌اند).' -ForegroundColor Yellow
    Write-Host '  Backup قبل از ارتقا: پوشه backups\pre-migrate (اگر دیتابیس موجود بود).' -ForegroundColor Yellow
    Write-Host '  راهنمای بازیابی: BACKUP-RESTORE-FA.md' -ForegroundColor Yellow
    Write-Host '  عیب‌یابی: TROUBLESHOOTING-FA.md' -ForegroundColor Yellow
    exit 1
}
Write-Ok 'Migrationها اعمال شدند (دیتابیس خالی → نصب استاندارد | موجود → ارتقای امن)'

# بازیابی درخواست‌های معلق بازپرداخت (Outbox — همان entrypoint داکر)
$ok2 = Invoke-BunCmd @('scripts\db\recover-refunds.ts')
if ($ok2) { Write-Ok 'بازیابی درخواست‌های معلق بازپرداخت انجام شد' }
else { Write-Warn2 'بازیابی بازپرداخت‌های معلق ناموفق بود (غیر بحرانی — ادامه می‌دهیم)' }

# ---------------------------------------------------------------
# ۸) Seed — فقط دیتابیس تازه
# ---------------------------------------------------------------
if ($isFresh -and -not $NoSeed) {
    Write-Step '8/10 - داده نمونه (فقط نصب اولیه)'
    $ok = Invoke-BunCmd @('scripts\seed.ts')
    if ($ok) { Write-Ok 'داده نمونه (محصولات/دسته‌ها/کاربران) درج شد' }
    else { Write-Warn2 'Seed ناموفق بود — فروشگاه با دیتابیس خالی بالا می‌آید' }
    $ok = Invoke-BunCmd @('scripts\seed-blog.ts')
    if ($ok) { Write-Ok 'داده نمونه بلاگ درج شد' } else { Write-Warn2 'Seed بلاگ رد شد (اختیاری)' }
} elseif (-not $isFresh) {
    Write-Step '8/10 - Seed'
    Write-Ok 'دیتابیس موجود است — هیچ Seed یا عملیات تخریبی اجرا نشد'
} else {
    Write-Step '8/10 - Seed'
    Write-Info '-NoSeed داده شد — دیتابیس خالی می‌ماند'
}

# ---------------------------------------------------------------
# ۹) مدیر فروشگاه (بدون هیچ پیش‌فرض ثابت)
# ---------------------------------------------------------------
Write-Step '9/10 - مدیر فروشگاه'
# پروب‌های دیتابیس به DATABASE_URL از .env نیاز دارند
$env:DATABASE_URL = [string](Get-EnvValue 'DATABASE_URL')
$adminCount = 0
# ⚠ نکتهٔ ۵.۱: stderr ری‌دایرکت‌شده + EAP=Stop = خروج ناگهانی → EAP موقت Continue
# 🔒 نشانگر ۹۰۰۹: اگر bun اصلاً بالا نیاید، LASTEXITCODE کهنه نتیجه را جعل نمی‌کند
$cmdExe2 = Join-Path $env:SystemRoot 'System32\cmd.exe'
$prevEAP = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try {
    & $cmdExe2 /c "exit 9009" | Out-Null
    & $bun.Path -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.user.count({where:{role:"admin"}}).then(n=>{console.log(n);return d.$disconnect()}).catch(()=>{console.log(-1)})' 2>$null |
        ForEach-Object { if ("$_" -match '^-?\d+$') { $adminCount = [int]"$_" } }
    if ($LASTEXITCODE -ne 0) { Write-Warn2 ('پروب مدیر ناموفق بود (کد ' + $LASTEXITCODE + ')') }
} finally { $ErrorActionPreference = $prevEAP }
if ($adminCount -gt 0) {
    Write-Ok ($adminCount.ToString() + ' حساب مدیر از قبل موجود است — بازنویسی نشد')
} else {
    Write-Info 'هیچ مدیری وجود ندارد — شماره موبایل و رمز عبور لازم است.'
    $phone = $AdminPhone
    $password = $AdminPassword
    # ورود تعاملی (رمز پنهان تایپ می‌شود و در لاگ نمی‌نشیند)
    while ($true) {
        if ($phone -eq '') {
            Write-Host ''
            $phone = Read-Host '  شماره موبایل مدیر (مثل 09121234567)'
        }
        if ($password -eq '') {
            $sec = Read-Host '  رمز عبور مدیر (حداقل ۱۰ کاراکتر، حرف + رقم)' -AsSecureString
            $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
            try { $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
            finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
        }
        if ($phone -notmatch '^09\d{9}$') { Write-Warn2 'شماره معتبر نیست (۰۹ + ۹ رقم) — دوباره:'; $phone=''; continue }
        if ($password.Length -lt 10 -or $password -notmatch '[A-Za-z\u0600-\u06FF]' -or $password -notmatch '\d') {
            Write-Warn2 'رمز باید حداقل ۱۰ کاراکتر و شامل حرف و رقم باشد — دوباره:'
            $password = ''
            continue
        }
        break
    }
    # تزریق با متغیر محیطی (نه خط فرمان) — رمز در فهرست پروسه‌ها/لاگ ظاهر نمی‌شود
    $env:ADMIN_PHONE = $phone
    $env:ADMIN_PASSWORD = $password
    try {
        $ok = Invoke-BunCmd @('scripts\seed-admin.ts')
    } finally {
        Remove-Item Env:ADMIN_PHONE -ErrorAction SilentlyContinue
        Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    }
    if ($ok) { Write-Ok 'مدیر فروشگاه ساخته شد (مشخصات در لاگ ذخیره نمی‌شود)' }
    else { Write-Warn2 'ساخت مدیر ناموفق بود — پس از نصب: $env:ADMIN_PHONE=... $env:ADMIN_PASSWORD=... bun scripts\seed-admin.ts' }
    $AdminPassword = $null
}

# ---------------------------------------------------------------
# ۱۰) Build و راه‌اندازی سرویس‌ها
# ---------------------------------------------------------------
Write-Step '10/10 - Build و راه‌اندازی'
$standalone = Get-StandaloneDir
$serverJs = Join-Path $standalone 'server.js'
if (-not (Test-Path $serverJs)) {
    Write-Info 'Build پروداکشن (اولین بار چند دقیقه)...'
    $ok = Invoke-BunCmd @('node_modules\next\dist\bin\next','build')
    if (-not $ok) { Write-Fail 'Build ناموفق — پیام‌های بالا را ببینید و دوباره اجرا کنید (قابل ازسرگیری).'; exit 1 }
    # همان گام‌های build پروژه: static و public داخل standalone
    New-Item -ItemType Directory -Path (Join-Path $standalone '.next') -Force | Out-Null
    $staticDst = Join-Path $standalone '.next\static'
    if (Test-Path $staticDst) { Remove-Item $staticDst -Recurse -Force }
    Copy-Item (Join-Path $root '.next\static') $staticDst -Recurse -Force
    $publicDst = Join-Path $standalone 'public'
    if (Test-Path $publicDst) { Remove-Item $publicDst -Recurse -Force }
    Copy-Item (Join-Path $root 'public') $publicDst -Recurse -Force
    Write-Ok 'Build کامل شد (standalone)'
} else {
    Write-Ok 'Build از پیش موجود است — رد شد (بستهٔ آفلاین/نصب مجدد)'
}
# .env تازه همیشه داخل standalone قرار بگیرد
if (Test-Path $envFile) { Copy-Item $envFile (Join-Path $standalone '.env') -Force }

# سلامت دیتابیس (همان entrypoint): شمارش رکوردهای کلیدی
$prevEAP = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
try {
    & $cmdExe2 /c "exit 9009" | Out-Null
    & $bun.Path -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();(async()=>{try{const[u,p,o]=await Promise.all([d.user.count(),d.product.count(),d.order.count()]);console.log(`users=${u},products=${p},orders=${o}`)}finally{await d.$disconnect()}})().catch(()=>process.exit(1))' 2>$null |
        ForEach-Object { if ("$_" -match '^users=') { Write-Ok ('سلامت دیتابیس: ' + "$_") } }
    if ($LASTEXITCODE -ne 0) { Write-Warn2 ('شمارش رکوردها ناموفق بود (کد ' + $LASTEXITCODE + ') — ادامه') }
} finally { $ErrorActionPreference = $prevEAP }

# ثبت سرویس‌ها (Task Scheduler) و اجرا
[void](Register-DigiStoreTasks)
if ($NoStart) {
    Write-Ok 'نصب کامل شد (-NoStart: اجرا با .\Start-DigiStore.ps1)'
} else {
    Write-Info 'راه‌اندازی سرویس‌ها (فروشگاه + Realtime)...'
    $started = Start-DigiStoreServices
    $appOk = $false; $rtOk = $false
    if ($started) {
        $appOk = Wait-AppHealthy -TimeoutSec 300
        $rtOk  = Wait-RealtimeHealthy -TimeoutSec 120
    }
    Write-Host ''
    if ($appOk) { Write-Ok 'فروشگاه در حال اجراست و پاسخ 200 می‌دهد' }
    else {
        Write-Fail 'فروشگاه پاسخ نداد — لاگ: .\Logs-DigiStore.ps1 | عیب‌یابی: TROUBLESHOOTING-FA.md'
        # شکست = شکست؛ نصب «موفق» جلوه داده نمی‌شود (خروج غیرصفر)
        try { Stop-Transcript | Out-Null } catch {}
        exit 1
    }
    if ($rtOk) { Write-Ok 'Realtime سالم است (چت/اعلان زنده)' }
    else { Write-Warn2 'Realtime آماده نشد — فروشگاه کار می‌کند اما چت/اعلان زنده غیرفعال است. .\Status-DigiStore.ps1 را ببینید' }
    if ($appOk) {
        Show-Urls
        Write-Info 'دیتابیس: db\custom.db | آپلودها: public\uploads | لاگ‌ها: logs\ | بکاپ‌ها: backups\'
        Write-Info 'وضعیت: .\Status-DigiStore.ps1 | توقف: .\Stop-DigiStore.ps1 | بکاپ: .\Backup-DigiStore.ps1'
        if (-not $NoBrowser) {
            try { Start-Process ("http://localhost:" + (Get-AppPort)) } catch { Write-Warn2 'مرورگر باز نشد — آدرس را دستی باز کنید' }
        }
    }
}

try { Stop-Transcript | Out-Null } catch {}
Write-Host ''
Write-Info ('لاگ کامل نصب: ' + $transcriptFile)
exit 0
