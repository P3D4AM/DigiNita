#!/usr/bin/env bash
# ================================================================
# فاز ۴ — Smoke Test واقعی ایمیج «فروشگاه» (runner)
# اجرا در CI بعد از: docker build --target runner -t digistore-app-ci .
#
# بررسی‌ها:
#   ۱) کانتینر واقعاً Boot شود (Migration + Seed + Server)
#   ۲) Migration روی دیتابیس آزمایشی اجرا شود (log entrypoint)
#   ۳) دیتابیس/Volume درست کار کند (فایل SQLite داخل volume)
#   ۴) صفحه اصلی HTTP 200 بدهد
#   ۵) سرویس با کاربر غیر root اجرا شود
#   ۶) خطای Startup در Log بررسی شود (خطای بحرانی = شکست)
# ================================================================
set -euo pipefail

IMAGE="${1:-digistore-app-ci}"
CONTAINER="digistore-smoke-app-$$"
PORT="${2:-3200}"

echo "── Smoke: فروشگاه (runner) — image: $IMAGE — port: $PORT"

cleanup() {
  echo "── لاگ نهایی کانتینر (60 خط آخر):"
  docker logs --tail 60 "$CONTAINER" 2>&1 || true
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run -d --name "$CONTAINER" -p "$PORT:3000" \
  -e JWT_SECRET="ci-smoke-jwt-secret-0123456789abcdef0123456789abcdef" \
  -e WS_INTERNAL_SECRET="ci-smoke-ws-secret-0123456789abcdef" \
  -e ENCRYPTION_KEY="ci-smoke-encryption-key-0123456789abcdef0123456789" \
  -e ADMIN_PHONE="09120000009" \
  -e ADMIN_PASSWORD="SmokeAdmin!1404" \
  "$IMAGE" >/dev/null

# ۱+۴) بالا آمدن و پاسخ HTTP 200 صفحه اصلی
code=000
for i in $(seq 1 90); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:$PORT/" || true)
  if [ "$code" = "200" ]; then break; fi
  sleep 2
done
if [ "$code" != "200" ]; then
  echo "⛔ فروشگاه در زمان مقرر بالا نیامد (آخرین کد: $code)"
  exit 1
fi
echo "✅ صفحه اصلی 200 برگرداند"

# ---- خواندن لاگ کانتینر (با تلاش مجدد) ----
# docker logs در لحظات نخست ممکن است خطای گذرا بدهد یا لاگ هنوز کامل flush نشده
# باشد؛ خروجی در فایل ذخیره می‌شود تا خطای احتمالی docker از دید پنهان نماند
# (پیش‌تر «2>&1 | grep» خطای docker را می‌بلعید و شکست کاذب می‌ساخت).
LOGS="$(mktemp /tmp/digistore-smoke-app.XXXX.log)"
fetch_logs() {
  local i
  for i in 1 2 3 4 5; do
    if docker logs "$CONTAINER" >"$LOGS" 2>&1 && [ -s "$LOGS" ]; then return 0; fi
    sleep 1
  done
  return 1
}
fetch_logs || { echo "⛔ خواندن لاگ کانتینر (docker logs) پس از ۵ تلاش ممکن نشد"; exit 1; }

# ۲) Migration روی دیتابیس آزمایشی اجرا شده باشد
# ۲الف) اثر اجرای موفق Migration در لاگ entrypoint
if ! grep -q "Migration کامل شد" "$LOGS"; then
  echo "⛔ اثری از اجرای موفق Migration در لاگ نیست"
  exit 1
fi
echo "✅ Migration اجرا و تأیید شد (اثر در لاگ)"

# ۲ب) ردگیری قطعی در خود دیتابیس: همه Migrationهای مخزن در جدول
#     _prisma_migrations ثبت و finish شده باشند (مستقل از لاگ)
EXPECTED_MIGS=$(find prisma/migrations -mindepth 1 -maxdepth 1 -type d -name '[0-9]*_*' | wc -l | tr -d ' ')
APPLIED_MIGS=$(docker exec "$CONTAINER" bun -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.$queryRawUnsafe("SELECT COUNT(*) AS c FROM _prisma_migrations WHERE finished_at IS NOT NULL").then(r=>{console.log(Number(r[0].c));return d.$disconnect()}).catch(()=>{console.log(0)})' 2>/dev/null || echo 0)
if [ -z "$EXPECTED_MIGS" ] || [ "$EXPECTED_MIGS" = "0" ] || [ "$APPLIED_MIGS" != "$EXPECTED_MIGS" ]; then
  echo "⛔ Migrationهای ثبت‌شده در دیتابیس ($APPLIED_MIGS) با Migrationهای مخزن ($EXPECTED_MIGS) نمی‌خواند"
  exit 1
fi
echo "✅ ردگیری Migration در دیتابیس: $APPLIED_MIGS از $EXPECTED_MIGS اعمال‌شده"

# ۳) دیتابیس واقعاً داخل volume ساخته شد (سازگار با persistence)
DB_CHECK=$(docker exec "$CONTAINER" bun -e 'const fs=require("fs");console.log(fs.existsSync("/app/db/custom.db")?"OK":"MISSING")' 2>/dev/null || echo "MISSING")
if [ "$DB_CHECK" != "OK" ]; then
  echo "⛔ فایل دیتابیس داخل volume پیدا نشد"
  exit 1
fi
echo "✅ دیتابیس SQLite در volume ساخته شد"

# ۵) کاربر غیر root
UID_CHECK=$(docker exec "$CONTAINER" id -u 2>/dev/null || echo "x")
if [ "$UID_CHECK" = "0" ]; then
  echo "⛔ سرویس با root اجرا می‌شود (UID=0)"
  exit 1
fi
echo "✅ سرویس با کاربر غیر root اجرا می‌شود (UID=$UID_CHECK)"

# ۶) خطای بحرانی Startup در لاگ — لاگ تازه‌تر خوانده و روی «فایل» بررسی می‌شود
fetch_logs || { echo "⛔ خواندن مجدد لاگ کانتینر ممکن نشد"; exit 1; }
if grep -qE "unhandledRejection|FATAL|EADDRINUSE|Cannot find module" "$LOGS"; then
  echo "⛔ الگوی خطای بحرانی در لاگ Startup"
  exit 1
fi
echo "✅ خطای بحرانی در لاگ Startup نیست"

echo "✅ Smoke Test فروشگاه موفق بود"
