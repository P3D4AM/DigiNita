#!/usr/bin/env bash
# ================================================================
# فاز ۴ — Smoke Test واقعی ایمیج «Realtime»
# اجرا در CI بعد از: docker build --target realtime -t digistore-realtime-ci .
#
# بررسی‌ها:
#   ۱) سرویس با کاربر غیر root اجرا شود
#   ۲) Endpoint سلامت /health روی پورت 3004 پاسخ موفق بدهد
#   ۳) پورت 3003 (socket.io) فقط در محدوده loopback منتشر شود
#   ۴) احراز هویت: اتصال WebSocket بدون توکن رد شود؛
#      API داخلی /emit بدون Secret داخلی 401 بدهد
# ================================================================
set -euo pipefail

IMAGE="${1:-digistore-realtime-ci}"
CONTAINER="digistore-smoke-rt-$$"
PORT_WS="${2:-3303}"   # پورت public شده روی loopback هاست
PORT_API="${3:-3304}"

echo "── Smoke: Realtime — image: $IMAGE — ws:$PORT_WS api:$PORT_API"

cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
}
trap cleanup EXIT

docker run -d --name "$CONTAINER" \
  -p "127.0.0.1:$PORT_WS:3003" \
  -p "127.0.0.1:$PORT_API:3004" \
  -e JWT_SECRET="ci-smoke-jwt-secret-0123456789abcdef0123456789abcdef" \
  -e WS_INTERNAL_SECRET="ci-smoke-ws-secret-0123456789abcdef" \
  "$IMAGE" >/dev/null

# بالا آمدن سرویس
ok=1
for i in $(seq 1 45); do
  if curl -sf "http://127.0.0.1:$PORT_API/health" >/dev/null 2>&1; then ok=0; break; fi
  sleep 2
done
if [ "$ok" != "0" ]; then
  echo "⛔ سرویس Realtime در زمان مقرر بالا نیامد — لاگ:"
  docker logs --tail 40 "$CONTAINER" 2>&1 || true
  exit 1
fi
echo "✅ سرویس بالا آمد"

# ۲) /health پاسخ JSON سالم
HEALTH=$(curl -s "http://127.0.0.1:$PORT_API/health")
echo "$HEALTH" | grep -q '"ok":true' || { echo "⛔ /health پاسخ سالم نداشت: $HEALTH"; exit 1; }
echo "✅ /health (پورت 3004 داخلی) سالم است: $HEALTH"

# ۱) کاربر غیر root
UID_CHECK=$(docker exec "$CONTAINER" id -u 2>/dev/null || echo "x")
if [ "$UID_CHECK" = "0" ]; then
  echo "⛔ سرویس با root اجرا می‌شود (UID=0)"
  exit 1
fi
echo "✅ سرویس با کاربر غیر root اجرا می‌شود (UID=$UID_CHECK)"

# ۳) پورت 3003 فقط روی loopback هاست منتشر شده (نه روی همه Interfaceها)
#    bind باید 127.0.0.1 (یا [::1]) باشد — انتشار عمومی = شکست
LB_BINDS=$(ss -ltn 2>/dev/null | awk '{print $4}' | grep ":$PORT_WS$" || true)
if [ -z "$LB_BINDS" ]; then
  echo "⛔ پورت WS ($PORT_WS) روی هاست bind نشد"
  exit 1
fi
BAD_BIND=$(echo "$LB_BINDS" | grep -vE '^(127\.0\.0\.1|\[::1\])' || true)
if [ -n "$BAD_BIND" ]; then
  echo "⛔ پورت WS روی آدرس غیر loopback منتشر شده: $BAD_BIND"
  exit 1
fi
echo "✅ پورت WS فقط روی loopback منتشر شد: $(echo $LB_BINDS | tr '\n' ' ')"

# ۴а) API داخلی بدون Secret → 401 (کنترل دسترسی سرویس فروشگاه ↔ Realtime)
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "http://127.0.0.1:$PORT_API/emit" \
  -H "Content-Type: application/json" -d '{"room":"admins","event":"x"}')
if [ "$CODE" != "401" ]; then
  echo "⛔ /emit بدون Secret داخلی 401 نداد (کد: $CODE)"
  exit 1
fi
echo "✅ /emit بدون Secret داخلی رد شد (401)"

# ۴ب) با Secret معتبر → 200 (کانال داخلی فروشگاه↔Realtime سالم)
CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "http://127.0.0.1:$PORT_API/emit" \
  -H "Content-Type: application/json" -H "x-internal-secret: ci-smoke-ws-secret-0123456789abcdef" \
  -d '{"room":"admins","event":"queue:job"}')
if [ "$CODE" != "200" ]; then
  echo "⛔ /emit با Secret داخلی 200 نداد (کد: $CODE)"
  exit 1
fi
echo "✅ /emit با Secret داخلی پذیرفته شد (200)"

# ۴ج) اتصال WebSocket بدون توکن احراز هویت → رد/قطع توسط سرویس
# با «bun» اجرا می‌شود (WebSocket بومی دارد و setup-bun آن را در CI نصب
# کرده). مثل کلاینت واقعی رفتار می‌کند: پس از بازشدن engine.io (بسته «0»)
# بسته اتصال namespace («40») فرستاده می‌شود تا میدل‌ور احراز هویت
# socket.io واقعاً اجرا شود — بدون این مرحله سرور پاسخی نمی‌دهد و تست
# بی‌اثر می‌شود (خطای اجرای اول CI همین بود).
AUTH_RESULT=$(bun -e '
const ws = new WebSocket("ws://127.0.0.1:'"$PORT_WS"'/?EIO=4&transport=websocket");
let sawConnectAck = false;
const timer = setTimeout(() => { console.log(sawConnectAck ? "FAIL_AUTHED" : "FAIL_NO_RESPONSE"); process.exit(0); }, 6000);
ws.onmessage = (ev) => {
  const data = String(ev.data);
  if (data.startsWith("0")) { ws.send("40"); return; } /* open → connect namespace */
  if (data.startsWith("40")) { sawConnectAck = true; } /* اتصال namespace تأیید شد = بد */
  if (data.startsWith("44")) { clearTimeout(timer); console.log("OK_REJECTED"); process.exit(0); } /* connect_error */
};
ws.onclose = () => { clearTimeout(timer); console.log(sawConnectAck ? "FAIL_AUTHED" : "OK_REJECTED"); process.exit(0); };
ws.onerror = () => {};
' 2>/dev/null || echo "FAIL_NO_RESPONSE")
if [ "$AUTH_RESULT" != "OK_REJECTED" ]; then
  echo "⛔ تست احراز هویت WebSocket موفق نشد (نتیجه: $AUTH_RESULT)"
  exit 1
fi
echo "✅ اتصال WebSocket بدون توکن رد شد ($AUTH_RESULT)"

echo "✅ Smoke Test Realtime موفق بود"
