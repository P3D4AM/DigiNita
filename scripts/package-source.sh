#!/usr/bin/env bash
# =============================================================
#  دیجی‌استور — بسته‌بندی سورس کامل برای انتشار خارجی
#
#  استفاده:  bash scripts/package-source.sh
#  خروجی:    download/digistore-source-<date>.zip
#
#  چه چیزی داخل بسته می‌آید:
#    ✓ کل سورس + پیکربندی‌ها + Docker + اسکریپت‌های نصب/seed
#    ✓ دیتابیس کامل با داده فعلی (اسنپ‌شات سازگار VACUUM INTO)
#    ✓ آخرین بکاپ روزانه در backups/daily
#    ✓ README.md راهنمای نصب ۴ محیطه + جزوه‌های PDF در docs/guides
#  چه چیزی حذف می‌شود:
#    ✗ node_modules / .next / .git / .env (رازها!) / لاگ‌ها
#    ✗ اسکرین‌شات‌ها و خروجی‌های تست (scripts/*.png و…)
# =============================================================
set -euo pipefail
cd "$(dirname "$0")/.."

STAMP=$(date +%Y-%m-%d)
STAGE=".pkg-stage"
PKG="digistore-source-${STAMP}"
OUT="download/${PKG}.zip"

for cmd in rsync zip unzip bun; do
  command -v "$cmd" >/dev/null || { echo "⛔ $cmd نصب نیست"; exit 1; }
done

# ---------- ۰) بکاپ تازه و سازگار از دیتابیس (حتی وسط کار سرور) ----------
echo "▶ گرفتن اسنپ‌شات تازه دیتابیس (VACUUM INTO)…"
bun scripts/backup/backup.ts daily >/dev/null
LATEST=$(ls -t backups/daily/digistore-*.db | head -1)
echo "  ✔ ${LATEST}"

# ---------- ۱) آماده‌سازی stage ----------
echo "▶ آماده‌سازی پوشه موقت…"
rm -rf "$STAGE"
mkdir -p "$STAGE/$PKG"

# ---------- ۲) کپی سورس (بدون موارد غیرلازم) ----------
echo "▶ کپی سورس با rsync…"
rsync -a \
  --exclude 'node_modules/' \
  --exclude '.next/' \
  --exclude '.git/' \
  --exclude '.pkg-stage/' \
  --exclude '.zscripts/' \
  --exclude 'skills/' \
  --exclude 'tool-results/' \
  --exclude 'download/' \
  --exclude 'upload/' \
  --exclude 'backups/' \
  --exclude 'coverage/' \
  --exclude '.vercel/' \
  --exclude '.claude/' \
  --exclude '.z-ai-config' \
  --exclude 'local-*' \
  --exclude 'worklog.md' \
  --exclude '*.log' \
  --exclude '*.tsbuildinfo' \
  --exclude 'next-env.d.ts' \
  --exclude '.DS_Store' \
  --include '.env.example' \
  --exclude '.env' \
  --exclude '.env.*' \
  --exclude 'db/custom.db-wal' \
  --exclude 'db/custom.db-shm' \
  --exclude 'db/*.db-journal' \
  --exclude 'scripts/*.png' \
  --exclude '*.raw' \
  --exclude 'scripts/test-shots/' \
  --exclude 'scripts/external-upload/' \
  --exclude 'scripts/edu-pdfs/pv*.png' \
  --exclude 'scripts/edu-pdfs/*.pdf' \
  ./ "$STAGE/$PKG/"

# ---------- ۳) دیتابیس: جایگزینی با اسنپ‌شات سازگار + بکاپ روزانه ----------
echo "▶ قرار دادن دیتابیس و بکاپ داخل بسته…"
cp "$LATEST" "$STAGE/$PKG/db/custom.db"
mkdir -p "$STAGE/$PKG/backups/daily"
cp "$LATEST" "$STAGE/$PKG/backups/daily/"
[ -f "${LATEST}.sha256" ]   && cp "${LATEST}.sha256"   "$STAGE/$PKG/backups/daily/"
[ -f "${LATEST}.meta.json" ] && cp "${LATEST}.meta.json" "$STAGE/$PKG/backups/daily/"

# ---------- ۴) جزوه‌های PDF داخل docs/guides ----------
echo "▶ کپی جزوه‌های راهنما…"
mkdir -p "$STAGE/$PKG/docs/guides"
cp scripts/external-upload/digistore-1-installation-guide.pdf "$STAGE/$PKG/docs/guides/"
cp scripts/external-upload/digistore-2-features.pdf            "$STAGE/$PKG/docs/guides/"
cp scripts/external-upload/digistore-3-technologies.pdf        "$STAGE/$PKG/docs/guides/"

# ---------- ۵) ساخت ZIP ----------
echo "▶ ساخت ZIP…"
mkdir -p download
rm -f "$OUT"
(cd "$STAGE" && zip -qr "${OLDPWD}/${OUT}" "$PKG")

# ---------- ۶) راستی‌آزمایی ----------
echo "▶ راستی‌آزمایی بسته…"
test -f "$STAGE/$PKG/README.md"             || { echo "⛔ README نیست"; exit 1; }
test -f "$STAGE/$PKG/.env.example"          || { echo "⛔ .env.example نیست"; exit 1; }
test -f "$STAGE/$PKG/db/custom.db"          || { echo "⛔ دیتابیس نیست"; exit 1; }
test -f "$STAGE/$PKG/package.json"          || { echo "⛔ package.json نیست"; exit 1; }
test -f "$STAGE/$PKG/scripts/setup-local.sh" || { echo "⛔ اسکریپت نصب نیست"; exit 1; }
test -f "$STAGE/$PKG/docker-compose.yml"    || { echo "⛔ docker-compose نیست"; exit 1; }
unzip -t "$OUT" >/dev/null                   || { echo "⛔ ZIP خراب است"; exit 1; }

# هیچ فایل .env واقعی (راز) نباید داخل بسته باشد
LEAK=$(unzip -l "$OUT" | awk '{print $4}' | grep -E '\.env$|\.env\.[^e]' || true)
if [ -n "$LEAK" ]; then
  echo "⛔ نشت فایل env در بسته:"; echo "$LEAK"; exit 1
fi
echo "  ✔ هیچ فایل راز (.env) داخل بسته نیست"

# تعداد فایل‌ها و حجم
FILES=$(unzip -l "$OUT" | tail -1 | awk '{print $2}')
SIZE=$(du -h "$OUT" | cut -f1)

rm -rf "$STAGE"

echo ""
echo "╔══════════════════════════════════════════════╗"
echo "  ✔ بسته سورس آماده شد"
echo "  📦 $OUT"
echo "  📄 $FILES فایل — حجم: $SIZE"
echo "╚══════════════════════════════════════════════╝"
