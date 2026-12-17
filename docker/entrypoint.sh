#!/bin/sh
# =============================================================
#  entrypoint.sh — دیجی‌استور CMS (کانتینر runner)
#  • اگر دیتابیس خالی بود: ساخت schema + داده نمونه
#  • اگر موجود بود: فقط همگام‌سازی schema (دست نمی‌زند به داده‌ها)
#  • در پایان: اجرای سرور standalone
#
#  ⚠️ هیچ مدیر پیش‌فرضی ساخته نمی‌شود. ساخت مدیر فقط از مسیر
#     کنترل‌شده با Secret انجام می‌شود:
#       ADMIN_PHONE=... ADMIN_PASSWORD=... bun scripts/seed-admin.ts
#       یا ADMIN_PHONE_FILE / ADMIN_PASSWORD_FILE (Docker Secret)
# =============================================================
set -e

DB_FILE="/app/db/custom.db"

if [ ! -s "$DB_FILE" ]; then
  echo "[entrypoint] دیتابیس خالی است — ساخت schema + داده نمونه…"
  bunx prisma db push --skip-generate --accept-data-loss
  echo "[entrypoint] درج داده نمونه (محصولات، دسته‌ها، بلاگ)…"
  bun scripts/seed.ts || echo "[entrypoint] ⚠ seed اختیاری رد شد"
  bun scripts/seed-blog.ts || true
else
  echo "[entrypoint] دیتابیس موجود است — فقط همگام‌سازی schema"
  bunx prisma db push --skip-generate --accept-data-loss || true
fi

# ---------- مدیر فروشگاه ----------
# اگر مقادیر Secret تزریق شده باشند، مدیر به‌صورت امن ساخته می‌شود.
# بدون Secret هیچ حساب مدیریتی ساخته نمی‌شود (نه قابل پیش‌بینی، نه ثابت).
if [ -n "$ADMIN_PHONE" ] || [ -n "$ADMIN_PASSWORD" ] || [ -n "$ADMIN_PHONE_FILE" ] || [ -n "$ADMIN_PASSWORD_FILE" ]; then
  bun scripts/seed-admin.ts \
    && echo "[entrypoint] ✔ مدیر فروشگاه از Secret ساخته/بررسی شد" \
    || echo "[entrypoint] ⚠ ساخت مدیر ناموفق بود — جزئیات را در لاگ بالا ببینید (رمز لاگ نمی‌شود)"
else
  ADMIN_COUNT=$(bun -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.user.count({where:{role:"admin"}}).then(n=>{console.log(n);return d.$disconnect()}).catch(()=>{console.log(0)})' 2>/dev/null || echo 0)
  if [ "$ADMIN_COUNT" = "0" ]; then
    echo "[entrypoint] ⚠ هیچ مدیری وجود ندارد و Secret مدیر تزریق نشده است."
    echo "[entrypoint]   برای ساخت مدیر: ADMIN_PHONE=... ADMIN_PASSWORD=... bun scripts/seed-admin.ts"
    echo "[entrypoint]   (یا ADMIN_PHONE_FILE / ADMIN_PASSWORD_FILE با Docker Secret)"
  else
    echo "[entrypoint] ✔ $ADMIN_COUNT حساب مدیر موجود است — دست نزدیم"
  fi
fi

echo "[entrypoint] اجرای فروشگاه روی پورت ${PORT:-3000}…"
exec bun server.js
