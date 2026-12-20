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

# ۲) Migration روی دیتابیس آزمایشی اجرا شد (log entrypoint)
if ! docker logs "$CONTAINER" 2>&1 | grep -q "Migration کامل شد"; then
  echo "⛔ اثری از اجرای موفق Migration در لاگ نیست"
  exit 1
fi
echo "✅ Migration اجرا و تأیید شد"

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

# ۶) خطای بحرانی Startup در لاگ
if docker logs "$CONTAINER" 2>&1 | grep -qE "unhandledRejection|FATAL|EADDRINUSE|Cannot find module"; then
  echo "⛔ الگوی خطای بحرانی در لاگ Startup"
  exit 1
fi
echo "✅ خطای بحرانی در لاگ Startup نیست"

echo "✅ Smoke Test فروشگاه موفق بود"
