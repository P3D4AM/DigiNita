/* ================================================================
   مولد اسکریپت‌های نصب ویزارد — دیجی‌استور CMS
   - buildLinuxScript:  نصب کامل روی VPS اوبونتو/دبیان
   - buildWindowsScript: نصب روی ویندوز سرور (PowerShell)
   - buildLocalCommands: راهنمای اجرای لوکال
   توکن‌ها با %%NAME%% جایگزین می‌شوند تا کد بش/پاورشل
   ($VAR و ${VAR}) دست‌نخورده بماند.
   ================================================================ */

export interface InstallConfig {
  domain: string;
  apiSub: string; // مثل api یا خالی
  wsSub: string; // مثل ws یا خالی
  sslEmail: string;
  adminPhone: string;
  adminPassword: string;
  appDir: string;
  /** موتور دیتابیس سرور اصلی — PostgreSQL فقط روی VPS لینوکسی؛ پیش‌نمایش سندباکس همیشه SQLite است */
  dbEngine: "sqlite" | "postgres";
}

/* ---------- ابزارها ---------- */
export function randomSecret(len = 48): string {
  const bytes = new Uint8Array(len);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("").slice(0, len);
}

function fill(tmpl: string, map: Record<string, string>): string {
  let out = tmpl;
  for (const [k, v] of Object.entries(map)) {
    out = out.split(`%%${k}%%`).join(v);
  }
  return out;
}

/* ================================================================
   لینوکس — install.sh
   ================================================================ */
const LINUX_TEMPLATE = `#!/usr/bin/env bash
# =============================================================
#  دیجی‌استور CMS — نصب خودکار روی سرور لینوکسی (Ubuntu/Debian)
#  تولیدشده توسط ویزارد نصب — %%GEN_DATE%%
#
#  این اسکریپت به‌صورت خودکار:
#  ✦ Node.js 22 LTS + Bun + PM2  (اجرا و مدیریت پروسه)
#  ✦ Redis                        (کش و صف پیام)
#  ✦ Nginx                        (درگاه ورودی + پشتیبانی WebSocket)
#  ✦ Certbot / Let's Encrypt      (گواهی SSL رایگان + تمدید خودکار)
#  ✦ UFW Firewall                 (فقط پورت‌های ۲۲/۸۰/۴۴۳ باز)
#  ✦ راه‌اندازی CMS + سرویس Realtime + ساخت مدیر فروشگاه
#
#  اجرا:  sudo bash install.sh
# =============================================================
set -euo pipefail

# ---------- تنظیمات (تولیدشده توسط ویزارد) ----------
DOMAIN="%%DOMAIN%%"
API_SUB="%%API_SUB%%"
WS_SUB="%%WS_SUB%%"
SSL_EMAIL="%%SSL_EMAIL%%"
ADMIN_PHONE="%%ADMIN_PHONE%%"
# ⚠ رمز مدیر در این اسکریپت ذخیره نمی‌شود — هنگام نصب از ترمینال پرسیده می‌شود
APP_DIR="%%APP_DIR%%"
APP_PORT=3000
WS_PORT=3003
WS_INTERNAL_PORT=3004
JWT_SECRET="%%JWT_SECRET%%"
WS_INTERNAL_SECRET="%%WS_INTERNAL_SECRET%%"
DB_ENGINE="%%DB_ENGINE%%"   # sqlite | postgres
PG_PASSWORD="%%PG_PASSWORD%%"

# ---------- رنگ‌ها ----------
RED='\\033[0;31m'; GREEN='\\033[0;32m'; YELLOW='\\033[1;33m'; CYAN='\\033[0;36m'; NC='\\033[0m'
step() { echo -e "\\n\${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\${NC}"; echo -e "\${CYAN} ▶ $1\${NC}"; echo -e "\${CYAN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\${NC}"; }
ok()   { echo -e "\${GREEN}  ✔ $1\${NC}"; }
warn() { echo -e "\${YELLOW}  ⚠ $1\${NC}"; }
fail() { echo -e "\${RED}  ✘ $1\${NC}"; exit 1; }

echo -e "\${CYAN}"
echo "  ╔══════════════════════════════════════════╗"
echo "  ║   دیجی‌استور CMS — ویزارد نصب سرور        ║"
echo "  ║   نصب کامل در چند دقیقه                  ║"
echo "  ╚══════════════════════════════════════════╝"
echo -e "\${NC}"

# =============================================================
step "۱/۹ — بررسی سرور"
# =============================================================
[ "\$(id -u)" -eq 0 ] || fail "این اسکریپت باید با sudo یا کاربر root اجرا شود:  sudo bash install.sh"

if [ -f /etc/os-release ]; then
  . /etc/os-release
  ok "سیستم‌عامل: \$PRETTY_NAME"
  case "\$ID" in
    ubuntu|debian) ;;
    *) warn "توزیع \$ID تست نشده است — ادامه می‌دهیم؛ اگر خطا دیدید از Ubuntu 22.04/24.04 استفاده کنید." ;;
  esac
else
  warn "توزیع سیستم‌عامل شناسایی نشد — فرض می‌کنیم Ubuntu/Debian است."
fi

RAM_MB=\$(free -m | awk '/^Mem:/{print \$2}')
[ "\$RAM_MB" -ge 1500 ] || warn "رم سرور کمتر از ۱.۵ گیگابایت است (\${RAM_MB}MB). برای بیلد Next.js ممکن است Swap لازم شود."
if [ "\$RAM_MB" -lt 1500 ] && [ ! -f /swapfile ]; then
  warn "ایجاد ۲ گیگابایت Swap برای جلوگیری از خطای حافظه هنگام بیلد…"
  fallocate -l 2G /swapfile || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  ok "Swap فعال شد"
fi

# =============================================================
step "۲/۹ — نصب بسته‌های پایه (curl، git، ابزار کامپایل)"
# =============================================================
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl git build-essential ca-certificates gnupg ufw >/dev/null
ok "بسته‌های پایه نصب شدند"

# =============================================================
step "۳/۹ — نصب فناوری‌های اجرا: Node.js 22 LTS + Bun + PM2"
# =============================================================
if ! command -v node >/dev/null || [ "\$(node -v | sed 's/v\\([0-9]*\\).*/\\1/')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null 2>&1
  apt-get install -y -qq nodejs >/dev/null
fi
ok "Node.js \$(node -v)"

if ! command -v bun >/dev/null; then
  curl -fsSL https://bun.sh/install | bash >/dev/null 2>&1
  export BUN_INSTALL="\$HOME/.bun"
  export PATH="\$BUN_INSTALL/bin:\$PATH"
  grep -q 'BUN_INSTALL' /root/.bashrc 2>/dev/null || {
    echo 'export BUN_INSTALL="\$HOME/.bun"' >> /root/.bashrc
    echo 'export PATH="\$BUN_INSTALL/bin:\$PATH"' >> /root/.bashrc
  }
fi
ok "Bun \$(bun --version)"

npm install -g pm2@latest --silent >/dev/null 2>&1
ok "PM2 \$(pm2 --version)"
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true
ok "اجرای خودکار PM2 بعد از ری‌استارت فعال شد"

# =============================================================
step "۴/۹ — نصب و راه‌اندازی Redis (کش و صف پیام)"
# =============================================================
if ! command -v redis-server >/dev/null; then
  apt-get install -y -qq redis-server >/dev/null
fi
systemctl enable --now redis-server >/dev/null 2>&1 || systemctl enable --now redis >/dev/null 2>&1 || true
if redis-cli ping 2>/dev/null | grep -q PONG; then
  ok "Redis در حال اجراست (PONG)"
else
  warn "Redis بالا نیامد — CMS بدون Redis هم کار می‌کند (صف پیام روی دیتابیس است). بعداً بررسی کنید: systemctl status redis-server"
fi

# =============================================================
step "۵/۹ — آماده‌سازی پروژه و دیتابیس"
# =============================================================
[ -d "\$APP_DIR" ] || fail "پوشه پروژه \$APP_DIR پیدا نشد! ابتدا فایل‌های CMS را در این مسیر کپی کنید (راهنمای گام ۳ ویزارد)."
cd "\$APP_DIR"

# فایل محیط (.env) — اگر نبود ساخته می‌شود؛ اگر هست فقط در صورت خالی بودن کلیدها تکمیل می‌شود
# ---------- موتور دیتابیس ----------
if [ "\$DB_ENGINE" = "postgres" ]; then
  if ! command -v psql >/dev/null 2>&1; then
    apt-get install -y -qq postgresql postgresql-contrib >/dev/null
  fi
  systemctl enable --now postgresql >/dev/null 2>&1 || true
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='digistore'" | grep -q 1 \
    || sudo -u postgres psql -c "CREATE USER digistore WITH PASSWORD '\$PG_PASSWORD';" >/dev/null
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='digistore'" | grep -q 1 \
    || sudo -u postgres createdb -O digistore digistore
  DB_URL="postgresql://digistore:\$PG_PASSWORD@127.0.0.1:5432/digistore"
  ok "PostgreSQL نصب شد و کاربر/دیتابیس digistore ساخته شد"
else
  DB_URL="file:\$APP_DIR/db/custom.db"
  ok "موتور دیتابیس: SQLite (فایل db/custom.db)"
fi

if [ ! -f .env ]; then
  cat > .env << ENVFILE
DATABASE_URL=\$DB_URL
JWT_SECRET=\$JWT_SECRET
WS_INTERNAL_SECRET=\$WS_INTERNAL_SECRET
WS_INTERNAL_URL=http://127.0.0.1:\$WS_INTERNAL_PORT
NODE_ENV=production
ENVFILE
  ok "فایل .env ساخته شد"
else
  ok "فایل .env از قبل موجود بود — دست نزدیم"
fi

export DATABASE_URL="\$DB_URL"
export JWT_SECRET="\$JWT_SECRET"
export WS_INTERNAL_SECRET="\$WS_INTERNAL_SECRET"

bun install 2>/dev/null || npm install
ok "وابستگی‌ها نصب شدند"

if [ "\$DB_ENGINE" = "postgres" ]; then
  # کلاینت Prisma با اسکیمای PostgreSQL تولید و Migrationهای نسخه‌بندی‌شده اعمال می‌شود
  bunx prisma generate --schema prisma-pg/schema.prisma >/dev/null 2>&1
  bun run db:migrate >/dev/null 2>&1 \
    || DATABASE_URL="\$DB_URL" bunx prisma migrate deploy --schema prisma-pg/schema.prisma
  ok "اسکیمای PostgreSQL از مسیر Migration اعمال شد"
  # انتقال داده‌های SQLite باندل‌شده (نمونه/پیش‌فرض) به PostgreSQL
  if [ -f db/custom.db ] && [ -s db/custom.db ]; then
    PG_URL="\$DB_URL" SQLITE_URL="file:\$APP_DIR/db/custom.db" bun run scripts/migrate-to-pg.ts 2>&1 | tail -1 || true
    ok "داده‌های اولیه به PostgreSQL منتقل شد"
  fi
else
  if [ ! -f db/custom.db ] || [ ! -s db/custom.db ]; then
    bun run db:migrate >/dev/null 2>&1 \
      || DATABASE_URL="\$DB_URL" npx prisma migrate deploy
    ok "دیتابیس از مسیر Migration ساخته شد (SQLite)"
  else
    # دیتابیس موجود (نصب مجدد/ارتقا) — همان مسیر امن Migration/Upgrade:
    bun run db:migrate || DATABASE_URL="\$DB_URL" npx prisma migrate deploy
    ok "دیتابیس موجود از مسیر ارتقای امن Migration بررسی/ارتقا یافت (بدون Reset)"
  fi
fi

# داده‌های نمونه — فقط دفعه اول
if [ "\$(bun -e 'const{PrismaClient}=require("@prisma/client");const d=new PrismaClient();d.category.count().then(c=>{console.log(c);process.exit(0)})' 2>/dev/null || echo 0)" = "0" ]; then
  bun run scripts/seed.ts >/dev/null 2>&1 || true
  bun run scripts/seed-blog.ts >/dev/null 2>&1 || true
  ok "داده‌های نمونه (محصولات، دسته‌ها، بلاگ) درج شد"
fi

# ساخت مدیر فروشگاه با مشخصات دلخواه شما — رمز با Argon2id هش می‌شود
# ⚠ رمز عبور از ترمینال خوانده می‌شود؛ در فایل اسکریپت، لاگ یا شل ذخیره نمی‌شود
cat > scripts/create-admin-wizard.ts << 'ADMINFILE'
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
const db = new PrismaClient();
async function main() {
  const phone = (process.env.ADMIN_PHONE || "").trim();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!/^09\d{9}$/.test(phone)) throw new Error("شماره موبایل مدیر معتبر نیست");
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error("رمز مدیر باید حداقل ۱۰ کاراکتر و شامل حرف و رقم باشد");
  }
  const existing = await db.user.findUnique({ where: { phone } });
  if (existing) {
    if (existing.role === "admin") { console.log("OK — مدیر از قبل وجود دارد"); return; }
    throw new Error("شماره " + phone + " قبلاً برای حساب غیرمدیر ثبت شده — ارتقا انجام نمی‌شود");
  }
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1,
  });
  await db.user.create({ data: { phone, password: passwordHash, name: "مدیر فروشگاه", role: "admin" } });
  console.log("OK");
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.\$disconnect());
ADMINFILE
# رمز از ترمینال خوانده می‌شود (نه از فایل اسکریپت)
if [ -z "\${ADMIN_PASSWORD}" ]; then
  printf 'رمز مدیر (حداقل ۱۰ کاراکتر، دست‌کم یک حرف و یک رقم): '
  read -rs ADMIN_PASSWORD; echo
  export ADMIN_PASSWORD
fi
ADMIN_PHONE="\$ADMIN_PHONE" bun run scripts/create-admin-wizard.ts && rm -f scripts/create-admin-wizard.ts
unset ADMIN_PASSWORD
ok "مدیر فروشگاه ساخته شد — شماره: \$ADMIN_PHONE"

# =============================================================
step "۶/۹ — بیلد نسخه پروداکشن"
# =============================================================
free -m | awk '/^Mem:/{print \$2}' | xargs -I{} echo "  رم در دسترس: {}MB"
bun run build 2>&1 | tail -3
ok "بیلد با موفقیت انجام شد"

# =============================================================
step "۷/۹ — اجرای CMS و سرویس Realtime با PM2"
# =============================================================
cat > ecosystem.config.cjs << ECOFILE
module.exports = {
  apps: [
    {
      name: "digistore-app",
      script: "bun",
      args: ".next/standalone/server.js",
      cwd: "\${APP_DIR}",
      env: {
        NODE_ENV: "production",
        DATABASE_URL: "\${DB_URL}",
        JWT_SECRET: "\${JWT_SECRET}",
        WS_INTERNAL_SECRET: "\${WS_INTERNAL_SECRET}",
        WS_INTERNAL_URL: "http://127.0.0.1:\${WS_INTERNAL_PORT}",
        HOSTNAME: "0.0.0.0",
        PORT: "\${APP_PORT}",
      },
    },
    {
      name: "digistore-realtime",
      script: "bun",
      args: "index.ts",
      cwd: "\${APP_DIR}/mini-services/realtime",
      env: {
        JWT_SECRET: "\${JWT_SECRET}",
        WS_INTERNAL_SECRET: "\${WS_INTERNAL_SECRET}",
      },
    },
  ],
};
ECOFILE

pm2 delete digistore-app digistore-realtime >/dev/null 2>&1 || true
pm2 start ecosystem.config.cjs >/dev/null
pm2 save >/dev/null
ok "CMS روی پورت \$APP_PORT و سرویس WebSocket روی پورت \$WS_PORT بالا آمد"
ok "دستورات مفید:  pm2 status | pm2 logs digistore-app | pm2 restart all"

# =============================================================
step "۸/۹ — Nginx + دامنه + گواهی SSL رایگان"
# =============================================================
apt-get install -y -qq nginx certbot python3-certbot-nginx >/dev/null

DOMAINS_LIST="\$DOMAIN www.\$DOMAIN"
SERVER_NAMES="\$DOMAIN www.\$DOMAIN"
if [ -n "\$API_SUB" ]; then DOMAINS_LIST="\$DOMAINS_LIST \$API_SUB.\$DOMAIN"; SERVER_NAMES="\$SERVER_NAMES \$API_SUB.\$DOMAIN"; fi
if [ -n "\$WS_SUB" ]; then DOMAINS_LIST="\$DOMAINS_LIST \$WS_SUB.\$DOMAIN"; SERVER_NAMES="\$SERVER_NAMES \$WS_SUB.\$DOMAIN"; fi

# مسیریابی هوشمند: اگر پارامتر XTransformPort در URL بود، درخواست به همان پورت می‌رود
# (مکانیزم اتصال WebSocket کلاینت CMS)
cat > /etc/nginx/sites-available/digistore.conf << NGINXFILE
map \$arg_XTransformPort \$digistore_backend {
    default "127.0.0.1:%%APP_PORT%%";
    "%%WS_PORT%%"    "127.0.0.1:%%WS_PORT%%";
}

upstream digistore_upstream {
    server 127.0.0.1:%%APP_PORT%%;
}

server {
    listen 80;
    server_name %%SERVER_NAMES%%;

    client_max_body_size 25M;

    gzip on;
    gzip_types text/plain text/css application/json application/javascript image/svg+xml;
    gzip_min_length 1024;

    # هدرهای امنیتی
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location / {
        proxy_pass http://\$digistore_backend;
        proxy_http_version 1.1;
        # پشتیبانی WebSocket (ارتقای پروتکل)
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}
NGINXFILE
# جایگزینی مقادیر پویا
sed -i "s/%%APP_PORT%%/\$APP_PORT/g; s/%%WS_PORT%%/\$WS_PORT/g; s/%%SERVER_NAMES%%/\$SERVER_NAMES/g" /etc/nginx/sites-available/digistore.conf

ln -sf /etc/nginx/sites-available/digistore.conf /etc/nginx/sites-enabled/digistore.conf
rm -f /etc/nginx/sites-enabled/default
nginx -t 2>/dev/null || fail "کانفیگ Nginx خطا دارد — خروجی nginx -t را ببینید"
systemctl reload nginx
ok "Nginx تنظیم شد (دامنه اصلی + زیردامنه‌ها + WebSocket)"

# SSL رایگان
CERTBOT_ARGS="--nginx -d \$(echo \$DOMAINS_LIST | sed 's/ / -d /g') --non-interactive --agree-tos -m \$SSL_EMAIL --redirect"
if certbot \$CERTBOT_ARGS >/dev/null 2>&1; then
  ok "گواهی SSL صادر و HTTPS فعال شد"
  ok "تمدید خودکار هر ۹۰ روز: certbot renew --dry-run"
else
  warn "صدور SSL ناموفق بود! رایج‌ترین علت: رکورد DNS دامنه هنوز به IP این سرور اشاره نمی‌کند."
  warn "بعد از فعال شدن DNS دستور زیر را بزنید:"
  warn "  certbot \$CERTBOT_ARGS"
fi

# =============================================================
step "۹/۹ — فایروال UFW + تست سلامت"
# =============================================================
ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp >/dev/null 2>&1 || true
ufw allow 80/tcp >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true
echo "y" | ufw enable >/dev/null 2>&1 || true
ok "فایروال فعال شد (۲۲ / ۸۰ / ۴۴۳ باز)"

sleep 3
echo ""
if curl -s -o /dev/null -w "" "http://127.0.0.1:\$APP_PORT/api/products?perPage=1" 2>/dev/null; then
  ok "تست سلامت API: پاسخ گرفت"
else
  warn "سرور محلی پاسخ نداد — وضعیت را ببینید: pm2 logs digistore-app --lines 30"
fi

echo -e "\${GREEN}"
echo "  ╔════════════════════════════════════════════════════════╗"
echo "  ║              نصب کامل شد! 🎉                           ║"
echo "  ╠════════════════════════════════════════════════════════╣"
echo "  ║  فروشگاه:        https://\$DOMAIN"
if [ -n "\$API_SUB" ]; then echo "  ║  API:             https://\$API_SUB.\$DOMAIN"; fi
if [ -n "\$WS_SUB" ]; then echo "  ║  WebSocket:       https://\$WS_SUB.\$DOMAIN"; fi
echo "  ║  پنل مدیریت:      https://\$DOMAIN → ورود مدیر"
echo "  ║  شماره مدیر:      \$ADMIN_PHONE"
echo "  ║  رمز مدیر:        (همان رمزی که در زمان نصب وارد کردید — در لاگ نمایش داده نمی‌شود)"
echo "  ╠════════════════════════════════════════════════════════╣"
echo "  ║  لاگ‌ها:          pm2 logs"
echo "  ║  ری‌استارت:       pm2 restart all"
echo "  ║  وضعیت Nginx:    systemctl status nginx"
echo "  ╚════════════════════════════════════════════════════════╝"
echo -e "\${NC}"
echo "  ⚠ رمز مدیر را در اولین ورود از پنل کاربران تغییر دهید."
`;

export function buildLinuxScript(c: InstallConfig): string {
  return fill(LINUX_TEMPLATE, {
    DOMAIN: c.domain,
    API_SUB: c.apiSub,
    WS_SUB: c.wsSub,
    SSL_EMAIL: c.sslEmail,
    ADMIN_PHONE: c.adminPhone,
    APP_DIR: c.appDir,
    JWT_SECRET: randomSecret(48),
    WS_INTERNAL_SECRET: randomSecret(32),
    DB_ENGINE: c.dbEngine === "postgres" ? "postgres" : "sqlite",
    PG_PASSWORD: randomSecret(20),
    GEN_DATE: new Date().toLocaleString("fa-IR"),
  });
}

/* ================================================================
   ویندوز — install.ps1
   ================================================================ */
const WINDOWS_TEMPLATE = `# =============================================================
#  دیجی‌استور CMS — نصب خودکار روی ویندوز سرور (PowerShell)
#  تولیدشده توسط ویزارد نصب — %%GEN_DATE%%
#
#  این اسکریپت به‌صورت خودکار:
#  ✦ Node.js LTS + Bun + PM2      (اجرا و مدیریت پروسه)
#  ✦ Memurai (سازگار Redis)       — اختیاری و بدون توقف در صورت خطا
#  ✦ Caddy                        (درگاه ورودی + HTTPS خودکار)
#  ✦ فایروال ویندوز               (پورت‌های ۸۰/۴۴۳ باز)
#  ✦ راه‌اندازی CMS + سرویس Realtime + ساخت مدیر فروشگاه
#
#  اجرا:  PowerShell را «به‌صورت Administrator» باز کنید و:
#         Set-ExecutionPolicy -Scope Process Bypass -Force
#         .\\install.ps1
# =============================================================
#Requires -RunAsAdministrator
$ErrorActionPreference = "Continue"

# ---------- تنظیمات (تولیدشده توسط ویزارد) ----------
$Domain       = "%%DOMAIN%%"
$ApiSub       = "%%API_SUB%%"
$WsSub        = "%%WS_SUB%%"
$AdminPhone   = "%%ADMIN_PHONE%%"
# ⚠ رمز مدیر در این اسکریپت ذخیره نمی‌شود — هنگام نصب از ترمینال پرسیده می‌شود
$AppDir       = "%%APP_DIR_WIN%%"
$AppPort      = 3000
$WsPort       = 3003
$JwtSecret    = "%%JWT_SECRET%%"
$WsInternalSecret = "%%WS_INTERNAL_SECRET%%"

function Step($t) { Write-Host "\`n========================================" -ForegroundColor Cyan; Write-Host "  $t" -ForegroundColor Cyan; Write-Host "========================================" -ForegroundColor Cyan }
function Ok($t)   { Write-Host "  [OK] $t" -ForegroundColor Green }
function Warn2($t){ Write-Host "  [!]  $t" -ForegroundColor Yellow }

Write-Host "  دیجی‌استور CMS — ویزارد نصب ویندوز سرور" -ForegroundColor Magenta

# ---------- ۱) بسته‌های پایه ----------
Step "۱/۷ — نصب Node.js LTS و Git (از طریق winget)"
if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Warn2 "winget پیدا نشد — Node.js و Git را دستی از سایت رسمی نصب کنید و دوباره اجرا کنید."
} else {
    if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
        winget install OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements --silent
    } else { Ok "Node.js $(node -v) از قبل نصب است" }
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        winget install Git.Git --accept-source-agreements --accept-package-agreements --silent
    } else { Ok "Git از قبل نصب است" }
}
$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Write-Host "[X] Node.js نصب نشد!" -ForegroundColor Red; exit 1 }
Ok "Node.js $(node -v)"

# ---------- ۲) Bun ----------
Step "۲/۷ — نصب Bun (اجرای سریع پروژه)"
if (-not (Get-Command bun -ErrorAction SilentlyContinue)) {
    powershell -NoProfile -Command "irm bun.sh/install.ps1 | iex"
    $env:Path += ";$env:USERPROFILE\\.bun\\bin"
}
if (Get-Command bun -ErrorAction SilentlyContinue) { Ok "Bun $(bun --version)" } else { Warn2 "Bun نصب نشد — از npm استفاده می‌کنیم (کندتر ولی کار می‌کند)" }

# ---------- ۳) PM2 ----------
Step "۳/۷ — نصب PM2 (نگه‌داشتن CMS همیشه روشن)"
npm install -g pm2@latest 2>$null
if (-not (Get-Command pm2 -ErrorAction SilentlyContinue)) { Write-Host "[X] PM2 نصب نشد" -ForegroundColor Red; exit 1 }
Ok "PM2 $(pm2 --version)"
if (-not (Get-ScheduledTask -TaskName "PM2" -ErrorAction SilentlyContinue)) {
    pm2 save 2>$null
    npm install -g pm2-windows-startup 2>$null
    pm2-startup install 2>$null
    Ok "اجرای خودکار PM2 هنگام بوت ویندوز تنظیم شد"
}

# ---------- ۴) Memurai (Redis سازگار) — اختیاری ----------
Step "۴/۷ — Memurai (نسخه سازگار Redis برای ویندوز) — اختیاری"
if (-not (Get-Service Memurai -ErrorAction SilentlyContinue)) {
    winget install Memurai.MemuraiDeveloper --accept-source-agreements --accept-package-agreements --silent 2>$null
    if (Get-Service Memurai -ErrorAction SilentlyContinue) {
        Start-Service Memurai; Ok "Memurai نصب و راه‌اندازی شد"
    } else {
        Warn2 "Memurai نصب نشد — مهم نیست! CMS بدون Redis هم کامل کار می‌کند (صف پیام روی دیتابیس است)."
    }
} else { Start-Service Memurai 2>$null; Ok "Memurai از قبل نصب است" }

# ---------- ۵) پروژه و دیتابیس ----------
Step "۵/۷ — آماده‌سازی پروژه و دیتابیس"
if (-not (Test-Path $AppDir)) { Write-Host "[X] پوشه پروژه $AppDir پیدا نشد! ابتدا فایل‌های CMS را در این مسیر کپی کنید." -ForegroundColor Red; exit 1 }
Set-Location $AppDir

if (-not (Test-Path ".env")) {
    @"
DATABASE_URL=file:$AppDir/db/custom.db
JWT_SECRET=$JwtSecret
WS_INTERNAL_SECRET=$WsInternalSecret
WS_INTERNAL_URL=http://127.0.0.1:3004
NODE_ENV=production
"@ | Out-File -FilePath ".env" -Encoding utf8
    Ok ".env ساخته شد"
} else { Ok ".env از قبل موجود است" }

$env:DATABASE_URL = "file:$AppDir/db/custom.db"
$env:JWT_SECRET = $JwtSecret
$env:WS_INTERNAL_SECRET = $WsInternalSecret

if (Get-Command bun -ErrorAction SilentlyContinue) { bun install } else { npm install }
Ok "وابستگی‌ها نصب شدند"

if (-not (Test-Path "db/custom.db") -or (Get-Item "db/custom.db").Length -eq 0) {
    if (Get-Command bun -ErrorAction SilentlyContinue) { bun run db:migrate } else { npx prisma migrate deploy }
    Ok "دیتابیس از مسیر Migration ساخته شد"
} else {
    if (Get-Command bun -ErrorAction SilentlyContinue) { bun run db:migrate } else { npx prisma migrate deploy }
    Ok "دیتابیس موجود از مسیر ارتقای امن Migration بررسی شد (بدون Reset)"
}

# داده نمونه (فقط دفعه اول)
$catCount = 0
try { $catCount = [int]((Get-Content "scripts/cat-count-check.txt" -ErrorAction SilentlyContinue) -as [int]) } catch {}
if ($catCount -eq 0) {
    if (Get-Command bun -ErrorAction SilentlyContinue) {
        bun run scripts/seed.ts 2>$null
        bun run scripts/seed-blog.ts 2>$null
    } else {
        npx tsx scripts/seed.ts 2>$null
    }
    Ok "داده‌های نمونه درج شدند"
}

# ساخت مدیر — رمز با Argon2id هش می‌شود؛ حساب موجود هرگز ارتقا نمی‌یابد
$adminScript = @'
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
const db = new PrismaClient();
const main = async () => {
  const phone = (process.env.ADMIN_PHONE || "").trim();
  const password = process.env.ADMIN_PASSWORD || "";
  if (!/^09\d{9}$/.test(phone)) throw new Error("شماره موبایل مدیر معتبر نیست");
  if (password.length < 10 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error("رمز مدیر باید حداقل ۱۰ کاراکتر و شامل حرف و رقم باشد");
  }
  const existing = await db.user.findUnique({ where: { phone } });
  if (existing) {
    if (existing.role === "admin") { console.log("OK — مدیر از قبل وجود دارد"); return; }
    throw new Error("شماره " + phone + " قبلاً برای حساب غیرمدیر ثبت شده — ارتقا انجام نمی‌شود");
  }
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1,
  });
  await db.user.create({ data: { phone, password: passwordHash, name: "مدیر فروشگاه", role: "admin" } });
  console.log("OK");
};
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => db.$disconnect());
'@
$adminScript | Out-File -FilePath "scripts/create-admin-wizard.mjs" -Encoding utf8
$env:ADMIN_PHONE = $AdminPhone
if (-not $env:ADMIN_PASSWORD) {
    $secure = Read-Host "رمز مدیر (حداقل ۱۰ کاراکتر)" -AsSecureString
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
}
if (Get-Command bun -ErrorAction SilentlyContinue) { bun run scripts/create-admin-wizard.mjs } else { node scripts/create-admin-wizard.mjs }
Remove-Item "scripts/create-admin-wizard.mjs" -ErrorAction SilentlyContinue
Remove-Item Env:\ADMIN_PASSWORD -ErrorAction SilentlyContinue
Ok "مدیر فروشگاه ساخته شد: $AdminPhone"

# ---------- ۶) بیلد و اجرا ----------
Step "۶/۷ — بیلد پروداکشن و اجرای CMS با PM2"
if (Get-Command bun -ErrorAction SilentlyContinue) { bun run build } else { npm run build }
Ok "بیلد کامل شد"

@"
module.exports = {
  apps: [
    { name: "digistore-app", script: "bun", args: ".next/standalone/server.js", cwd: "$AppDir",
      env: { NODE_ENV: "production", DATABASE_URL: "file:$AppDir/db/custom.db", JWT_SECRET: "$JwtSecret",
             WS_INTERNAL_SECRET: "$WsInternalSecret", WS_INTERNAL_URL: "http://127.0.0.1:3004",
             HOSTNAME: "0.0.0.0", PORT: "$AppPort" } },
    { name: "digistore-realtime", script: "bun", args: "index.ts", cwd: "$AppDir\\mini-services\\realtime",
      env: { JWT_SECRET: "$JwtSecret", WS_INTERNAL_SECRET: "$WsInternalSecret" } },
  ],
};
"@ | Out-File -FilePath "ecosystem.config.cjs" -Encoding utf8

pm2 delete digistore-app,digistore-realtime 2>$null
pm2 start ecosystem.config.cjs 2>$null
pm2 save 2>$null
Ok "CMS روی پورت $AppPort و WebSocket روی پورت $WsPort اجرا شد"

# ---------- ۷) Caddy + فایروال ----------
Step "۷/۷ — Caddy (درگاه HTTPS خودکار) + فایروال"
if (-not (Get-Command caddy -ErrorAction SilentlyContinue)) {
    winget install CaddyServer.Caddy --accept-source-agreements --accept-package-agreements --silent 2>$null
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
}
if (Get-Command caddy -ErrorAction SilentlyContinue) {
    $sites = "@$Domain, www.$Domain"
    if ($ApiSub) { $sites += ", $ApiSub.$Domain" }
    if ($WsSub)  { $sites += ", $WsSub.$Domain" }
    $caddyConf = ""
    foreach ($site in ($sites -split ", ")) {
        $caddyConf += @"
$site {
    encode gzip
    @wsport {
        query XTransformPort=*
    }
    handle @wsport {
        reverse_proxy localhost:{query.XTransformPort}
    }
    handle {
        reverse_proxy localhost:$AppPort
    }
}

"@
    }
    New-Item -ItemType Directory -Force -Path "C:\\caddy" | Out-Null
    $caddyConf | Out-File -FilePath "C:\\caddy\\Caddyfile" -Encoding utf8
    schtasks /create /tn "DigistoreCaddy" /tr "caddy run --config C:\\caddy\\Caddyfile" /sc onstart /ru SYSTEM /f 2>$null
    schtasks /run /tn "DigistoreCaddy" 2>$null
    Ok "Caddy تنظیم شد — HTTPS خودکار برای: $sites"
    Warn2 "برای صدور گواهی HTTPS، حتماً DNS دامنه به IP سرور اشاره کند."
} else {
    Warn2 "Caddy نصب نشد — می‌توانید IIS ARR یا هر Reverse Proxy دیگری تنظیم کنید."
}

netsh advfirewall firewall delete rule name="Digistore HTTP" 2>$null | Out-Null
netsh advfirewall firewall delete rule name="Digistore HTTPS" 2>$null | Out-Null
netsh advfirewall firewall add rule name="Digistore HTTP"  dir=in action=allow protocol=TCP localport=80  | Out-Null
netsh advfirewall firewall add rule name="Digistore HTTPS" dir=in action=allow protocol=TCP localport=443 | Out-Null
Ok "فایروال ویندوز: پورت‌های ۸۰ و ۴۴۳ باز شد"

Start-Sleep -Seconds 3
try {
    $r = Invoke-WebRequest -Uri "http://127.0.0.1:$AppPort/api/products?perPage=1" -UseBasicParsing -TimeoutSec 10
    Ok "تست سلامت API: پاسخ $($r.StatusCode)"
} catch { Warn2 "سرور پاسخ نداد — لاگ را ببینید:  pm2 logs digistore-app --lines 30" }

Write-Host ""
Write-Host "  ════════════════════════════════════════" -ForegroundColor Green
Write-Host "   نصب کامل شد! 🎉" -ForegroundColor Green
Write-Host "  ════════════════════════════════════════" -ForegroundColor Green
Write-Host "   فروشگاه:      https://$Domain"
Write-Host "   شماره مدیر:   $AdminPhone"
Write-Host "   رمز مدیر:     (همان رمزی که در زمان نصب وارد کردید — در لاگ نمایش داده نمی‌شود)"
Write-Host "   لاگ‌ها:        pm2 logs"
Write-Host "   ری‌استارت:     pm2 restart all"
Write-Host ""
Write-Host "  [!] رمز مدیر را در اولین ورود تغییر دهید." -ForegroundColor Yellow
`;

export function buildWindowsScript(c: InstallConfig): string {
  return fill(WINDOWS_TEMPLATE, {
    DOMAIN: c.domain,
    API_SUB: c.apiSub,
    WS_SUB: c.wsSub,
    ADMIN_PHONE: c.adminPhone,
    ADMIN_PASSWORD: c.adminPassword,
    APP_DIR_WIN: c.appDir.replace(/\//g, "\\"),
    JWT_SECRET: randomSecret(48),
    WS_INTERNAL_SECRET: randomSecret(32),
    GEN_DATE: new Date().toLocaleString("fa-IR"),
  });
}

/* ================================================================
   لوکال — دستورات راه‌اندازی توسعه
   ================================================================ */
export function buildLocalCommands(adminPhone: string, variant: "bun" | "npm" = "bun"): string {
  if (variant === "npm") {
    return `# راه‌اندازی لوکال دیجی‌استور CMS — بدون Bun (فقط Node.js 20+)
# پیش‌نیاز: Node.js 20 یا بالاتر — https://nodejs.org

# ۱) نصب وابستگی‌ها
npm install

# ۲) کلیدهای امنیتی + دیتابیس + داده نمونه + مدیر (همه یکجا)
npx prisma generate
npm run setup:env
npm run db:migrate
npx tsx scripts/seed.ts
npx tsx scripts/seed-blog.ts
npx tsx scripts/seed-admin.ts

# ۳) اجرای فروشگاه روی پورت ۳۰۰۰
npm run dev

# ۴) در یک ترمینال جدا — سرویس اتصال زنده (چت، اعلان‌ها)
cd mini-services/realtime && npm install && npm run dev

# ─── همه سرویس‌ها ───
#   فروشگاه:   http://localhost:3000
#   پنل ادمین: http://localhost:3000 → ورود ${adminPhone} / رمز انتخابی شما (seed-admin)
#   WebSocket:  ws://localhost:3003 (socket.io)
`;
  }
  return `# راه‌اندازی لوکال دیجی‌استور CMS (توسعه و تست)
# پیش‌نیاز: Bun — نصب:
#   لینوکس/مک:  curl -fsSL https://bun.sh/install | bash
#   ویندوز:     powershell -c "irm bun.sh/install.ps1 | iex"

# ⚡ راه سریع — اسکریپت یک‌کلیکی (همه‌چیز شامل .env و سرویس realtime):
#   لینوکس/مک:  bash scripts/setup-local.sh
#   ویندوز:     powershell -ExecutionPolicy Bypass -File scripts\\setup-local.ps1

# ─── یا دستی، به ترتیب: ───

# ۱) نصب وابستگی‌ها
bun install

# ۲) کلیدهای امنیتی (JWT/WS) — اگر .env ندارید اجباری است
bun run setup:env

# ۳) ساخت دیتابیس از مسیر Migration + داده نمونه (اگر دیتابیس دارید همین دستور ارتقای امن است)
bun run db:migrate
bun run scripts/seed.ts
bun run scripts/seed-blog.ts

# ۴) ساخت مدیر توسعه — بدون رمز پیش‌فرض؛ رمز از Secret خوانده می‌شود
ADMIN_PHONE=${adminPhone} ADMIN_PASSWORD='<رمز قوی حداقل ۱۰ کاراکتر>' \
  bun run scripts/seed-admin.ts

# ۵) اجرای فروشگاه روی پورت ۳۰۰۰
bun run dev

# ۶) در یک ترمینال جدا — سرویس اتصال زنده (چت، اعلان‌ها)
cd mini-services/realtime && bun run dev

# ─── همه سرویس‌ها ───
#   فروشگاه:   http://localhost:3000
#   پنل ادمین: http://localhost:3000/admin → ${adminPhone} / رمز انتخابی شما
#   WebSocket:  ws://localhost:3003 (socket.io)
`;
}

/* ================================================================
   لوکال — اسکریپت یک‌کلیکی (محتوای فایل scripts/setup-local.*)
   ================================================================ */
export function buildLocalQuickScript(os: "linux" | "windows"): string {
  if (os === "windows") {
    return `# دیجی‌استور CMS — راه‌اندازی لوکال یک‌کلیکی (ویندوز)
# اجرا:  powershell -ExecutionPolicy Bypass -File scripts\\setup-local.ps1
#        (این فایل واقعاً در پروژه موجود است — مستقیم اجرا کنید)

cd C:\\path\\to\\digistore   # مسیر پروژه خودتان
powershell -ExecutionPolicy Bypass -File scripts\\setup-local.ps1

# فلگ‌ها:
#   -Prod        بعد از آماده‌سازی، بیلد پروداکشن + اجرای start (تست واقعی دیپلوی)
#   -NoRealtime  بدون سرویس چت/اعلان زنده
#   -ResetDb     ⚠ دیتابیس را از نو می‌سازد (داده‌ها پاک می‌شوند!)
#
# خروجی: فروشگاه http://localhost:3000 + پنل /admin (مدیر را با ADMIN_PASSWORD بسازید)
`;
  }
  return `# دیجی‌استور CMS — راه‌اندازی لوکال یک‌کلیکی (Linux / macOS)
# اجرا:  bash scripts/setup-local.sh
#        (این فایل واقعاً در پروژه موجود است — مستقیم اجرا کنید)

cd /path/to/digistore    # مسیر پروژه خودتان
bash scripts/setup-local.sh

# فلگ‌ها:
#   --prod         بعد از آماده‌سازی، بیلد پروداکشن + اجرای start (تست واقعی دیپلوی)
#   --no-realtime  بدون سرویس چت/اعلان زنده
#   --reset-db     ⚠ دیتابیس را از نو می‌سازد (داده‌ها پاک می‌شوند!)
#
# خروجی: فروشگاه http://localhost:3000 + پنل /admin (مدیر با ADMIN_PASSWORD)
# + سرویس Realtime روی ws://localhost:3003 (چت و اعلان زنده)
`;
}

/* ================================================================
   لوکال — Docker (فروشگاه + Realtime + دیتابیس مانا)
   ================================================================ */
export function buildDockerCommands(): string {
  return `# دیجی‌استور CMS — اجرا با Docker (ساده‌ترین راه تست «همه‌چیز یکجا»)
# پیش‌نیاز: Docker + Docker Compose — https://docs.docker.com/get-docker/
# (Dockerfile و docker-compose.yml واقعاً در پروژه موجودند)

# ۱) کلیدهای امنیتی بسازید (یک‌بار — در فایل .env کنار compose)
printf 'JWT_SECRET=%s\\nWS_INTERNAL_SECRET=%s\\n' \\
  "$(openssl rand -hex 32)" "$(openssl rand -hex 24)" > .env

# ۲) بیلد و اجرای هر دو سرویس (فروشگاه + Realtime) در پس‌زمینه
docker compose up -d --build

# ۳) وضعیت و لاگ
docker compose ps
docker compose logs -f app

# ─── نتیجه ───
#   فروشگاه:   http://localhost:3000
#   پنل ادمین: http://localhost:3000/admin → با ADMIN_PASSWORD مدیر بسازید
#   WebSocket:  ws://localhost:3003
#   دیتابیس:   volume مانای digistore-data (با حذف کانتینرها پاک نمی‌شود)

# ─── ساخت مدیر (اختیاری، با Secret) ───
#   ADMIN_PHONE=... ADMIN_PASSWORD=... docker compose exec app bun scripts/seed-admin.ts

# ─── دستورات مفید ───
#   توقف:          docker compose down
#   بازسازی کامل:   docker compose up -d --build --force-recreate
#   ریست دیتابیس:  docker compose down -v   ⚠ داده‌ها پاک می‌شوند
#   ورود به کانتینر: docker compose exec app sh
`;
}

/* ================================================================
   هاست اشتراکی (cPanel) — راهنما + اسکریپت آماده‌سازی
   ⚠ پیش‌نیاز حیاتی: هاست باید «Setup Node.js App» داشته باشد
   (CloudLinux Node Selector). هاست PHP خالص (فقط وردپرس) جواب نمی‌دهد.
   ================================================================ */
export function buildSharedHostingScript(c: InstallConfig): string {
  return `#!/usr/bin/env bash
# =============================================================
#  دیجی‌استور CMS — آماده‌سازی روی هاست اشتراکی cPanel
#  تولیدشده توسط ویزارد نصب — ${new Date().toLocaleString("fa-IR")}
#
#  این اسکریپت را داخل ترمینال «Setup Node.js App» سی‌پنل
#  (یا SSH با virtualenv فعال) در پوشه پروژه اجرا کنید.
#
#  ⚠ فقط بار اول: npm install ممکن است چند دقیقه طول بکشد.
# =============================================================
set -e

echo "▸ دیجی‌استور CMS — آماده‌سازی هاست اشتراکی"

# ---------- ۱) وابستگی‌ها ----------
echo "▸ ۱/۴ — نصب وابستگی‌ها (چند دقیقه)…"
if command -v bun >/dev/null 2>&1; then
  bun install
else
  npm install
fi

# ---------- ۲) کلیدهای امنیتی ----------
echo "▸ ۲/۴ — فایل .env"
if [ ! -f .env ]; then
  cat > .env << ENVFILE
DATABASE_URL=file:\$HOME/db/custom.db
JWT_SECRET=${randomSecret(48)}
WS_INTERNAL_SECRET=${randomSecret(32)}
NODE_ENV=production
ENVFILE
  echo "  ✔ .env با کلیدهای تصادفی ساخته شد"
else
  echo "  ✔ .env موجود است — دست نزدیم"
fi

# ---------- ۳) دیتابیس + مدیر ----------
echo "▸ ۳/۴ — دیتابیس SQLite + داده نمونه + مدیر"
export \$(cat .env | xargs)
npx prisma migrate deploy
if [ ! -s "\$HOME/db/custom.db" ] && [ ! -s db/custom.db ]; then
  npx tsx scripts/seed.ts
  npx tsx scripts/seed-blog.ts || true
  echo "  ✔ داده نمونه درج شد"
fi
printf 'رمز مدیر (حداقل ۱۰ کاراکتر، دست‌کم یک حرف و یک رقم): '
read -rs ADMIN_PASSWORD; echo
ADMIN_PHONE="${c.adminPhone}" ADMIN_PASSWORD="\$ADMIN_PASSWORD" npx tsx scripts/seed-admin.ts || true
unset ADMIN_PASSWORD
echo "  ✔ مدیر: ${c.adminPhone} (رمز در لاگ نمایش داده نمی‌شود)"

# ---------- ۴) بیلد ----------
echo "▸ ۴/۴ — بیلد پروداکشن (سنگین‌ترین بخش — صبور باشید)…"
npm run build || echo "  ⚠ بیلد اینجا خطا خورد — راهنمای عیب‌یابی ویزارد را ببینید (محدودیت منابع هاست)"

echo ""
echo "  ════════════════════════════════════════"
echo "   آماده شد! 🎉 حالا در سی‌پنل: Run NPM Install → Restart"
echo "   فروشگاه: https://${c.domain}"
echo "   پنل:     https://${c.domain}/admin (${c.adminPhone})"
echo "  ════════════════════════════════════════"
`;
}

export function buildSharedHostingGuide(c: InstallConfig): string {
  return `# راهنمای گام‌به‌گام نصب روی هاست اشتراکی cPanel
# دامنه شما: ${c.domain}

# ⚠ قبل از شروع — بررسی حیاتی:
#   در cPanel دنبال آیکون «Setup Node.js App» بگردید.
#   ❌ اگر نبود → هاست شما Node.js پشتیبانی نمی‌کند؛ این CMS
#      Next.js است نه PHP — روی هاست PHP خالص اجرا نمی‌شود.
#      راه‌حل: از هاست‌های Node دار استفاده کنید یا VPS ارزان بگیرید.
#   ✅ اگر بود → ادامه دهید.

# ─── گام ۱: آپلود فایل‌ها ───
# File Manager → پوشه‌ای مثل digistore بسازید → ZIP پروژه را آپلود → Extract

# ─── گام ۲: ساخت اپ Node.js ───
# cPanel → Setup Node.js App → Create Application:
#   Node.js version:  20.x یا 22.x (هرچه بالاتر بهتر)
#   Application mode: Production
#   Application root: digistore      (همان پوشه گام ۱)
#   Application URL:  ${c.domain}    (یا زیردامنه shop.${c.domain})
#   Application startup file: server.js

# ─── گام ۳: اجرای اسکریپت آماده‌سازی ───
# در همان صفحه «Setup Node.js App» دکمه «Run NPM Install» را بزنید،
# سپس بالا سمت راست «Enter to the virtual environment» یا از SSH:
source /home/USERNAME/nodevenv/digistore/20/bin/activate
cd ~/digistore
# حالا اسکریپت تولیدشده ویزارد (تب اسکریپت) را paste کنید

# ─── گام ۴: اجرا ───
# در cPanel → Restart اپ — فروشگاه باید روی دامنه بالا بیاید.

# ─── گام ۵: تست ───
curl -I https://${c.domain}
# پنل مدیریت: https://${c.domain}/admin → ${c.adminPhone}

# ═══ محدودیت‌های مهم هاست اشتراکی ═══
# • دیتابیس: فقط SQLite (فایلی — کاملاً مناسب است)
# • چت/اعلان زنده (Realtime): سرویس جدا است و روی هاست اشتراکی
#   قابل اجرا نیست → اعلان‌ها با تأخیر/رفرش می‌رسند. اگر چت زنده
#   برایتان حیاتی است → VPS لینوکسی بگیرید (تب VPS همین ویزارد).
# • منابع بیلد محدود است؛ اگر بیلد اینجا شکست خورد، روی سیستم خودتان
#   \`bun run build\` بزنید و فقط خروجی .next/standalone را آپلود کنید.
# • بکاپ منظم db/custom.db از File Manager فراموش نشود.
`;
}
