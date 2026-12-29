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
#    tests/   — فقط برای CI مخزن؛ در استقرار نقشی ندارند
#    .github/ — workflowهای مخزن؛ در بسته استقراری معنا ندارد
#
#  ⛔ db/sqlite-client حذف نمی‌شود — هرچند runtime از @prisma/client
#  تولیدشده استفاده می‌کند، اسکریپت scripts/migrate-to-pg.ts آن را
#  import می‌کند و `next build` (تایپ‌چک کل پروژه داخل Docker) بدون آن
#  با TS2307 شکست می‌خورد؛ یعنی حذفش = شکست نصب تمیز. (درس E2E CI)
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

# ---------- Export تمیز سورس (کامیت‌شده) ----------
WORK="$(mktemp -d /tmp/digistore-pkg-XXXXXX)"
trap 'rm -rf "$WORK"' EXIT
EXPORT="$WORK/export"
mkdir -p "$EXPORT"
git archive HEAD | tar -x -C "$EXPORT"
# حذفیات (توجیه در سرآیند) — db/sqlite-client باید بماند (تایپ‌چک build)
rm -rf "$EXPORT/tests" "$EXPORT/.github"
# defense-in-depth: خروجی بسته‌بندی هرگز نباید داخل بسته باشد
rm -rf "$EXPORT/dist"
# deployment/ — محتوایش (اسکریپت‌ها/مستندات) به «ریشهٔ هر بسته» flatten می‌شود؛
# خودِ پوشه در بستهٔ استقراری تکراری/بی‌استفاده است.
rm -rf "$EXPORT/deployment"

# ---------- فایل‌های مشترک ----------
DOCS_SRC="deployment/docs"
REQUIRED_DOCS=(README-FA.md INSTALL-WINDOWS-FA.md INSTALL-LINUX-FA.md UPGRADE-FA.md BACKUP-RESTORE-FA.md TROUBLESHOOTING-FA.md)

stage_docs() {  # $1 = ریشهٔ بسته
  mkdir -p "$1/docs-fa"
  for d in "${REQUIRED_DOCS[@]}"; do
    cp "${DOCS_SRC}/${d}" "$1/docs-fa/" \
      || { echo "⛔ مستند لازم نبود: ${DOCS_SRC}/${d}"; exit 1; }
  done
}

DIST="dist"
rm -rf "$DIST"; mkdir -p "$DIST"

# ================================================================
# بستهٔ ویندوز — روش اصلی Native (Bun + SQLite بدون Docker)
# + روش جایگزین Docker در docker-mode/
# ================================================================
echo "== ساخت بستهٔ ویندوز…"
WIN_DIR="DigiStore-Windows-${VERSION}"
WIN_ROOT="$WORK/$WIN_DIR"
mkdir -p "$WIN_ROOT"
rsync -a "$EXPORT"/ "$WIN_ROOT"/
# کل پوشهٔ deployment/windows: اسکریپت‌های Native در ریشهٔ بسته +
# زیرپوشهٔ docker-mode/ (روش جایگزین Docker Desktop).
# ⛔ فایل‌های env محلیِ توسعه هرگز وارد بسته نشوند
rsync -a --exclude='.env*' deployment/windows/ "$WIN_ROOT/"
# .env.example بسته = همان مرجع جامع ریشهٔ مخزن (در export موجود است)
stage_docs "$WIN_ROOT"
echo "$VERSION" > "$WIN_ROOT/VERSION"

# بررسی ساختار الزامی ویندوز — Native (روش اصلی، بدون Docker)
for f in Install.bat Install.ps1 DigiStore.Common.ps1 \
         DigiStore.AppService.ps1 DigiStore.RealtimeService.ps1 \
         Start-DigiStore.ps1 Stop-DigiStore.ps1 Restart-DigiStore.ps1 \
         Status-DigiStore.ps1 Logs-DigiStore.ps1 \
         Backup-DigiStore.ps1 Restore-DigiStore.ps1 \
         docker-mode/Start-DigiStore.ps1 docker-mode/DigiStore.Common.ps1 \
         docker-mode/Install.bat docker-compose.yml Dockerfile .env.example \
         bun.lock package.json prisma/schema.prisma mini-services/realtime/index.ts \
         docker/entrypoint.sh scripts/db/migrate.ts scripts/backup/backup.ts; do
  [ -e "$WIN_ROOT/$f" ] || { echo "⛔ فایل الزامی بستهٔ ویندوز نبود: $f"; exit 1; }
done

(cd "$WORK" && zip -r -X -q "$REPO_ROOT/$DIST/${WIN_DIR}.zip" "$WIN_DIR")

# ================================================================
# بستهٔ لینوکس VPS (از همان export — مستقل از بستهٔ ویندوز)
# ================================================================
echo "== ساخت بستهٔ لینوکس VPS…"
LIN_DIR="DigiStore-Linux-VPS-${VERSION}"
LIN_ROOT="$WORK/$LIN_DIR"
mkdir -p "$LIN_ROOT"
rsync -a "$EXPORT"/ "$LIN_ROOT"/
cp deployment/linux/docker-compose.prod.yml "$LIN_ROOT/"
cp deployment/linux/install.sh              "$LIN_ROOT/"
cp deployment/linux/upgrade.sh              "$LIN_ROOT/"
cp deployment/linux/digistore.sh            "$LIN_ROOT/"
cp deployment/linux/backup.sh               "$LIN_ROOT/"
cp deployment/linux/restore.sh              "$LIN_ROOT/"
cp deployment/linux/.env.prod.example        "$LIN_ROOT/"
mkdir -p "$LIN_ROOT/caddy"
cp deployment/linux/caddy/Caddyfile.example  "$LIN_ROOT/caddy/"
cp deployment/linux/caddy/nginx.conf.example "$LIN_ROOT/caddy/"
stage_docs "$LIN_ROOT"
echo "$VERSION" > "$LIN_ROOT/VERSION"
chmod +x "$LIN_ROOT"/*.sh

# بررسی ساختار الزامی لینوکس
for f in install.sh upgrade.sh digistore.sh backup.sh restore.sh \
         docker-compose.prod.yml .env.prod.example caddy/Caddyfile.example \
         docker-compose.yml Dockerfile bun.lock package.json prisma/schema.prisma \
         docker/entrypoint.sh scripts/db/migrate.ts; do
  [ -e "$LIN_ROOT/$f" ] || { echo "⛔ فایل الزامی بستهٔ لینوکس نبود: $f"; exit 1; }
done

(cd "$WORK" && tar --owner=0 --group=0 -czf "$REPO_ROOT/$DIST/${LIN_DIR}.tar.gz" "$LIN_DIR")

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
