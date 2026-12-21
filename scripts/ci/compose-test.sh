#!/usr/bin/env bash
# ================================================================
# فاز ۴ — تست یکپارچه Docker Compose (هر دو سرویس هم‌زمان)
# اجرا در CI بعد از Buildهای صریح (layers از cache می‌آیند).
#
# بررسی‌ها:
#   ۱) compose up -d --build → هر دو سرویس بالا بیایند
#   ۲) healthcheck اپ (سلامت HTTP از داخل کانتینر) سبز شود
#   ۳) فروشگاه از بیرون پاسخ 200 بدهد
#   ۴) Realtime سالم باشد (/health از داخل شبکه compose)
#   ۵) شبکه داخلی: اپ بتواند به Realtime وصل شود (WS_INTERNAL_URL)
# ================================================================
set -euo pipefail

COMPOSE_PROJECT="digistore-compose-ci"
export COMPOSE_PROJECT_NAME="$COMPOSE_PROJECT"

ENVFILE="$(mktemp /tmp/digistore-compose-env.XXXX.env)"
cat > "$ENVFILE" <<ENV
JWT_SECRET=compose-ci-jwt-secret-0123456789abcdef0123456789abcdef
WS_INTERNAL_SECRET=compose-ci-ws-secret-0123456789abcdef
ENCRYPTION_KEY=compose-ci-encryption-key-0123456789abcdef01234567
TRUSTED_PROXIES=127.0.0.1/32
ADMIN_PHONE=09120000008
ADMIN_PASSWORD=ComposeAdmin!1404
ENV

# docker-compose.yml نام کانتینرها را با container_name ثابت تعیین کرده
# (digistore-app / digistore-realtime) — پس از پیشوند پروژه نامِ «digistore-compose-ci-app»
# وجود ندارد. برای استقلال از نام‌گذاری، شناسه کانتینر را از خود compose
# می‌پرسیم (ps -q app) و بقیه عملیات را با سرویس‌نیم انجام می‌دهیم.
compose() { docker compose -f docker-compose.yml --env-file "$ENVFILE" "$@"; }

cleanup() {
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$ENVFILE"
}
trap cleanup EXIT

echo "── Compose Integration: بالا آوردن هر دو سرویس…"
compose up -d --build >/dev/null
APP_CID="$(compose ps -q app)"
if [ -z "$APP_CID" ]; then
  echo "⛔ سرویس app در compose بالا نیامد — لاگ:"
  compose logs --tail 50 app 2>&1 || true
  exit 1
fi

# ۲) انتظار برای health سبز اپ (healthcheck compose با bun از داخل کانتینر)
ok=1
status="starting"
for i in $(seq 1 90); do
  status=$(docker inspect --format '{{.State.Health.Status}}' "$APP_CID" 2>/dev/null || echo "starting")
  if [ "$status" = "healthy" ]; then ok=0; break; fi
  if [ "$status" = "unhealthy" ]; then break; fi
  sleep 3
done
if [ "$ok" != "0" ]; then
  echo "⛔ کانتینر اپ healthy نشد (آخرین وضعیت: $status) — لاگ:"
  docker logs --tail 50 "$APP_CID" 2>&1 || true
  exit 1
fi
echo "✅ healthcheck اپ (داخل کانتینر) سبز شد"

# ۳) فروشگاه از بیرون: 200
code=000
for i in $(seq 1 30); do
  code=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:3000/" || true)
  [ "$code" = "200" ] && break
  sleep 2
done
[ "$code" = "200" ] || { echo "⛔ صفحه اصلی compose پاسخ 200 نداد ($code)"; exit 1; }
echo "✅ فروشگاه از بیرون 200 برگرداند"

# ۴) Realtime سالم (از داخل شبکه compose)
RT_HEALTH=$(compose exec -T app bun -e \
  "fetch(process.env.WS_INTERNAL_URL + '/health').then(r=>r.text()).then(t=>{console.log(t);process.exit(0)}).catch(()=>process.exit(1))" 2>/dev/null || echo "FAIL")
echo "$RT_HEALTH" | grep -q '"ok":true' || { echo "⛔ /health سرویس Realtime از داخل شبکه compose در دسترس نیست: $RT_HEALTH"; exit 1; }
echo "✅ Realtime از شبکه داخلی compose سالم است"

# ۵) کانال اپ → Realtime: emit با Secret داخلی از داخل اپ
EMIT=$(compose exec -T app bun -e \
  "fetch(process.env.WS_INTERNAL_URL + '/emit', {method:'POST', headers:{'Content-Type':'application/json','x-internal-secret':process.env.WS_INTERNAL_SECRET}, body: JSON.stringify({room:'admins', event:'queue:job'})}).then(r=>r.status).then(s=>{console.log(s);process.exit(0)}).catch(e=>{console.log('ERR');process.exit(0)})" 2>/dev/null || echo "ERR")
[ "$EMIT" = "200" ] || { echo "⛔ کانال داخلی اپ→Realtime کار نمی‌کند (کد: $EMIT)"; exit 1; }
echo "✅ کانال داخلی اپ → Realtime (WS_INTERNAL_URL + Secret) سالم است"

echo "✅ Docker Compose Integration Test موفق بود"
