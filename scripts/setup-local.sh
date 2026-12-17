#!/usr/bin/env bash
# =============================================================
#  دیجی‌استور CMS — راه‌اندازی لوکال یک‌کلیکی (Linux / macOS)
#  استفاده:  bash scripts/setup-local.sh
#
#  این اسکریپت به‌صورت idempotent است — هر بار اجرایش بی‌خطر است:
#  ✓ Bun را در صورت نبود نصب می‌کند
#  ✓ وابستگی‌ها را نصب می‌کند
#  ✓ .env با کلیدهای امنیتی می‌سازد (اگر نباشد)
#  ✓ دیتابیس SQLite را می‌سازد + داده نمونه (فقط اگر خالی باشد)
#  ✓ مدیر توسعه را با ADMIN_PHONE/ADMIN_PASSWORD می‌سازد (بدون رمز پیش‌فرض)
#
#  فلگ‌ها:
#    --prod            بعد از آماده‌سازی، بیلد پروداکشن + اجرای start
#    --no-realtime     سرویس Realtime (چت/اعلان زنده) را اجرا نکند
#    --reset-db        ⚠ دیتابیس را از نو می‌سازد (داده‌ها پاک می‌شوند!)
# =============================================================
set -euo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; CYAN='\033[0;36m'; NC='\033[0m'
step() { echo -e "\n${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"; echo -e "${CYAN} ▶ $1${NC}"; echo -e "${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"; }
ok()   { echo -e "${GREEN}  ✔ $1${NC}"; }
warn() { echo -e "${YELLOW}  ⚠ $1${NC}"; }
fail() { echo -e "${RED}  ✘ $1${NC}"; exit 1; }

PROD=0; WITH_RT=1; RESET_DB=0
for arg in "$@"; do
  case "$arg" in
    --prod) PROD=1 ;;
    --no-realtime) WITH_RT=0 ;;
    --reset-db) RESET_DB=1 ;;
  esac
done

cd "$(dirname "$0")/.."

echo -e "${CYAN}"
echo "  ╔══════════════════════════════════════════╗"
echo "  ║   دیجی‌استور CMS — راه‌اندازی لوکال        ║"
echo "  ╚══════════════════════════════════════════╝"
echo -e "${NC}"

# =============================================================
step "۱/۶ — بررسی Bun"
# =============================================================
if ! command -v bun >/dev/null 2>&1; then
  warn "Bun نصب نیست — نصب می‌کنیم…"
  curl -fsSL https://bun.sh/install | bash
  export BUN_INSTALL="$HOME/.bun"
  export PATH="$BUN_INSTALL/bin:$PATH"
fi
ok "Bun $(bun --version)"

# =============================================================
step "۲/۶ — نصب وابستگی‌ها"
# =============================================================
bun install
ok "وابستگی‌ها آماده است"

# =============================================================
step "۳/۶ — فایل .env (کلیدهای امنیتی)"
# =============================================================
# ensure-deploy-env در صورت نبود، JWT_SECRET/WS_INTERNAL_SECRET تولید و درج می‌کند
bun run setup:env
if [ -f .env ] && grep -q "JWT_SECRET=." .env && grep -q "WS_INTERNAL_SECRET=." .env; then
  ok ".env سالم است (کلیدهای امنیتی حاضرند)"
else
  fail ".env ساخته نشد — دستی اجرا کنید: bun run setup:env"
fi
if ! grep -q "^DATABASE_URL=" .env 2>/dev/null; then
  echo 'DATABASE_URL="file:./db/custom.db"' >> .env
  ok "DATABASE_URL اضافه شد"
fi

# =============================================================
step "۴/۶ — دیتابیس + داده نمونه"
# =============================================================
if [ "$RESET_DB" = "1" ]; then
  warn "⚠ --reset-db: دیتابیس از نو ساخته می‌شود…"
  rm -f db/custom.db
fi

if [ ! -f db/custom.db ] || [ ! -s db/custom.db ]; then
  bun run db:migrate
  bun run scripts/seed.ts
  bun run scripts/seed-blog.ts
  ok "دیتابیس ساخته شد + داده نمونه (محصولات/بلاگ)"
else
  ok "دیتابیس موجود است — دست نمی‌زنیم (برای بازسازی: --reset-db)"
fi

# =============================================================
step "۵/۶ — مدیر توسعه (بدون رمز پیش‌فرض)"
# =============================================================
# مقادیر از Secret/محیط خوانده می‌شود؛ در تعامل با کاربر پرسیده می‌شود.
# هیچ شماره/رمز ثابتی در اسکریپت وجود ندارد.
if [ -z "${ADMIN_PHONE:-}" ] || [ -z "${ADMIN_PASSWORD:-}" ]; then
  echo -e "${YELLOW}  ساخت مدیر توسعه — رمز پیش‌فرض وجود ندارد${NC}"
  read -rp "  شماره موبایل مدیر (09xxxxxxxxx): " ADMIN_PHONE
  read -rsp "  رمز مدیر (حداقل ۱۰ کاراکتر، شامل حرف و رقم): " ADMIN_PASSWORD; echo
fi
export ADMIN_PHONE ADMIN_PASSWORD
bun run scripts/seed-admin.ts
ok "مدیر توسعه آماده شد — شماره: ${ADMIN_PHONE}"

# =============================================================
step "۶/۶ — اجرا"
# =============================================================
PIDS=()
cleanup() {
  for p in ${PIDS[@]:-}; do
    kill "$p" 2>/dev/null || true
  done
}
trap cleanup EXIT INT TERM

if [ "$WITH_RT" = "1" ]; then
  (cd mini-services/realtime && exec bun run dev) &
  PIDS+=($!)
  ok "سرویس Realtime (چت/اعلان زنده) روی ws://localhost:3003"
fi

if [ "$PROD" = "1" ]; then
  step "بیلد پروداکشن (تست واقعی دیپلوی لوکال)"
  bun run build
  ok "بیلد کامل شد — اجرای production روی پورت ۳۰۰۰"
  bun run start &
  PIDS+=($!)
else
  bun run dev &
  PIDS+=($!)
fi

sleep 5
echo ""
if curl -s -o /dev/null --max-time 8 http://localhost:3000/api/products?perPage=1; then
  ok "فروشگاه بالا آمد: http://localhost:3000"
else
  warn "سرور هنوز آماده نیست — چند لحظه صبر کنید و رفرش کنید"
  warn "لاگ: tail -f dev.log"
fi

echo -e "\n${GREEN}  ═════════════════════════════════════════"
echo "   دیجی‌استور لوکال آماده است! 🎉"
echo -e "  ═════════════════════════════════════════${NC}"
echo ""
echo "   فروشگاه:     http://localhost:3000"
echo "   پنل مدیریت:  http://localhost:3000/admin"
echo "   مدیر:        ${ADMIN_PHONE} (رمز در لاگ نمایش داده نمی‌شود)"
echo "   WebSocket:   ws://localhost:3003"
echo ""
echo "   توقف: Ctrl+C"
wait
