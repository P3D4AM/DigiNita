#!/usr/bin/env bash
# ================================================================
#  دیجی‌استور — نصب روی Linux VPS (بسته DigiStore-Linux-VPS)
#  استفاده:
#    ./install.sh
#    ./install.sh --admin-phone 09xxxxxxxxx --admin-password '<رمز قوی>'
#    ./install.sh --install-docker      (نصب Docker با تأیید صریح)
#
#  این اسکریپت:
#    ۱) توزیع و نسخهٔ لینوکس را شناسایی می‌کند
#    ۲) پیش‌نیازها (Docker + Compose v2 + openssl) را بررسی می‌کند
#    ۳) در صورت نبود، راهنمای نصب رسمی چاپ می‌کند (نصب خودکار/بی‌صدای
#       نرم‌افزار سیستمی فقط با پرچم --install-docker و تأیید صریح)
#    ۴) فایل .env با کلیدهای امن تصادفی می‌سازد (اگر نباشد)
#    ۵) سرویس‌ها را با Compose می‌سازد و بالا می‌آورد
#    ۶) Health Check می‌کند و نتیجه/آدرس دسترسی را نمایش می‌دهد
#
#  نکته: نصب مجدد روی نصب موجود، داده‌ها را نگه می‌دارد (idempotent)؛
#  برای ارتقا از upgrade.sh استفاده کنید.
# ================================================================
set -euo pipefail

# ---------- رنگ‌ها و توابع ----------
if [ -t 1 ]; then
  C_G="\033[1;32m"; C_R="\033[1;31m"; C_Y="\033[1;33m"; C_C="\033[1;36m"; C_0="\033[0m"
else
  C_G=""; C_R=""; C_Y=""; C_C=""; C_0=""
fi
step() { echo -e "\n${C_C}== $1${C_0}"; }
ok()   { echo -e "  ${C_G}[OK]${C_0} $1"; }
info() { echo -e "  $1"; }
warn() { echo -e "  ${C_Y}[!]${C_0} $1"; }
fail() { echo -e "  ${C_R}[X]${C_0} $1"; exit 1; }

cd "$(dirname "$0")"

# ---------- پارامترها ----------
ADMIN_PHONE=""
ADMIN_PASSWORD=""
INSTALL_DOCKER=0
while [ $# -gt 0 ]; do
  case "$1" in
    --admin-phone)   ADMIN_PHONE="${2:?--admin-phone needs value}"; shift 2 ;;
    --admin-password) ADMIN_PASSWORD="${2:?--admin-password needs value}"; shift 2 ;;
    --install-docker) INSTALL_DOCKER=1; shift ;;
    -h|--help)
      sed -n '2,20p' "$0"; exit 0 ;;
    *) fail "پارامتر ناشناخته: $1 (—help را ببینید)" ;;
  esac
done

echo -e "${C_C}  دیجی‌استور — نصب روی Linux VPS${C_0}"

# ---------- ۱) شناسایی توزیع ----------
step "1/7 — شناسایی توزیع لینوکس"
DISTRO="unknown"; DISTRO_VER=""
if [ -r /etc/os-release ]; then
  # shellcheck disable=SC1091
  . /etc/os-release
  DISTRO="${ID:-unknown}"
  DISTRO_VER="${VERSION_ID:-}"
fi
PRETTY="${PRETTY_NAME:-$(uname -sr)}"
info "سیستم: ${PRETTY} (arch: $(uname -m))"
case "$DISTRO" in
  ubuntu|debian) ok "توزیع پشتیبانی‌شده رسمی: $DISTRO $DISTRO_VER" ;;
  *) warn "توزیع «$DISTRO» آزمایشی است — اگر Docker و Compose v2 سالم کار کنند، نصب ادامه می‌کند" ;;
esac

# ---------- ۲) منابع (اختیاری اما مهم) ----------
step "2/7 — بررسی منابع سیستم"
MEM_MB=$(awk '/MemTotal/ {printf "%d", $2/1024}' /proc/meminfo 2>/dev/null || echo 0)
DISK_MB=$(df -Pm . | awk 'NR==2 {print $4}')
[ "${MEM_MB:-0}" -lt 900 ]  && warn "حافظه کم است (${MEM_MB}MB) — حداقل توصیه: 1GB"
[ "${DISK_MB:-0}" -lt 2048 ] && warn "فضای دیسک کم است (${DISK_MB}MB آزاد) — حداقل توصیه: 2GB"
[ "${MEM_MB:-0}" -ge 900 ] && [ "${DISK_MB:-0}" -ge 2048 ] && ok "منابع کافی است (RAM: ${MEM_MB}MB، دیسک آزاد: ${DISK_MB}MB)"

# ---------- ۳) پیش‌نیازها ----------
step "3/7 — بررسی Docker و Docker Compose"
have_docker=0; have_engine=0; have_compose=0
if command -v docker >/dev/null 2>&1; then have_docker=1; fi
if [ "$have_docker" = 1 ] && docker info >/dev/null 2>&1; then have_engine=1; fi
if [ "$have_docker" = 1 ] && docker compose version >/dev/null 2>&1; then have_compose=1; fi

if [ "$have_engine" != 1 ] || [ "$have_compose" != 1 ]; then
  warn "Docker/Compose آماده نیست (docker:$have_docker engine:$have_engine compose:$have_compose)"
  echo ""
  info "راهنمای نصب رسمی (خودتان اجرا کنید):"
  info "  Ubuntu/Debian: https://docs.docker.com/engine/install/ubuntu/"
  info "  سایر:          https://docs.docker.com/engine/install/"
  info "  اسکریپت رسمی:  curl -fsSL https://get.docker.com | sh"
  info "  سپس کاربر را به گروه docker اضافه کنید:  sudo usermod -aG docker \"\$USER\"  (و خروج/ورود مجدد)"
  if [ "$INSTALL_DOCKER" = 1 ]; then
    echo ""
    read -r -p "  نصب Docker با اسکریپت رسمی get.docker.com ادامه یابد؟ (yes/no) " ANS
    if [ "$ANS" = "yes" ]; then
      curl -fsSL https://get.docker.com | sh
      systemctl enable --now docker 2>/dev/null || service docker start 2>/dev/null || true
      have_docker=1
      docker info >/dev/null 2>&1 && have_engine=1
      docker compose version >/dev/null 2>&1 && have_compose=1
    else
      fail "نصب Docker تأیید نشد — دستی نصب کنید و دوباره اجرا کنید."
    fi
  else
    fail "پیش‌نیاز آماده نیست — پس از نصب، دوباره ./install.sh را اجرا کنید."
  fi
fi
[ "$have_engine" = 1 ] || fail "Docker Engine هنوز پاسخ نمی‌دهد — سرویس docker را چک کنید: systemctl status docker"
[ "$have_compose" = 1 ] || fail "Docker Compose v2 موجود نیست — Docker جدید نصب کنید (compose v2 همراه آن است)"
ok "Docker $(docker --version | cut -d, -f1) و Compose v2 آماده‌اند"

command -v openssl >/dev/null 2>&1 || fail "openssl نصب نیست (apt install openssl)"

# ---------- ۴) پوشه داده‌ها ----------
step "4/7 — آماده‌سازی پوشه‌ها"
mkdir -p backups
ok "پوشه بکاپ‌های محلی: $(pwd)/backups"
# دیتابیس/رسانه/بکاپ داخل Container در Volumeهای مانای Docker است:
#   digistore-data (دیتابیس) / digistore-uploads (رسانه) / digistore-backups
info "داده‌های دائمی در Volumeهای مانا نگهداری می‌شوند (حذف کانتینر = بدون از دست رفتن داده)"

# ---------- ۵) فایل .env ----------
step "5/7 — فایل تنظیمات (.env)"
gen_hex() { openssl rand -hex "$1"; }
if [ -f .env ]; then
  ok ".env موجود است — برای حفظ کلیدها/داده‌ها دست نمی‌زنیم"
  grep -qE '^JWT_SECRET=..'   .env || fail ".env موجود است ولی JWT_SECRET خالی/نامعتبر است"
  grep -qE '^WS_INTERNAL_SECRET=..' .env || fail ".env موجود است ولی WS_INTERNAL_SECRET خالی است"
  grep -qE '^ENCRYPTION_KEY=..' .env || fail ".env موجود است ولی ENCRYPTION_KEY خالی است"
else
  {
    echo "# Digi Store - Linux VPS - generated $(date '+%Y-%m-%d %H:%M:%S')"
    echo "JWT_SECRET=$(gen_hex 32)"
    echo "WS_INTERNAL_SECRET=$(gen_hex 24)"
    echo "ENCRYPTION_KEY=$(gen_hex 32)"
    echo "DIGISTORE_VERSION=$(cat VERSION 2>/dev/null || echo latest)"
    echo "APP_PUBLISH=127.0.0.1:3000:3000"
    echo "REALTIME_PUBLISH=127.0.0.1:3003:3003"
    echo "ADMIN_PHONE="
    echo "ADMIN_PASSWORD="
    echo "TRUSTED_PROXIES=127.0.0.1/32"
    echo "LOG_LEVEL=info"
  } > .env
  ok ".env با کلیدهای تصادفی امن ساخته شد"
fi
chmod 600 .env
ok "مجوز فایل .env: 600 (فقط مالک)"

if [ -n "$ADMIN_PHONE" ] && [ -n "$ADMIN_PASSWORD" ]; then
  sed -i "s|^ADMIN_PHONE=.*|ADMIN_PHONE=${ADMIN_PHONE}|" .env
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${ADMIN_PASSWORD}|" .env
  ok "مدیر اولیه در .env ثبت شد (در لاگ نمایش داده نمی‌شود)"
fi

# ---------- ۶) ساخت و راه‌اندازی ----------
step "6/7 — ساخت ایمیج‌ها و راه‌اندازی سرویس‌ها (اولین بار چند دقیقه)"
docker compose -f docker-compose.prod.yml --env-file .env up -d --build \
  || fail "راه‌اندازی Compose ناموفق بود — لاگ: ./digistore.sh logs"

# ---------- ۷) Health Check ----------
step "7/7 — بررسی سلامت"
APP_PUBLISH_VAL=$(grep -E '^APP_PUBLISH=' .env | cut -d= -f2- | tail -1)
HOST_PORT=$(echo "${APP_PUBLISH_VAL:-127.0.0.1:3000:3000}" | sed -E 's/.*:([0-9]+)$/\1/')
HEALTH_URL="http://127.0.0.1:${HOST_PORT}/api/products?perPage=1"
info "انتظار برای پاسخ فروشگاه (${HEALTH_URL}) — حداکثر ۷ دقیقه (Migrationهای اولیه)"
READY=0
for _ in $(seq 1 84); do
  if curl -fsS --max-time 5 "$HEALTH_URL" >/dev/null 2>&1; then READY=1; break; fi
  sleep 5
done
[ "$READY" = 1 ] || { info "لاگ: ./digistore.sh logs   |   عیب‌یابی: TROUBLESHOOTING-FA.md"; fail "فروشگاه در مهلت مقرر پاسخ نداد"; }
ok "فروشگاه پاسخ 200 داد (Migrationها هنگام بوت امن اجرا شدند)"

if docker compose -f docker-compose.prod.yml --env-file .env exec -T realtime \
     bun -e "fetch('http://127.0.0.1:3004/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
  ok "سرویس Realtime سالم است (چت/اعلان زنده)"
else
  warn "Realtime هنوز پاسخ سلامت نداد — بعداً ./digistore.sh health را ببینید"
fi

# ---------- نتیجه ----------
echo ""
echo -e "${C_G}  ================= نصب کامل شد =================${C_0}"
echo "   فروشگاه (روی خود سرور):   http://127.0.0.1:${HOST_PORT}"
echo "   پنل مدیریت:                http://127.0.0.1:${HOST_PORT}/admin"
echo ""
echo "   ⚠ پورت‌ها فقط روی loopback منتشر شده‌اند."
echo "     برای دسترسی اینترنتی: Reverse Proxy با HTTPS راه بیندازید —"
echo "     نمونه آماده: caddy/Caddyfile.example  (راهنما: INSTALL-LINUX-FA.md)"
echo ""
if grep -qE '^ADMIN_PHONE=..' .env; then
  echo "   مدیر اولیه: طبق .env ساخته/بررسی شد"
else
  echo "   ⚠ هنوز مدیری تعریف نشده. برای ساخت:"
  echo "     ./install.sh --admin-phone 09xxxxxxxxx --admin-password '<رمز حداقل ۱۰ کاراکتر با حرف و رقم>'"
fi
echo ""
echo "   مدیریت:   ./digistore.sh status|logs|health"
echo "   بکاپ:     ./backup.sh          (راهنما: BACKUP-RESTORE-FA.md)"
echo "   ارتقا:    ./upgrade.sh <مسیر بستهٔ نسخهٔ جدید>   (راهنما: UPGRADE-FA.md)"
