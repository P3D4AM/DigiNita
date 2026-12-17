#!/usr/bin/env bash
# ============================================================
# Phase 7.6 — بازیابی دستی نسخه پشتیبان
#
# استفاده:
#   bash scripts/backup/restore.sh <فایل پشتیبان> [--target <DATABASE_URL>] [--yes]
#
# نمونه‌ها:
#   # بازیابی روی دیتابیس اصلی (نیازمند تأیید --yes + بکاپ ایمنی خودکار)
#   bash scripts/backup/restore.sh backups/daily/digistore-...db --yes
#
#   # بازیابی روی دیتابیس دیگر (مثلاً staging)
#   bash scripts/backup/restore.sh backups/daily/digistore-...dump \
#        --target postgresql://user:pass@host:5432/staging --yes
#
# ⛔ بازیابی روی دیتابیس اصلی بدون --yes انجام نمی‌شود.
# ============================================================
set -euo pipefail

FILE=""
TARGET=""
CONFIRM=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="$2"; shift 2 ;;
    --yes) CONFIRM=true; shift ;;
    *) FILE="$1"; shift ;;
  esac
done

if [[ -z "$FILE" || ! -f "$FILE" ]]; then
  echo "⛔ فایل پشتیبان مشخص/موجود نیست: $FILE"
  echo "   فهرست نسخه‌ها: ls backups/*/ "
  exit 1
fi

# خواندن DATABASE_URL از .env (اگر target داده نشد)
if [[ -z "$TARGET" ]]; then
  TARGET=$(grep -E '^DATABASE_URL=' .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d '"' || true)
fi
if [[ -z "$TARGET" ]]; then
  echo "⛔ نه --target داده شد و نه .env شامل DATABASE_URL است"
  exit 1
fi

# sha256 را اگر فایل کناری موجود است راستی‌آزمایی کن
if [[ -f "$FILE.sha256" ]]; then
  if command -v sha256sum >/dev/null 2>&1; then
    if sha256sum -c "$FILE.sha256" >/dev/null 2>&1; then
      echo "🔐 sha256 مطابقت دارد ✓"
    else
      echo "⛔ sha256 مطابقت ندارد — فایل پشتیبان خراب/دستکاری شده است!"
      exit 1
    fi
  fi
fi

# ---------- بازیابی SQLite ----------
if [[ "$TARGET" == file:* ]]; then
  DB_PATH="${TARGET#file:}"
  if [[ ! "$FILE" == *.db ]]; then
    echo "⛔ این پشتیبان SQLite نیست (پسوند .db لازم)"
    exit 1
  fi
  if [[ "$CONFIRM" != true ]]; then
    echo "⚠️  بازیابی روی دیتابیس اصلی: $DB_PATH"
    echo "   فایل فعلی با بکاپ ایمنی جایگزین می‌شود. برای تأیید --yes بدهید."
    exit 1
  fi
  # بکاپ ایمنی از وضعیت فعلی (قبل از بازنویسی)
  SAFETY="${DB_PATH}.pre-restore-$(date +%Y%m%d-%H%M%S)"
  cp "$DB_PATH" "$SAFETY"
  echo "🛡  بکاپ ایمنی وضعیت فعلی: $SAFETY"
  # اپ باید در حال نوشتن نباشد — WAL را جمع کن و جایگزین کن
  cp "$FILE" "$DB_PATH"
  rm -f "${DB_PATH}-wal" "${DB_PATH}-shm"
  echo "✅ بازیابی شد: $DB_PATH"
  echo "   (اگر سرور در حال اجراست، ری‌استرت کنید تا اتصال‌ها تازه شوند)"
  exit 0
fi

# ---------- بازیابی PostgreSQL ----------
if [[ "$TARGET" == postgresql://* || "$TARGET" == postgres://* ]]; then
  if [[ ! "$FILE" == *.dump ]]; then
    echo "⛔ این پشتیبان PostgreSQL نیست (پسوند .dump از pg_dump -Fc لازم)"
    exit 1
  fi
  # تجزیه URL
  PROTO="${TARGET%%://*}"
  REST="${TARGET#*://}"
  USERPART="${REST%%@*}"          # user:pass
  HOSTPART="${REST#*@}"           # host:port/db
  PGUSER="${USERPART%%:*}"
  PGPASS="${USERPART#*:}"
  [[ "$PGPASS" == "$USERPART" ]] && PGPASS=""
  HOSTPORT="${HOSTPART%%/*}"
  PGDB="${HOSTPART#*/}"
  PGHOST="${HOSTPORT%%:*}"
  PGPORT="${HOSTPORT#*:}"
  [[ "$PGPORT" == "$HOSTPORT" ]] && PGPORT="5432"
  export PGHOST PGPORT PGUSER PGPASS

  if [[ "$CONFIRM" != true ]]; then
    echo "⚠️  بازیابی روی دیتابیس: $PGDB @ $PGHOST:$PGPORT"
    echo "   جداول موجود drop و از پشتیبان ساخته می‌شوند. برای تأیید --yes بدهید."
    exit 1
  fi

  PG_RESTORE="${PG_RESTORE:-pg_restore}"
  "$PG_RESTORE" --clean --if-exists --no-owner --no-privileges -d "$PGDB" "$FILE"
  echo "✅ بازیابی شد روی $PGDB @ $PGHOST:$PGPORT"
  exit 0
fi

echo "⛔ DATABASE_URL پشتیبانی نمی‌شود: ${TARGET:0:20}..."
exit 1
