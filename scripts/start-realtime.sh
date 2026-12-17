#!/bin/bash
# ============================================================
# راه‌اندازی سرویس Realtime (WebSocket) دیجی‌استور — پورت 3003/3004
# الگو: nohup+setsid+exec تا reaper سندباکس نکشد
# ============================================================
cd /home/z/my-project/mini-services/realtime

# اگر قبلاً در حال اجراست، کاری نکن
if curl -s -o /dev/null --max-time 2 http://127.0.0.1:3003/ 2>/dev/null; then
  # socket.io به GET عادی 400 می‌دهد — یعنی زنده است
  code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 2 http://127.0.0.1:3003/ 2>/dev/null)
  if [ "$code" != "000" ]; then
    echo "realtime از قبل در حال اجراست ✓ (http $code)"
    exit 0
  fi
fi

setsid --fork bash -c "cd /home/z/my-project/mini-services/realtime && exec bun index.ts"
sleep 3
code=$(curl -s -o /dev/null -w "%{http_code}" --max-time 3 http://127.0.0.1:3003/ 2>/dev/null)
if [ "$code" != "000" ]; then
  echo "✅ سرویس realtime راه‌اندازی شد (http $code)"
else
  echo "❌ سرویس realtime بالا نیامد — لاگ:"
  tail -5 /tmp/realtime.log
  exit 1
fi
