#!/usr/bin/env bash
# ================================================================
#  دیجی‌استور — ارتقای امن روی Linux VPS
#  استفاده:
#    ./upgrade.sh /path/to/DigiStore-Linux-VPS-<new-version>   (تعاملی)
#    ./upgrade.sh /path/to/DigiStore-Linux-VPS-<new-version> --yes
#
#  مراحل (شکست هر گام = توقف با گزارش صریح — هرگز «موفق» جلوه داده نمی‌شود):
#    ۱) شناسایی نسخهٔ فعلی و نسخهٔ بستهٔ جدید
#    ۲) بررسی وضعیت سرویس‌ها و سلامت
#    ۳) Backup کامل پیش از تغییر (دیتابیس + رسانه‌ها + چک‌سام)
#    ۴) انتقال سورس جدید (حفظ .env / backups / VERSION)
#    ۵) ساخت ایمیج‌های نسخهٔ جدید + Migrationهای امن هنگام بوت
#       (رانر Migration خودش پیش از تغییر، Backup اجباری می‌گیرد؛
#        شکست Migration = توقف Startup — fail-closed)
#    ۶) Health Check
#    ۷) ثبت نتیجه در upgrade.log
#
#  Rollback (مستند در UPGRADE-FA.md):
#    - نسخهٔ قبلی: DIGISTORE_VERSION را در .env به نسخهٔ قبل برگردانید
#      و ./digistore.sh restart — ایمیج قبلی حذف نشده است.
#    - دادهها: ./restore.sh backups/<pre-upgrade>/... --yes
# ================================================================
set -euo pipefail
cd "$(dirname "$0")"

NEW_DIR=""
CONFIRM=0
while [ $# -gt 0 ]; do
  case "$1" in
    --yes) CONFIRM=1; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) NEW_DIR="$1"; shift ;;
  esac
done

if [ -z "$NEW_DIR" ] || [ ! -d "$NEW_DIR" ]; then
  echo "⛔ مسیر بستهٔ نسخهٔ جدید را بدهید:  ./upgrade.sh /path/to/DigiStore-Linux-VPS-<ver> [--yes]"
  exit 1
fi
NEW_DIR="$(cd "$NEW_DIR" && pwd)"
[ -f "$NEW_DIR/docker-compose.prod.yml" ] || { echo "⛔ بستهٔ جدید docker-compose.prod.yml ندارد — بسته نامعتبر است"; exit 1; }
[ -f "$NEW_DIR/Dockerfile" ] || { echo "⛔ بستهٔ جدید Dockerfile ندارد — بسته نامعتبر است"; exit 1; }

COMPOSE_FILE="docker-compose.prod.yml"
compose() { docker compose -f "$COMPOSE_FILE" --env-file .env "$@"; }
[ -f .env ] || { echo "⛔ .env پیدا نشد — ابتدا ./install.sh"; exit 1; }

# ---------- ۱) نسخه‌ها ----------
CURRENT_VERSION="$(cat VERSION 2>/dev/null || echo 'unknown')"
NEW_VERSION="$(cat "$NEW_DIR/VERSION" 2>/dev/null || echo 'unknown')"
echo "== ارتقا: ${CURRENT_VERSION} → ${NEW_VERSION}"

if [ "$NEW_VERSION" = "$CURRENT_VERSION" ]; then
  echo "  [!] نسخهٔ بستهٔ جدید همان نسخهٔ فعلی است — ارتقا ادامه می‌یابد (force)"
fi

# ---------- ۲) وضعیت سرویس‌ها ----------
echo "== بررسی وضعیت سرویس‌ها"
APP_CID="$(compose ps -q app)"
if [ -z "$APP_CID" ] || [ "$(docker inspect -f '{{.State.Running}}' "$APP_CID" 2>/dev/null || true)" != "true" ]; then
  echo "  [!] سرویس در حال اجرا نیست — ارتقا در حالت خاموش انجام می‌شود (بدون Health Check قبل)"
fi
HOST_PORT=$(grep -E '^APP_PUBLISH=' .env | cut -d= -f2- | tail -1)
PORT=$(echo "${HOST_PORT:-127.0.0.1:3000:3000}" | sed -E 's/.*:([0-9]+)$/\1/')

# ---------- تأیید ----------
if [ "$CONFIRM" != 1 ]; then
  echo ""
  echo "  ⚠ سورس‌ها جایگزین می‌شوند (حفظ: .env ، backups/ ، VERSION بعد از موفقیت)."
  read -r -p "  برای ادامه YES تایپ کنید: " ANS
  [ "$ANS" = "YES" ] || { echo "لغو شد."; exit 0; }
fi

# ---------- ۳) Backup پیش از تغییر ----------
echo "== Backup کامل پیش از ارتقا (الزامی — شکست = توقف ارتقا)"
./backup.sh -l "pre-upgrade-${CURRENT_VERSION}" \
  || { echo "⛔ Backup پیش از ارتقا ناموفق بود — ارتقا متوقف شد."; exit 1; }
PRE_BACKUP_DIR=$(ls -dt backups/*pre-upgrade* 2>/dev/null | head -1 || true)
[ -n "$PRE_BACKUP_DIR" ] && echo "  [OK] بکاپ: ${PRE_BACKUP_DIR}"

# ---------- ۴) انتقال سورس جدید (حفظ فایل‌های محلی) ----------
echo "== انتقال سورس نسخهٔ جدید (حفظ .env / backups / VERSION)"
SAFE_LIST=(".env" "backups" "VERSION" "upgrade.log")
for item in "${SAFE_LIST[@]}"; do
  if [ -e "$item" ]; then
    mv "$item" "$item.upgrade-tmp" \
      || { echo "⛔ جابه‌جایی $item ناموفق بود"; exit 1; }
  fi
done

restore_safe_items() {
  for item in "${SAFE_LIST[@]}"; do
    if [ -e "$item.upgrade-tmp" ]; then
      rm -rf "$item" 2>/dev/null || true
      mv "$item.upgrade-tmp" "$item"
    fi
  done
}

# اگر انتقال شکست بخوردد، وضعیت قبلی را برگردان
copy_ok=1
if ! (cd "$NEW_DIR" && tar -cf - \
        --exclude='.env' --exclude='backups' --exclude='VERSION' \
        --exclude='upgrade.log' \
        --exclude='.upgrade-tmp' .) | tar -xf - -C "$(pwd)"; then
  copy_ok=0
fi
if [ "$copy_ok" != 1 ]; then
  restore_safe_items
  echo "⛔ انتقال سورس جدید ناموفق بود — کد قبلی سر جای خودش است. ارتقا متوقف شد."
  exit 1
fi
restore_safe_items

# نسخهٔ جدید را در .env ثبت کن (تگ ایمیج جدید؛ ایمیج قبلی برای Rollback می‌ماند)
if [ "$NEW_VERSION" != "unknown" ]; then
  sed -i "s|^DIGISTORE_VERSION=.*|DIGISTORE_VERSION=${NEW_VERSION}|" .env
  echo "  [OK] DIGISTORE_VERSION=${NEW_VERSION} (ایمیج قبلی برای Rollback باقی است)"
fi

# ---------- ۵) ساخت + ارتقا (Migration داخل بوت، fail-closed) ----------
echo "== ساخت ایمیج‌ها و راه‌اندازی (Migrationها هنگام بوت امن اجرا می‌شوند)"
compose up -d --build \
  || { echo ""; \
       echo "⛔ ساخت/راه‌اندازی ناموفق بود — سرویس روی نسخهٔ قبلی ممکن است متوقف باشد."; \
       echo "  Rollback: DIGISTORE_VERSION در .env را به ${CURRENT_VERSION} برگردانید و ./digistore.sh restart"; \
       echo "  بکاپ داده: ${PRE_BACKUP_DIR:-backups/}"; exit 1; }

# ---------- ۶) Health Check ----------
echo "== Health Check پس از ارتقا (حداکثر ۷ دقیقه)"
HEALTH_OK=0
for _ in $(seq 1 84); do
  if curl -fsS --max-time 5 "http://127.0.0.1:${PORT}/api/products?perPage=1" >/dev/null 2>&1; then
    HEALTH_OK=1; break
  fi
  sleep 5
done

# ---------- ۷) ثبت نتیجه ----------
if [ "$HEALTH_OK" != 1 ]; then
  echo "$(date '+%Y-%m-%d %H:%M:%S') | FAILED | ${CURRENT_VERSION} -> ${NEW_VERSION} | backup: ${PRE_BACKUP_DIR:-n/a}" >> upgrade.log
  echo ""
  echo "⛔ ارتقا «ناموفق» بود — فروشگاه پاسخ نداد. سرویس را دست‌نخورده رها نکنید:"
  echo "   ۱) لاگ: ./digistore.sh logs"
  echo "   ۲) Rollback کد:  DIGISTORE_VERSION=${CURRENT_VERSION} در .env  سپس  ./digistore.sh restart"
  echo "   ۳) Rollback داده: ./restore.sh \"${PRE_BACKUP_DIR}/<digistore-....db>\" --yes"
  echo "   جزئیات کامل: UPGRADE-FA.md"
  exit 1
fi

echo "$NEW_VERSION" > VERSION
echo "$(date '+%Y-%m-%d %H:%M:%S') | SUCCESS | ${CURRENT_VERSION} -> ${NEW_VERSION} | backup: ${PRE_BACKUP_DIR:-n/a}" >> upgrade.log

echo ""
echo "  ================== ارتقا موفق بود =================="
echo "  نسخهٔ فعلی: ${NEW_VERSION}   (قبلی: ${CURRENT_VERSION})"
echo "  بکاپ قبل از ارتقا: ${PRE_BACKUP_DIR:-n/a}"
echo "  فروشگاه: http://127.0.0.1:${PORT}"
