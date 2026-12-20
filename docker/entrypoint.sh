#!/bin/sh
# =============================================================
#  entrypoint.sh — دیجی‌استور CMS (کانتینر runner) — فاز ۳
#
#  فرایند نصب/ارتقا ایمن (fail-closed):
#    ۱) Migration امن (scripts/db/migrate.ts):
#       • دیتابیس خالی            → نصب استاندارد از مسیر Migration
#       • دیتابیس موجود + تاریخچه  → ارتقای نسخه‌بندی‌شده + Backup قبل از ارتقا
#       • دیتابیس موجود بدون تاریخچه (LEGACY) → Baseline امن بدون دست‌زدن به داده
#       • شکست Migration           → توقف کامل Startup (سرور بالا نمی‌آید)
#       ⛔ هیچ db push / accept-data-loss وجود ندارد.
#    ۲) Seed داده نمونه — فقط در «نصب اولیه» (فایل دیتابیس از ابتدا وجود نداشت).
#       روی دیتابیس موجود هرگز Seed/عملیات تخریبی انجام نمی‌شود.
#    ۳) مدیر — فقط از Secret (بدون هیچ پیش‌فرض؛ فاز ۱).
#    ۴) سلامت‌سنجی دیتابیس بعد از Migration (اتصال Prisma + شمارش جدول‌ها).
#    ۵) اجرای سرور standalone.
# =============================================================
set -e

DB_FILE="/app/db/custom.db"

# آیا این «نصب اولیه» است؟ (فایل از ابتدا نبود/خالی بود)
if [ ! -s "$DB_FILE" ]; then
  echo "[entrypoint] نصب اولیه — ساخت دیتابیس از مسیر Migration استاندارد…"
  IS_FRESH=1
else
  echo "[entrypoint] دیتابیس موجود است — مسیر ارتقای امن (بدون Reset، بدون Seed)…"
  IS_FRESH=0
fi

# ---------- ۱) Migration ایمن (شکست = توقف) ----------
bun scripts/db/migrate.ts

# ---------- ۱.۵) بازیابی درخواست‌های معلق بازپرداخت (Outbox/Recovery) ----------
# پس از Crash/Restart، درخواست‌هایی که نتیجه درگاهشان ثبت شده بود
# بدون تماس مجدد با بانک تعیین تکلیف می‌شوند (idempotent).
# خطای این گام Startup را متوقف نمی‌کند (تعمیر پس‌زمینه است) اما لاگ می‌شود.
bun scripts/db/recover-refunds.ts \
  && echo "[entrypoint] ✔ بازیابی درخواست‌های معلق بازپرداخت انجام شد" \
  || echo "[entrypoint] ⚠ بازیابی بازپرداخت‌های معلق ناموفق بود — جزئیات بالا (غیر بحرانی)"

# ---------- ۲) Seed — فقط نصب اولیه ----------
if [ "$IS_FRESH" = "1" ]; then
  echo "[entrypoint] درج داده نمونه (محصولات، دسته‌ها، بلاگ) — فقط نصب اولیه…"
  bun scripts/seed.ts \
    && echo "[entrypoint] ✔ داده نمونه درج شد" \
    || echo "[entrypoint] ⚠ seed اختیاری رد شد (فروشگاه با دیتابیس خالی بالا می‌آید)"
  bun scripts/seed-blog.ts || true
else
  echo "[entrypoint] ✔ دیتابیس موجود — هیچ Seed یا عملیات تخریبی اجرا نشد"
fi

# ---------- ۳) مدیر فروشگاه (فقط از Secret — فاز ۱) ----------
if [ -n "$ADMIN_PHONE" ] || [ -n "$ADMIN_PASSWORD" ] || [ -n "$ADMIN_PHONE_FILE" ] || [ -n "$ADMIN_PASSWORD_FILE" ]; then
  bun scripts/seed-admin.ts \
    && echo "[entrypoint] ✔ مدیر فروشگاه از Secret ساخته/بررسی شد" \
    || echo "[entrypoint] ⚠ ساخت مدیر ناموفق بود — جزئیات در لاگ بالا (رمز لاگ نمی‌شود)"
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

# ---------- ۴) سلامت‌سنجی دیتابیس پس از نصب/ارتقا ----------
bun -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();
(async()=>{
  try {
    const [u,p,o] = await Promise.all([d.user.count(), d.product.count(), d.order.count()]);
    console.log(`[entrypoint] ✔ سلامت دیتابیس: کاربران=${u}، محصولات=${p}، سفارش‌ها=${o}`);
  } finally { await d.$disconnect(); }
})().catch(e => { console.error("[entrypoint] ⛔ سلامت‌سنجی دیتابیس ناموفق:", e.message); process.exit(1); })'

# ---------- ۵) اجرای سرور ----------
echo "[entrypoint] اجرای فروشگاه روی پورت ${PORT:-3000}…"
exec bun server.js
