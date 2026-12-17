#!/usr/bin/env node
/* ================================================================
   ensure-deploy-env.mjs — پس از هر بیلد (postbuild) اجرا می‌شود

   وظایف:
   ۱) اطمینان از وجود Secretهای امنیتی در .env پروژه
      (JWT_SECRET ≥ ۳۲ و WS_INTERNAL_SECRET ≥ ۱۶ کاراکتر)
      — اگر نبودند: تولید تصادفی + درج (یک‌بار؛ مقادیر موجود دست نمی‌خورند)
   ۲) کپی .env به داخل خروجی standalone (.next/standalone/.env)
      تا بسته دیپلوی (tar.gz پلتفرم) Secretها را همراه بیاورد و
      سرور production بدون Secret بالا نیاید (fail-fast در instrumentation).

   بدون وابستگی خارجی — فقط node:fs / node:crypto
   ================================================================ */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = path.resolve(process.cwd());
const ENV_PATH = path.join(ROOT, ".env");
const STANDALONE_ENV = path.join(ROOT, ".next", "standalone", ".env");

/** تجزیه فایل env */
function parseEnv(content) {
  const out = {};
  for (const raw of content.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    if (key) out[key] = value;
  }
  return out;
}

/** سریال‌سازی مجدد فایل env */
function serializeEnv(vars) {
  return (
    Object.entries(vars)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n") + "\n"
  );
}

let changed = false;
let vars = {};

if (fs.existsSync(ENV_PATH)) {
  vars = parseEnv(fs.readFileSync(ENV_PATH, "utf8"));
} else {
  changed = true;
}

/* ۱) Secretهای امنیتی — تولید در صورت نبود */
if (!vars.JWT_SECRET || vars.JWT_SECRET.length < 32) {
  vars.JWT_SECRET = crypto.randomBytes(32).toString("hex");
  changed = true;
  console.log("[ensure-deploy-env] JWT_SECRET تولید شد (تصادفی ۳۲ بایت)");
}
if (!vars.WS_INTERNAL_SECRET || vars.WS_INTERNAL_SECRET.length < 16) {
  vars.WS_INTERNAL_SECRET = crypto.randomBytes(24).toString("hex");
  changed = true;
  console.log("[ensure-deploy-env] WS_INTERNAL_SECRET تولید شد (تصادفی ۲۴ بایت)");
}

if (changed || !fs.existsSync(ENV_PATH)) {
  fs.writeFileSync(ENV_PATH, serializeEnv(vars), "utf8");
  console.log(`[ensure-deploy-env] .env ذخیره شد (${ENV_PATH})`);
}

/* ۲) کپی به خروجی standalone (اگر build آن تولید شده باشد) */
if (fs.existsSync(path.join(ROOT, ".next", "standalone", "server.js"))) {
  const deployVars = { ...vars };
  // DATABASE_URL در محیط دیپلوی توسط start.sh تنظیم می‌شود؛
  // اگر در .env پروژه باشد همان کپی می‌شود (env vars واقعی اولویت دارند).
  fs.writeFileSync(STANDALONE_ENV, serializeEnv(deployVars), "utf8");
  console.log(`[ensure-deploy-env] .env دیپلوی نوشته شد (${STANDALONE_ENV})`);
} else {
  console.log("[ensure-deploy-env] خروجی standalone یافت نشد — فقط .env پروژه بررسی شد");
}
