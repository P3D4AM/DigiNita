#!/usr/bin/env bash
# ================================================================
#  دیجی‌استور — ساخت بسته‌های استقرار (ویندوز + لینوکس VPS)
#  استفاده (از ریشهٔ مخزن):   bash deployment/build-packages.sh
#  خروجی در dist/ :
#    DigiStore-Windows-<version>.zip
#    DigiStore-Linux-VPS-<version>.tar.gz
#    SHA256SUMS.txt
#
#  اصل مهم: بسته‌ها از «وضعیت کامیت‌شده» ساخته می‌شوند (git archive)
#  → هیچ فایل محلی/.env/دیتابیس/خروجی تستی به بسته راه نمی‌یابد.
#
#  حذفیات از سورس (توجیه):
#    tests/          — فقط برای CI مخزن؛ در استقرار نقشی ندارند
#    .github/        — workflowهای مخزن؛ در بسته استقراری معنا ندارد
#    db/sqlite-client — کلاینت فروزنِ legacy بدون هیچ ارجاع در زمان اجرا
#                      (runtime از @prisma/client تولیدشده استفاده می‌کند؛
#                       ~23MB باینری بی‌استفاده) — E2E بوت کامل اپ را تأیید می‌کند
# ================================================================
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

# ---------- نسخه (منبع واحد: package.json) ----------
VERSION="$(node -e "console.log(require('./package.json').version)")"
[ -n "$VERSION" ] || { echo "⛔ نسخه از package.json خوانده نشد"; exit 1; }
echo "== نسخهٔ بسته: ${VERSION}"

# ---------- ابزارها ----------
for c in git tar zip sha256sum node; do
  command -v "$c" >/dev/null 2>&1 || { echo "⛔ $c نصب نیست"; exit 1; }
done

# ریشهٔ تمیز سورس از وضعیت کامیت‌شده
STAGE="$(mktemp -d /tmp/digistore-pkg-XXXXXX)"
trap 'rm -rf "$STAGE"' EXIT
git archive HEAD | tar -x -C "$STAGE"

# حذفیات (توجیه در سرآیند)
rm -rf "$STAGE/tests" "$STAGE/.github" "$STAGE/db/sqlite-client"

# فایل‌های مشترک
DOCS_SRC="deployment/docs"
REQUIRED_DOCS=(README-FA.md INSTALL-WINDOWS-FA.md INSTALL-LINUX-FA.md UPGRADE-FA.md BACKUP-RESTORE-FA.md TROUBLESHOOTING-FA.md)

stage_docs() {  # $1 = پوشهٔ مقصد بسته
  mkdir -p "$1/docs-fa"
  for d in "${REQUIRED_DOCS[@]}"; do
    cp "${DOCS_SRC}/${d}" "$1/docs-fa/" \
      || { echo "⛔ مستند لازم نبود: ${DOCS_SRC}/${d}"; exit 1; }
  done
}

DIST="dist"
rm -rf "$DIST"; mkdir -p "$DIST"

# ================================================================
# بستهٔ ویندوز
# ================================================================
echo "== ساخت بستهٔ ویندوز…"
WIN_DIR="DigiStore-Windows-${VERSION}"
mkdir -p "$STAGE/$WIN_DIR"
# سورس را با rsync داخل پوشهٔ بسته بریز (بدون بازکپی deployment/)
rsync -a --exclude='deployment' --exclude='dist' "$STAGE"/ "$STAGE/$WIN_DIR"/
# فایل‌های اختصاصی ویندوز (کنار docker-compose ریشه)
cp deployment/windows/Start-DigiStore.ps1    "$STAGE/$WIN_DIR/"
cp deployment/windows/Stop-DigiStore.ps1     "$STAGE/$WIN_DIR/"
cp deployment/windows/Restart-DigiStore.ps1 "$STAGE/$WIN_DIR/"
cp deployment/windows/Status-DigiStore.ps1   "$STAGE/$WIN_DIR/"
cp deployment/windows/Logs-DigiStore.ps1     "$STAGE/$WIN_DIR/"
cp deployment/windows/Backup-DigiStore.ps1   "$STAGE/$WIN_DIR/"
cp deployment/windows/Restore-DigiStore.ps1  "$STAGE/$WIN_DIR/"
cp deployment/windows/Install.bat            "$STAGE/$WIN_DIR/"
cp deployment/windows/DigiStore.Common.ps1   "$STAGE/$WIN_DIR/"
cp deployment/windows/.env.example           "$STAGE/$WIN_DIR/"
stage_docs "$STAGE/$WIN_DIR"
echo "$VERSION" > "$STAGE/$WIN_DIR/VERSION"

# بررسی ساختار الزامی ویندوز
for f in Install.bat docker-compose.yml Dockerfile Start-DigiStore.ps1 \
         Backup-DigiStore.ps1 Restore-DigiStore.ps1 .env.example \
         bun.lock package.json prisma/schema.prisma mini-services/realtime/index.ts; do
  [ -e "$STAGE/$WIN_DIR/$f" ] || { echo "⛔ فایل الزامی بستهٔ ویندوز نبود: $f"; exit 1; }
done

(cd "$STAGE" && zip -r -X -q "$REPO_ROOT/$DIST/${WIN_DIR}.zip" "$WIN_DIR")

# ================================================================
# بستهٔ لینوکس VPS
# ================================================================
echo "== ساخت بستهٔ لینوکس VPS…"
LIN_DIR="DigiStore-Linux-VPS-${VERSION}"
mkdir -p "$STAGE/$LIN_DIR"
rsync -a --exclude='deployment' --exclude='dist' "$STAGE"/ "$STAGE/$LIN_DIR"/
# فایل‌های اختصاصی لینوکس
cp deployment/linux/docker-compose.prod.yml "$STAGE/$LIN_DIR/"
cp deployment/linux/install.sh             "$STAGE/$LIN_DIR/"
cp deployment/linux/upgrade.sh             "$STAGE/$LIN_DIR/"
cp deployment/linux/digistore.sh           "$STAGE/$LIN_DIR/"
cp deployment/linux/backup.sh               "$STAGE/$LIN_DIR/"
cp deployment/linux/restore.sh              "$STAGE/$LIN_DIR/"
cp deployment/linux/.env.prod.example       "$STAGE/$LIN_DIR/"
mkdir -p "$STAGE/$LIN_DIR/caddy"
cp deployment/linux/caddy/Caddyfile.example  "$STAGE/$LIN_DIR/caddy/"
cp deployment/linux/caddy/nginx.conf.example "$STAGE/$LIN_DIR/caddy/"
stage_docs "$STAGE/$LIN_DIR"
echo "$VERSION" > "$STAGE/$LIN_DIR/VERSION"
chmod +x "$STAGE/$LIN_DIR"/*.sh

# بررسی ساختار الزامی لینوکس
for f in install.sh upgrade.sh digistore.sh backup.sh restore.sh \
         docker-compose.prod.yml .env.prod.example caddy/Caddyfile.example \
         docker-compose.yml Dockerfile bun.lock package.json prisma/schema.prisma; do
  [ -e "$STAGE/$LIN_DIR/$f" ] || { echo "⛔ فایل الزامی بستهٔ لینوکس نبود: $f"; exit 1; }
done

(cd "$STAGE" && tar --owner=0 --group=0 -czf "$REPO_ROOT/$DIST/${LIN_DIR}.tar.gz" "$LIN_DIR")

# ================================================================
# Checksums و گزارش
# ================================================================
echo "== تولید SHA256SUMS…"
(cd "$DIST" && sha256sum "${WIN_DIR}.zip" "${LIN_DIR}.tar.gz" > SHA256SUMS.txt)

echo ""
echo "  ================== بسته‌ها ساخته شد =================="
ls -lh "$DIST" | awk 'NR>1 {printf "  %-46s %s\n", $NF, $5}'
echo ""
echo "  نسخه: ${VERSION}"
echo "  صحت: sha256sum -c dist/SHA256SUMS.txt"
