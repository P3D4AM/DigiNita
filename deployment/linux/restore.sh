#!/usr/bin/env bash
# ================================================================
#  دیجی‌استور — بازیابی نسخه پشتیبان روی Linux VPS
#  استفاده:
#    ./restore.sh backups/<dir>/digistore-<stamp>.db --yes
#    ./restore.sh backups/<dir>/digistore-<stamp>.db \
#                 --media backups/<dir>/digistore-media-<stamp>.tar.gz --yes
#
#  ایمنی:
#    - بدون --yes (یا پاسخ منفی به سؤال) هیچ چیزی جایگزین نمی‌شود.
#    - چک‌سام فایل‌ها پیش از بازیابی راستی‌آزمایی می‌شود.
#    - از وضعیت فعلی، بکاپ ایمنی (pre-restore) گرفته می‌شود.
#    - شکست در هر گام = گزارش صریح خطا؛ هرگز «موفق» جلوه داده نمی‌شود.
# ================================================================
set -euo pipefail
cd "$(dirname "$0")"

FILE=""
MEDIA=""
CONFIRM=0
while [ $# -gt 0 ]; do
  case "$1" in
    --media) MEDIA="${2:?--media needs value}"; shift 2 ;;
    --yes) CONFIRM=1; shift ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) FILE="$1"; shift ;;
  esac
done

COMPOSE_FILE="docker-compose.prod.yml"
compose() { docker compose -f "$COMPOSE_FILE" --env-file .env "$@"; }

[ -f .env ] || { echo "⛔ .env پیدا نشد — ابتدا ./install.sh"; exit 1; }
[ -n "$FILE" ] && [ -f "$FILE" ] || { echo "⛔ فایل پشتیبان مشخص/موجود نیست: ${FILE:-<خالی>}"; exit 1; }
FILE="$(cd "$(dirname "$FILE")" && pwd)/$(basename "$FILE")"
case "$FILE" in
  *.db) : ;;
  *) echo "⛔ فایل بکاپ SQLite باید پسوند .db داشته باشد"; exit 1 ;;
esac

# رسانهٔ متناظر اگر داده نشد، خودکار پیدا کن
if [ -z "$MEDIA" ]; then
  STAMP_PART=$(basename "$FILE" | sed -E 's/^digistore-//; s/\.db$//')
  AUTO_MEDIA="$(dirname "$FILE")/digistore-media-${STAMP_PART}.tar.gz"
  if [ -f "$AUTO_MEDIA" ]; then
    MEDIA="$AUTO_MEDIA"
    echo "  [i] فایل رسانهٔ متناظر پیدا شد: $(basename "$MEDIA")"
  fi
fi
if [ -n "$MEDIA" ] && [ ! -f "$MEDIA" ]; then
  echo "⛔ فایل رسانه پیدا نشد: $MEDIA"; exit 1
fi

APP_CID="$(compose ps -q app)"
if [ -z "$APP_CID" ] || [ "$(docker inspect -f '{{.State.Running}}' "$APP_CID" 2>/dev/null || true)" != "true" ]; then
  echo "⛔ سرویس فروشگاه در حال اجرا نیست — ابتدا ./digistore.sh start"; exit 1
fi

# ---------- راستی‌آزمایی چک‌سام ----------
verify_one() {
  local f="$1"
  if [ -f "${f}.sha256" ]; then
    if (cd "$(dirname "$f")" && sha256sum -c "$(basename "${f}.sha256")" >/dev/null 2>&1); then
      echo "  [OK] sha256 مطابقت دارد: $(basename "$f")"
    else
      echo "  [X] sha256 مطابقت ندارد — فایل خراب/دستکاری‌شده: $f"
      exit 1
    fi
  else
    echo "  [!] فایل چک‌سام کنار $(basename "$f") نیست — بدون راستی‌آزمایی ادامه"
  fi
}
echo "== راستی‌آزمایی SHA-256"
verify_one "$FILE"
[ -n "$MEDIA" ] && verify_one "$MEDIA"

# ---------- تأیید صریح ----------
if [ "$CONFIRM" != 1 ]; then
  echo ""
  echo "  فایل: $(basename "$FILE")"
  [ -n "$MEDIA" ] && echo "  رسانه: $(basename "$MEDIA")"
  echo "  ⚠ دیتابیس و رسانه‌های «فعلی» با این نسخه جایگزین می‌شوند."
  echo "     (از وضعیت فعلی، بکاپ ایمنی گرفته می‌شود)"
  read -r -p "  برای ادامه YES تایپ کنید: " ANS
  [ "$ANS" = "YES" ] || { echo "لغو شد — هیچ تغییری انجام نشد."; exit 0; }
fi

# ---------- بکاپ ایمنی از وضعیت فعلی ----------
echo "== بکاپ ایمنی از وضعیت فعلی (pre-restore)"
./backup.sh -l pre-restore \
  || { echo "⛔ بکاپ ایمنی ناموفق بود — بازیابی متوقف شد (وضعیت فعلی دست‌نخورده است)."; exit 1; }

# ---------- اجرای بازیابی داخل کانتینر ----------
# (اپ روشن می‌ماند چون docker exec تنها روی کانتینرِ در حال اجرا کار می‌کند؛
#  بلافاصله بعد از بازیابی، اپ restart می‌شود تا اتصال‌های SQLite تازه شوند)
echo "== انتقال فایل‌ها به کانتینر"
compose cp "$FILE" app:/tmp/restore.db \
  || { echo "⛔ کپی دیتابیس به کانتینر ناموفق بود"; exit 1; }
RESTORE_ARGS=(exec -T app bash scripts/backup/restore.sh /tmp/restore.db --target file:/app/db/custom.db --yes)
if [ -n "$MEDIA" ]; then
  compose cp "$MEDIA" app:/tmp/restore-media.tar.gz \
    || { echo "⛔ کپی رسانه به کانتینر ناموفق بود"; exit 1; }
  RESTORE_ARGS+=(--media /tmp/restore-media.tar.gz)
fi

echo "== بازیابی دیتابیس$( [ -n "$MEDIA" ] && echo ' و رسانه‌ها' )"
compose "${RESTORE_ARGS[@]}" \
  || { echo ""; echo "⛔ بازیابی ناموفق بود — خروجی بالا را ببینید."; \
       echo "  وضعیت فعلی: بکاپ‌های pre-restore در پوشهٔ backups آماده بازگشت‌اند."; exit 1; }

# ---------- restart اپ (اتصال‌های SQLite تازه شوند) و سلامت ----------
echo "== راه‌اندازی مجدد اپ و بررسی سلامت"
compose restart app >/dev/null
HEALTH_OK=0
HOST_PORT=$(grep -E '^APP_PUBLISH=' .env | cut -d= -f2- | tail -1)
PORT=$(echo "${HOST_PORT:-127.0.0.1:3000:3000}" | sed -E 's/.*:([0-9]+)$/\1/')
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "http://127.0.0.1:${PORT}/api/products?perPage=1" >/dev/null 2>&1; then
    HEALTH_OK=1; break
  fi
  sleep 5
done
if [ "$HEALTH_OK" != 1 ]; then
  echo "  [X] بعد از بازیابی، فروشگاه پاسخ نداد — لاگ: ./digistore.sh logs"
  echo "      بازگشت به قبل: همین اسکریپت را با جدیدترین بکاپ pre-restore اجرا کنید."
  exit 1
fi
echo ""
echo "  ================== بازیابی کامل و سالم شد =================="
echo "  فروشگاه: http://127.0.0.1:${PORT}   (پنل: /admin)"
