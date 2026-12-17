#!/bin/sh
# =============================================================
#  entrypoint.sh — دیجی‌استور CMS (کانتینر runner)
#  • اگر دیتابیس خالی بود: ساخت schema + داده نمونه + مدیر توسعه
#  • اگر موجود بود: فقط همگام‌سازی schema (دست نمی‌زند به داده‌ها)
#  • در پایان: اجرای سرور standalone
# =============================================================
set -e

DB_FILE="/app/db/custom.db"

if [ ! -s "$DB_FILE" ]; then
  echo "[entrypoint] دیتابیس خالی است — ساخت schema + داده نمونه…"
  bunx prisma db push --skip-generate --accept-data-loss
  echo "[entrypoint] درج داده نمونه (محصولات، دسته‌ها، بلاگ)…"
  bun scripts/seed.ts || echo "[entrypoint] ⚠ seed اختیاری رد شد"
  bun scripts/seed-blog.ts || true
  bun scripts/seed-admin.ts || true
  echo "[entrypoint] ✔ مدیر توسعه: 09129999999 / admin1234"
else
  echo "[entrypoint] دیتابیس موجود است — فقط همگام‌سازی schema"
  bunx prisma db push --skip-generate --accept-data-loss || true
fi

echo "[entrypoint] اجرای فروشگاه روی پورت ${PORT:-3000}…"
exec bun server.js
