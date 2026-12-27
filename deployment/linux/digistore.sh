#!/usr/bin/env bash
# ================================================================
#  دیجی‌استور — مدیر سرویس روی Linux VPS
#  استفاده:
#    ./digistore.sh start      شروع (بدون ساخت مجدد)
#    ./digistore.sh stop       توقف (داده‌ها حفظ می‌شوند)
#    ./digistore.sh restart    شروع مجدد (با اعمال تغییرات .env)
#    ./digistore.sh status     وضعیت کانتینرها
#    ./digistore.sh health     سلامت HTTP هر دو سرویس
#    ./digistore.sh logs [app|realtime] [N]   لاگ‌ها (پیش‌فرض ۱۰۰ خط)
#    ./digistore.sh rebuild    ساخت مجدد ایمیج‌ها از صفر (no-cache)
# ================================================================
set -euo pipefail
cd "$(dirname "$0")"

CMD="${1:-help}"
COMPOSE_FILE="docker-compose.prod.yml"
compose() { docker compose -f "$COMPOSE_FILE" --env-file .env "$@"; }

need_env() {
  [ -f .env ] || { echo "⛔ .env پیدا نشد — ابتدا ./install.sh"; exit 1; }
}
running() {
  [ -n "$(compose ps -q app 2>/dev/null)" ] && \
    [ "$(docker inspect -f '{{.State.Running}}' "$(compose ps -q app)" 2>/dev/null)" = "true" ]
}

wait_healthy() {
  local host_port; host_port=$(grep -E '^APP_PUBLISH=' .env | cut -d= -f2- | tail -1)
  local port; port=$(echo "${host_port:-127.0.0.1:3000:3000}" | sed -E 's/.*:([0-9]+)$/\1/')
  echo "  ... انتظار برای پاسخ فروشگاه روی 127.0.0.1:${port}"
  for _ in $(seq 1 60); do
    if curl -fsS --max-time 5 "http://127.0.0.1:${port}/api/products?perPage=1" >/dev/null 2>&1; then
      return 0
    fi
    sleep 5
  done
  return 1
}

case "$CMD" in
  start)
    need_env
    compose up -d
    wait_healthy && echo "  [OK] فروشگاه سالم است" || { echo "  [!] فروشگاه هنوز پاسخ کامل نداد"; exit 1; }
    ;;
  stop)
    need_env
    compose stop
    echo "  [OK] متوقف شد — داده‌ها در Volumeهای مانا محفوظ‌اند"
    ;;
  restart)
    need_env
    compose up -d
    wait_healthy && echo "  [OK] راه‌اندازی مجدد کامل و سالم" || { echo "  [!] پاسخ کامل نداد"; exit 1; }
    ;;
  rebuild)
    need_env
    compose up -d --build --no-cache
    wait_healthy && echo "  [OK] ساخت مجدد و راه‌اندازی کامل" || { echo "  [!] پاسخ کامل نداد"; exit 1; }
    ;;
  status)
    need_env
    compose ps
    if running; then
      if curl -fsS --max-time 5 http://127.0.0.1:3000/api/products?perPage=1 >/dev/null 2>&1; then
        echo "  [OK] فروشگاه در حال اجراست و پاسخ 200 می‌دهد"
      else
        echo "  [!] کانتینر اجراست ولی HTTP هنوز پاسخ نمی‌دهد (بوت/Migration؟)"
      fi
    else
      echo "  [i] سرویس‌ها اجرا نمی‌شوند — شروع: ./digistore.sh start"
    fi
    ;;
  health)
    need_env
    FAIL=0
    if curl -fsS --max-time 5 http://127.0.0.1:3000/api/products?perPage=1 >/dev/null 2>&1; then
      echo "  [OK] app: HTTP 200"
    else echo "  [X] app: پاسخ نداد"; FAIL=1; fi
    if compose exec -T realtime bun -e "fetch('http://127.0.0.1:3004/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null; then
      echo "  [OK] realtime: /health سبز"
    else echo "  [X] realtime: پاسخ نداد"; FAIL=1; fi
    exit $FAIL
    ;;
  logs)
    need_env
    SVC="${2:-}" ; TAIL="${3:-100}"
    ARGS=(logs --tail "$TAIL")
    case "$SVC" in
      app|realtime) ARGS+=("$SVC") ;;
      "") : ;;
      *) echo "سرویس نامعتبر: $SVC (app | realtime)"; exit 1 ;;
    esac
    compose "${ARGS[@]}"
    ;;
  *)
    sed -n '2,12p' "$0"
    ;;
esac
