#!/usr/bin/env bash
# ============================================================
# Phase 7.6 / فاز ۳ — بازیابی دستی نسخه پشتیبان
# (دیتابیس + فایل‌های رسانه)
#
# استفاده:
#   bash scripts/backup/restore.sh <فایل پشتیبان> [--target <DATABASE_URL>] \
#        [--media <فایل رسانه tar.gz>] [--media-dir <مسیر uploads>] [--yes]
#
# نمونه‌ها:
#   # بازیابی روی دیتابیس اصلی (نیازمند تأیید --yes + بکاپ ایمنی خودکار)
#   bash scripts/backup/restore.sh backups/daily/digistore-...db \
#        --media backups/daily/digistore-media-...tar.gz --yes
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
MEDIA=""
MEDIA_DIR=""
CONFIRM=false
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target) TARGET="$2"; shift 2 ;;
    --media) MEDIA="$2"; shift 2 ;;
    --media-dir) MEDIA_DIR="$2"; shift 2 ;;
    --yes) CONFIRM=true; shift ;;
    *) FILE="$1"; shift ;;
  esac
done

if [[ -z "$FILE" || ! -f "$FILE" ]]; then
  echo "⛔ فایل پشتیبان مشخص/موجود نیست: $FILE"
  echo "   فهرست نسخه‌ها: ls backups/*/ "
  exit 1
fi

# اگر media داده نشد، فایل متناظر با همان timestamp را خودکار پیدا کن
if [[ -z "$MEDIA" ]]; then
  STAMP_PART="${FILE##*/digistore-}"     # <stamp>.db یا <stamp>.dump
  STAMP_PART="${STAMP_PART%.*}"
  AUTO_MEDIA="$(dirname "$FILE")/digistore-media-${STAMP_PART}.tar.gz"
  [[ -f "$AUTO_MEDIA" ]] && MEDIA="$AUTO_MEDIA"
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
verify_sum() {
  local f="$1"
  if [[ -f "$f.sha256" ]]; then
    if command -v sha256sum >/dev/null 2>&1; then
      if (cd "$(dirname "$f")" && sha256sum -c "$(basename "$f.sha256")") >/dev/null 2>&1; then
        echo "🔐 sha256 مطابقت دارد ✓ ($(basename "$f"))"
      else
        echo "⛔ sha256 مطابقت ندارد — فایل پشتیبان خراب/دستکاری شده است! ($(basename "$f"))"
        exit 1
      fi
    fi
  fi
}
verify_sum "$FILE"
[[ -n "$MEDIA" ]] && verify_sum "$MEDIA"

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
  if [[ -s "$DB_PATH" ]]; then
    SAFETY="${DB_PATH}.pre-restore-$(date +%Y%m%d-%H%M%S)"
    cp "$DB_PATH" "$SAFETY"
    echo "🛡  بکاپ ایمنی وضعیت فعلی: $SAFETY"
  fi
  # اپ باید در حال نوشتن نباشد — WAL را جمع کن و جایگزین کن
  cp "$FILE" "$DB_PATH"
  rm -f "${DB_PATH}-wal" "${DB_PATH}-shm"
  echo "✅ دیتابیس بازیابی شد: $DB_PATH"
  echo "   (اگر سرور در حال اجراست، ری‌استارت کنید تا اتصال‌ها تازه شوند)"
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

  # بکاپ ایمنی از وضعیت فعلی (قبل از بازنویسی)
  SAFETY="backups/pre-restore/digistore-pre-restore-$(date +%Y%m%d-%H%M%S).dump"
  mkdir -p "$(dirname "$SAFETY")"
  PG_DUMP_BIN="${PG_DUMP_BIN:-pg_dump}"
  if "$PG_DUMP_BIN" -Fc -d "$PGDB" > "$SAFETY" 2>/dev/null && [[ -s "$SAFETY" ]]; then
    echo "🛡  بکاپ ایمنی وضعیت فعلی: $SAFETY"
  else
    rm -f "$SAFETY"
    echo "⚠️  بکاپ ایمنی وضعیت فعلی ممکن نشد (دیتابیس خالی؟) — ادامه با --yes صریح"
  fi

  PG_RESTORE="${PG_RESTORE:-pg_restore}"
  "$PG_RESTORE" --clean --if-exists --no-owner --no-privileges -d "$PGDB" "$FILE"
  echo "✅ دیتابیس بازیابی شد روی $PGDB @ $PGHOST:$PGPORT"
fi

# ---------- بازیابی رسانه‌ها (uploads) ----------
if [[ -n "$MEDIA" ]]; then
  if [[ "$CONFIRM" != true ]]; then
    echo "⚠️  فایل رسانه موجود است ولی --yes داده نشد — رسانه‌ها بازیابی نشدند"
    exit 1
  fi
  DEST="${MEDIA_DIR:-public}"
  # بکاپ ایمنی از uploads فعلی
  if [[ -d "$DEST/uploads" ]] && [[ -n "$(ls -A "$DEST/uploads" 2>/dev/null)" ]]; then
    SAFETY_MEDIA="backups/pre-restore/uploads-pre-restore-$(date +%Y%m%d-%H%M%S).tar.gz"
    mkdir -p "$(dirname "$SAFETY_MEDIA")"
    tar -czf "$SAFETY_MEDIA" -C "$DEST" uploads
    echo "🛡  بکاپ ایمنی رسانه‌های فعلی: $SAFETY_MEDIA"
  fi
  mkdir -p "$DEST"
  tar -xzf "$MEDIA" -C "$DEST"
  echo "✅ رسانه‌ها بازیابی شدند در: $DEST/uploads"
else
  echo "ℹ️  فایل رسانه‌ای همراه این نسخه نیست (public/uploads در زمان Backup خالی بوده است)"
fi

echo ""
echo "📌 برای Restore کامل این موارد هم لازم‌اند (خارج از فایل پشتیبان):"
echo "   JWT_SECRET، WS_INTERNAL_SECRET، ENCRYPTION_KEY و کلیدهای درگاه —"
echo "   جزئیات: docs/BACKUP.md (مقادیر محرمانه هرگز داخل Backup نیستند)"
