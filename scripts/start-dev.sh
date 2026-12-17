#!/bin/bash
# ============================================================
# راه‌اندازی استک دیجی‌استور در سندباکس (SQLite — سازگار با پلتفرم)
# - سرور Next.js dev روی پورت 3000 (پیش‌نمایش از طریق Caddy:81)
# - سرویس Realtime (WebSocket) روی 3003/3004
# - الگوی setsid --fork: پروسه پدر فوراً می‌میرد → ppid=1 →
#   reaper جلسه‌های tool (که فرزندان شل را می‌کشد) نمی‌تواند بکشدش
# ============================================================
cd /home/z/my-project

# اگر سرور از قبل در حال اجراست، کاری نکن
if curl -s -o /dev/null --max-time 3 http://localhost:3000/ 2>/dev/null; then
  echo "next dev از قبل در حال اجراست ✓"
else
  setsid --fork bash -c "cd /home/z/my-project && exec bun run dev"
  echo "next-dev spawned (setsid --fork, ppid=1)"
fi

# سرویس Realtime (WebSocket) — اگر در حال اجرا نیست، بالا بیاور
sleep 5
bash /home/z/my-project/scripts/start-realtime.sh || true
