# =============================================================
#  دیجی‌استور CMS — Dockerfile (multi-stage)
#  مراحل: deps → build → runner (فروشگاه) + realtime (چت/اعلان)
#
#  build:    docker build -t digistore .
#  compose:  docker compose up -d --build   (فروشگاه + Realtime + دیتابیس volume)
#  تنها:     docker run -p 3000:3000 -v digistore-data:/app/db digistore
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
ENV JWT_SECRET=build-time-placeholder-secret-0123456789abcdef
ENV WS_INTERNAL_SECRET=build-time-placeholder-0123456789abcdef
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

# کاربر غیر root برای امنیت
RUN addgroup --system --gid 1001 digistore \
 && adduser --system --uid 1001 digistore

# خروجی standalone (server.js + node_modules هریده‌شده + static + public)
COPY --from=build --chown=digistore:digistore /app/.next/standalone ./
COPY --from=build --chown=digistore:digistore /app/.next/static ./.next/static
COPY --from=build --chown=digistore:digistore /app/public ./public
# ابزار دیتابیس برای init اولیه (prisma CLI + اسکیمای هر دو Provider + migrationها)
COPY --from=build --chown=digistore:digistore /app/node_modules ./node_modules
COPY --from=build --chown=digistore:digistore /app/prisma ./prisma
COPY --from=build --chown=digistore:digistore /app/prisma-pg ./prisma-pg
COPY --from=build --chown=digistore:digistore /app/scripts ./scripts
COPY --from=build --chown=digistore:digistore /app/src/lib ./src/lib
COPY --from=build --chown=digistore:digistore /app/package.json ./package.json
COPY --from=build --chown=digistore:digistore /app/bun.lock ./bun.lock

# پوشه دیتابیس (volume) + دسترسی
RUN mkdir -p /app/db /app/backups \
 && chown -R digistore:digistore /app/db /app/backups \
 && chown -R digistore:digistore /app/public
VOLUME ["/app/db"]

USER digistore
EXPOSE 3000

# init اولیه idempotent: اگر دیتابیس خالی بود → schema + داده نمونه + مدیر
# سپس اجرای سرور standalone
COPY --chown=digistore:digistore docker/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]

# ---------- مرحله ۴: سرویس Realtime (چت/اعلان زنده) ----------
FROM oven/bun:1 AS realtime
WORKDIR /app/realtime
COPY mini-services/realtime/package.json mini-services/realtime/bun.lock ./
RUN bun install --frozen-lockfile
COPY mini-services/realtime/index.ts ./
# کاربر غیر root — مانند سرویس فروشگاه (الزام Phase 4)
RUN addgroup --system --gid 1001 digistore \
 && adduser --system --uid 1001 digistore \
 && chown -R digistore:digistore /app/realtime
USER digistore
EXPOSE 3003 3004
CMD ["bun", "index.ts"]
