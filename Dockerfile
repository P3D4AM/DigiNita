# =============================================================
#  دیجی‌استور CMS — Dockerfile (multi-stage)
#  مراحل: deps → build → runner (فروشگاه) + realtime (چت/اعلان)
#
#  ایمیج پایه: oven/bun:1 — Debian «trixie» مینیمال.
#  ⚠ این ایمیج ابزارهای addgroup/adduser (پکیج adduser) ندارد
#    (خطای CI قبلی: /bin/sh: addgroup: not found)؛ ابزار
#    groupadd/useradd از پکیج passwd هم لازم نیست — ایمیج پایه
#    از پیش کاربر غیرریشه «bun» با UID/GID = 1000 دارد که
#    مستند رسمی Oven است. هیچ apt/apk اجرا نمی‌شود.
#
#  ساخت صریح هر سرویس (Stage آخر «realtime» است؛ build ساده
#  الزاماً ایمیج فروشگاه نمی‌سازد):
#    فروشگاه:  docker build --target runner -t digistore-app .
#    Realtime: docker build --target realtime -t digistore-realtime .
#  compose:  docker compose up -d --build   (فروشگاه + Realtime + دیتابیس volume)
# =============================================================

# ---------- مرحله ۱: نصب وابستگی‌ها ----------
FROM oven/bun:1 AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# ---------- مرحله ۲: بیلد پروداکشن ----------
FROM oven/bun:1 AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
# بیلد نیازمند کلیدهاست (fail-fast) — مقادیر موقت؛ در زمان اجرا از env واقعی جایگزین می‌شوند
# ⚠ این ENVها فقط در «مرحله build» هستند و به ایمیج نهایی runner/realtime
#   منتقل نمی‌شوند — سرور واقعی بدون Secretهای واقعی بالا نمی‌آید (fail-fast).
#   ENCRYPTION_KEY از فاز ۷ در production اجباری است؛ اگر صفحه‌ای در زمان
#   prerender به مسیر اعتبارسنجی کلید برسد، بدون این placeholder بیلد می‌شکند.
ENV JWT_SECRET=build-time-placeholder-secret-0123456789abcdef
ENV WS_INTERNAL_SECRET=build-time-placeholder-0123456789abcdef
ENV ENCRYPTION_KEY=build-time-placeholder-0123456789abcdef0123456789
RUN bunx prisma generate
RUN bun run build

# ---------- مرحله ۳: اجرای فروشگاه (runner) ----------
FROM oven/bun:1 AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV DATABASE_URL=file:/app/db/custom.db

# کاربر غیر root: «bun» آمادهٔ ایمیج پایه (UID/GID 1000) — بدون
# ساخت کاربر و بدون نصب بسته (سازگار با Debian trixie مینیمال)

# خروجی standalone (server.js + node_modules هریده‌شده + static + public)
COPY --from=build --chown=1000:1000 /app/.next/standalone ./
COPY --from=build --chown=1000:1000 /app/.next/static ./.next/static
COPY --from=build --chown=1000:1000 /app/public ./public
# ابزار دیتابیس برای init اولیه (prisma CLI + اسکیمای هر دو Provider + migrationها)
COPY --from=build --chown=1000:1000 /app/node_modules ./node_modules
COPY --from=build --chown=1000:1000 /app/prisma ./prisma
COPY --from=build --chown=1000:1000 /app/prisma-pg ./prisma-pg
COPY --from=build --chown=1000:1000 /app/scripts ./scripts
COPY --from=build --chown=1000:1000 /app/src/lib ./src/lib
COPY --from=build --chown=1000:1000 /app/package.json ./package.json
COPY --from=build --chown=1000:1000 /app/bun.lock ./bun.lock
# tsconfig برای path-alias های runtime (@/…) در اسکریپت‌های entrypoint (Bun آن را می‌خواند)
COPY --from=build --chown=1000:1000 /app/tsconfig.json ./tsconfig.json

# پوشه دیتابیس/Backup (volume) + مجوزها — هنوز root هستیم (RUN قبل از USER)
RUN mkdir -p /app/db /app/backups \
 && chown -R 1000:1000 /app/db /app/backups /app/public /app/prisma /app/prisma-pg /app/scripts
VOLUME ["/app/db"]

USER 1000:1000
EXPOSE 3000

# init اولیه idempotent: اگر دیتابیس خالی بود → schema + داده نمونه + مدیر
# سپس اجرای سرور standalone
COPY --chown=1000:1000 docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

# ---------- مرحله ۴: سرویس Realtime (چت/اعلان زنده) ----------
FROM oven/bun:1 AS realtime
WORKDIR /app/realtime
COPY --chown=1000:1000 mini-services/realtime/package.json mini-services/realtime/bun.lock ./
RUN bun install --frozen-lockfile
COPY --chown=1000:1000 mini-services/realtime/index.ts ./
# کاربر غیر root — مانند سرویس فروشگاه: کاربر آماده «bun» (1000:1000)
RUN chown -R 1000:1000 /app/realtime
USER 1000:1000
EXPOSE 3003 3004
CMD ["bun", "index.ts"]
