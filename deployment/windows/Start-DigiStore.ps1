# =============================================================
#  DigiStore Windows — راه‌اندازی فروشگاه
#  استفاده:  .\Start-DigiStore.ps1
#            .\Start-DigiStore.ps1 -AdminPhone 0912xxxxxxx -AdminPassword '<رمز قوی>'
#            .\Start-DigiStore.ps1 -Rebuild      (ساخت مجدد اجباری ایمیج)
#            .\Start-DigiStore.ps1 -NoBrowser     (مرورگر باز نشود)
#
#  این اسکریپت:
#    ۱) ویندوز و پیش‌نیازها را بررسی می‌کند
#    ۲) Docker Desktop و روشن بودن Engine را بررسی می‌کند
#    ۳) در صورت نبود پیش‌نیاز، راهنمای دقیق نصب نمایش می‌دهد (نصب خودکار/بی‌صدا انجام نمی‌شود)
#    ۴) فایل .env با کلیدهای امن تصادفی می‌سازد (اگر نباشد)
#    ۵) سرویس‌ها را با Docker Compose بالا می‌آورد
#    ۶) سلامت دیتابیس/سرویس‌ها را Health Check می‌کند
#    ۷) آدرس محلی را نمایش می‌دهد و مرورگر را باز می‌کند
# =============================================================
[CmdletBinding()]
param(
    [string]$AdminPhone = '',
    [string]$AdminPassword = '',
    [switch]$Rebuild,
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

. (Join-Path $PSScriptRoot 'DigiStore.Common.ps1')

Write-Host '  Digi Store — راه‌اندازی روی ویندوز' -ForegroundColor Magenta

# ---------- ۱) بررسی ویندوز ----------
Write-Step '1/6 - بررسی نسخه ویندوز'
$build = 0
try { $build = [int](Get-CimInstance Win32_OperatingSystem).BuildNumber } catch { $build = [Environment]::OSVersion.Version.Build }
if ($build -ge 19041) {
    Write-Ok ("ویندوز Build " + $build + " — سازگار با Docker Desktop/WSL2")
} elseif ($build -ge 17763) {
    Write-Warn2 ("Build " + $build + " قدیمی است — Docker Desktop ممکن است به WSL1 محدود باشد؛ توصیه: Windows 10 نسخه 2004 (Build 19041) یا جدیدتر")
} else {
    Write-Warn2 ("Build " + $build + " برای این بسته توصیه نمی‌شود (ویندوز قدیمی)")
}

# ---------- ۲) Docker Desktop ----------
Write-Step '2/6 - بررسی Docker Desktop'
$docker = Test-DockerReady
if (-not $docker.Docker) {
    Write-Fail 'دستور docker پیدا نشد — Docker Desktop نصب نیست.'
    Write-Host ''
    Write-Host '  راهنمای نصب (خودکار نصب نمی‌شود — خودتان اجرا کنید):' -ForegroundColor Yellow
    Write-Host '    ۱) از سایت: https://www.docker.com/products/docker-desktop/' -ForegroundColor White
    Write-Host '    ۲) یا با winget:' -ForegroundColor White
    Write-Host '       winget install -e --id Docker.DockerDesktop' -ForegroundColor White
    Write-Host '    ۳) پس از نصب، Docker Desktop را باز کنید و منتظر بمانید Engine سبز شود.' -ForegroundColor White
    Write-Host '    ۴) سپس دوباره این اسکریپت را اجرا کنید.' -ForegroundColor White
    exit 1
}
if (-not $docker.Engine) {
    Write-Fail 'Docker نصب است اما Engine روشن نیست.'
    Write-Host ''
    Write-Host '  Docker Desktop را از منوی Start باز کنید و تا آماده شدن (آیکون سبز) صبر کنید،' -ForegroundColor Yellow
    Write-Host '  اگر فعال‌سازی WSL2 خواست، طبق پیام آن این‌لینک را دنبال کنید:' -ForegroundColor Yellow
    Write-Host '    https://docs.docker.com/desktop/setup/install/windows-install/' -ForegroundColor White
    exit 1
}
if (-not $docker.Compose) {
    Write-Fail 'Docker Compose نسخه ۲ در دسترس نیست.'
    Write-Host ''
    Write-Host '  Docker Desktop نسخهٔ جدید نصب کنید (Compose v2 همراه آن است):' -ForegroundColor Yellow
    Write-Host '    https://www.docker.com/products/docker-desktop/' -ForegroundColor White
    exit 1
}
Write-Ok 'Docker Desktop و Engine و Compose v2 آماده‌اند'

# ---------- ۳) فایل .env ----------
Write-Step '3/6 - فایل تنظیمات (.env)'
$envFile = Get-EnvFile
if (-not (Test-Path $envFile)) {
    Write-Info 'کلیدهای امنیتی تصادفی تولید می‌شود (JWT/WS/ENCRYPTION)...'
    $jwt = New-RandomHex -Bytes 32
    $ws = New-RandomHex -Bytes 24
    $enc = New-RandomHex -Bytes 32
    $content = @(
        '# Digi Store - DigiStore Windows - generated ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'),
        '# (JWT_SECRET / ENCRYPTION_KEY = 64 hex chars, WS_INTERNAL_SECRET = 48 hex chars)',
        "JWT_SECRET=$jwt",
        "WS_INTERNAL_SECRET=$ws",
        "ENCRYPTION_KEY=$enc",
        'ADMIN_PHONE=',
        'ADMIN_PASSWORD='
    )
    [System.IO.File]::WriteAllLines($envFile, $content)
    Write-Ok '.env با کلیدهای امن تصادفی ساخته شد'
    Write-Warn2 'این فایل را گم نکنید — کلیدهای رمزنگاری داده‌های شماست و در هیچ بکاپی خودکار نیست.'
} else {
    foreach ($k in @('JWT_SECRET','WS_INTERNAL_SECRET','ENCRYPTION_KEY')) {
        $v = Get-EnvValue -Key $k
        if ([string]::IsNullOrWhiteSpace($v)) {
            Write-Fail ".env موجود است ولی $k خالی است — .env.example را ببینید یا فایل .env را اصلاح کنید."
            exit 1
        }
    }
    Write-Ok '.env موجود است و کلیدهای الزامی را دارد'
}

# مدیر (اختیاری): از پارامتر اسکریپت به .env منتقل می‌شود
if ($AdminPhone -ne '' -and $AdminPassword -ne '') {
    Set-EnvValue -Key 'ADMIN_PHONE' -Value $AdminPhone
    Set-EnvValue -Key 'ADMIN_PASSWORD' -Value $AdminPassword
    Write-Ok 'مشخصات مدیر اولیه در .env ثبت شد (در لاگ نمایش داده نمی‌شود)'
} elseif (([string](Get-EnvValue -Key 'ADMIN_PHONE')) -eq '') {
    Write-Warn2 'ADMIN_PHONE/ADMIN_PASSWORD خالی است — مدیر ساخته نمی‌شود.'
    Write-Host '    برای ساخت مدیر بعد از نصب:' -ForegroundColor Yellow
    Write-Host '      .\Start-DigiStore.ps1 -AdminPhone 09xxxxxxxxx -AdminPassword "<رمز حداقل ۱۰ کاراکتر با حرف و رقم>"' -ForegroundColor White
}

# ---------- ۴) راه‌اندازی سرویس‌ها ----------
Write-Step '4/6 - ساخت/راه‌اندازی سرویس‌ها با Docker Compose'
$composeArgs = @('up','-d','--build')
if ($Rebuild) { $composeArgs += '--no-cache' }   # ساخت مجدد اجباری از صفر
$upOk = Invoke-Compose $composeArgs
if (-not $upOk) {
    Write-Fail 'راه‌اندازی Compose ناموفق بود — خروجی بالا را ببینید.'
    Write-Host ''
    Write-Host '  لاگ کامل: .\Logs-DigiStore.ps1' -ForegroundColor Yellow
    Write-Host '  راهنمای خطاها: TROUBLESHOOTING-FA.md' -ForegroundColor Yellow
    exit 1
}
Write-Ok 'سرویس‌ها بالا آمدند (فروشگاه + Realtime)'

# ---------- ۵) Health Check ----------
Write-Step '5/6 - بررسی سلامت سرویس‌ها'
$healthy = Wait-AppHealthy -TimeoutSec 420
if (-not $healthy) {
    Write-Fail 'فروشگاه در مهلت مقرر پاسخ HTTP نداد.'
    Write-Host ''
    Write-Host '  لاگ‌ها را ببینید: .\Logs-DigiStore.ps1' -ForegroundColor Yellow
    Write-Host '  خطاهای رایج: TROUBLESHOOTING-FA.md' -ForegroundColor Yellow
    exit 1
}
Write-Ok 'فروشگاه پاسخ 200 داد (Migrationها هنگام بوت اجرا شده‌اند)'

if (Test-RealtimeHealth) { Write-Ok 'Realtime سالم است (چت/اعلان زنده)' }
else { Write-Warn2 'Realtime هنوز آماده نیست — چند لحظه بعد با .\Status-DigiStore.ps1 بررسی کنید' }

# ---------- ۶) نمایش نتیجه ----------
Write-Step '6/6 - آماده'
Show-Urls
if (([string](Get-EnvValue -Key 'ADMIN_PHONE')) -eq '') {
    Write-Warn2 'هنوز مدیری تعریف نشده — پنل /admin نیازمند ساخت مدیر است (فرمان بالا).'
} else {
    Write-Ok 'مدیر اولیه طبق .env ساخته/بررسی شد'
}
Write-Info 'وضعیت: .\Status-DigiStore.ps1   |   توقف: .\Stop-DigiStore.ps1   |   لاگ: .\Logs-DigiStore.ps1'
Write-Info 'مستندات کامل: README-FA.md و INSTALL-WINDOWS-FA.md'

if (-not $NoBrowser) {
    try { Start-Process 'http://localhost:3000' } catch { Write-Warn2 'مرورگر باز نشد — آدرس را دستی باز کنید: http://localhost:3000' }
}
