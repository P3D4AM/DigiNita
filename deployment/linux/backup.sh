#!/usr/bin/env bash
# ================================================================
#  دیجی‌استور — پشتیبان‌گیری کامل روی Linux VPS (دیتابیس + رسانه‌ها)
#  استفاده:
#    ./backup.sh                      (بکاپ با تاریخ/ساعت)
#    ./backup.sh -l "before-edit"    (با برچسب دلخواه)
#
#  خروجی: پوشهٔ backups/<yyyy-mm-dd-HHMMSS>[-label] شامل:
#    digistore-<stamp>.db / .sha256 / .meta.json
#    digistore-media-<stamp>.tar.gz / .sha256   (رسانه‌های uploads)
#
#  ⚠ Secretها هرگز داخل Backup نیستند — برای بازسازی کامل روی
#     سرور دیگر، فایل .env را جداگانه و امن نگه دارید.
# ================================================================
set -euo pipefail
cd "$(dirname "$0")"

LABEL=""
while [ $# -gt 0 ]; do
  case "$1" in
    -l|--label) LABEL="${2:?--label needs value}"; shift 2 ;;
    *) echo "پارامتر ناشناخته: $1"; exit 1 ;;
  esac
done

COMPOSE_FILE="docker-compose.prod.yml"
compose() { docker compose -f "$COMPOSE_FILE" --env-file .env "$@"; }

[ -f .env ] || { echo "⛔ .env پیدا نشد — ابتدا ./install.sh"; exit 1; }
APP_CID="$(compose ps -q app)"
if [ -z "$APP_CID" ] || [ "$(docker inspect -f '{{.State.Running}}' "$APP_CID" 2>/dev/null || true)" != "true" ]; then
  echo "⛔ سرویس فروشگاه در حال اجرا نیست — ابتدا ./digistore.sh start"
  exit 1
fi

remote_list() { compose exec -T app sh -c 'ls -1 /app/backups/adhoc 2>/dev/null' || true; }

BEFORE="$(remote_list)"
echo "== گرفتن بکاپ داخل کانتینر (VACUUM INTO + رسانه‌ها)"
compose exec -T app bun scripts/backup/backup.ts adhoc \
  || { echo "⛔ بکاپ داخل کانتینر ناموفق بود"; exit 1; }

AFTER="$(remote_list)"
# فایل‌های تازهٔ این اجرا (تفاضل مجموعه‌ها)
mapfile -t NEW_FILES < <(comm -13 <(echo "$BEFORE" | sort -u) <(echo "$AFTER" | sort -u) | grep -v '^[[:space:]]*$' || true)

if [ "${#NEW_FILES[@]}" -eq 0 ]; then
  echo "  [!] فایل جدیدی ساخته نشد — جدیدترین مجموعهٔ موجود کپی می‌شود"
  LATEST_DB=$(echo "$AFTER" | grep -E '^digistore-.*\.db$' | sort -r | head -1 || true)
  [ -n "$LATEST_DB" ] || { echo "⛔ هیچ فایل بکاپی یافت نشد"; exit 1; }
  STAMP_BASE=$(echo "$LATEST_DB" | sed -E 's/^digistore-//; s/\.db$//')
  mapfile -t NEW_FILES < <(echo "$AFTER" | grep -F "$STAMP_BASE" || true)
fi

STAMP="$(date '+%Y-%m-%d-%H%M%S')"
[ -n "$LABEL" ] && STAMP="${STAMP}-$(echo "$LABEL" | tr -c 'A-Za-z0-9._-' '_')"
DEST="backups/${STAMP}"
mkdir -p "$DEST"

echo "== کپی به ${DEST}"
for f in "${NEW_FILES[@]}"; do
  [ -n "$f" ] || continue
  compose cp "app:/app/backups/adhoc/${f}" "${DEST}/${f}" \
    || { echo "⛔ کپی ناموفق: $f"; exit 1; }
done
echo "  [OK] ${#NEW_FILES[@]} فایل کپی شد"

echo "== راستی‌آزمایی SHA-256"
for f in "${NEW_FILES[@]}"; do
  [ -n "$f" ] || continue
  SUM_FILE="${DEST}/${f}.sha256"
  if [ -f "$SUM_FILE" ]; then
    if (cd "$DEST" && sha256sum -c "$(basename "$SUM_FILE")" >/dev/null 2>&1); then
      echo "  [OK] sha256 مطابقت دارد: $f"
    else
      echo "  [X] sha256 مطابقت ندارد: $f — این بکاپ را معتبر فرض نکنید!"
      exit 1
    fi
  fi
done

SIZE=$(du -sm "$DEST" | cut -f1)
LATEST_DB_LOCAL=$(ls "$DEST"/digistore-*.db 2>/dev/null | head -1 || true)
echo ""
echo "  ================== بکاپ آماده =================="
echo "  مسیر: $(pwd)/${DEST}"
echo "  حجم: ${SIZE} مگابایت"
if [ -n "$LATEST_DB_LOCAL" ]; then
  echo "  بازیابی: ./restore.sh \"${LATEST_DB_LOCAL}\" --yes"
fi
echo "  انتقال به سرور دیگر: پوشهٔ backups/ + فایل .env (BACKUP-RESTORE-FA.md)"
