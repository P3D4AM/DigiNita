/**
 * Phase 7 — تست Hardening روی سرور dev
 * -----------------------------------------------------------------
 *  7.2 /install در dev باز است (در production با build جدا تست می‌شود)
 *  7.3 /api/dev/* در dev باز است (تولید: 404)
 *  7.4 x-request-id در پاسخ APIهای حیاتی + لاگ ساختاریافته در dev.log
 *  7.5 هدرهای امنیتی روی همه مسیرها + frame-ancestors ادمین/فروشنده
 *  7.6 بکاپ + restore-test (اجرا جداگانه — اینجا فقط وجود ابزارها)
 *
 * اجرا: bun scripts/test-phase7-hardening.ts
 */
import fs from "fs";
import { TEST_ADMIN_PHONE } from "./lib/test-admin";

const B = process.env.TEST_BASE_URL || "http://localhost:3000";

let passCount = 0, failCount = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`);
  if (ok) passCount++; else failCount++;
}

async function head(url: string) {
  const res = await fetch(url);
  return { status: res.status, headers: res.headers };
}

async function main() {
  console.log("══════════ Phase 7 — Production Hardening (dev) ══════════\n");

  /* ========== 7.5 — Security Headers ========== */
  {
    const { status, headers } = await head(B + "/");
    const csp = headers.get("content-security-policy") || "";
    check("7.5 صفحه اصلی 200", status === 200);
    check("7.5 Content-Security-Policy موجود", csp.includes("default-src 'self'"));
    check("7.5 CSP: object-src 'none' + base-uri 'self'", csp.includes("object-src 'none'") && csp.includes("base-uri 'self'"));
    /* فاز ۴: connect-src تنگ شد — WebSocket فقط هم‌مبدأ (میان‌پراکسی) */
    check("7.5 CSP: connect-src 'self' (بدون wildcard ws/wss)", csp.includes("connect-src 'self'") && !csp.includes("ws:"));
    check("7.5 CSP: frame-ancestors 'none' (ضد clickjacking)", csp.includes("frame-ancestors 'none'"));
    check("7.5 CSP در dev شامل unsafe-eval (React Refresh)", csp.includes("'unsafe-eval'"), "در production حذف می‌شود");
    check("7.5 X-Content-Type-Options: nosniff", headers.get("x-content-type-options") === "nosniff");
    check("7.5 Referrer-Policy", headers.get("referrer-policy") === "strict-origin-when-cross-origin");
    check("7.5 Permissions-Policy (camera/mic/geo/payment بسته)", (headers.get("permissions-policy") || "").includes("camera=()"));
    check("7.5 HSTS", (headers.get("strict-transport-security") || "").includes("max-age=63072000"));
    check("7.5 X-Frame-Options: DENY", headers.get("x-frame-options") === "DENY");
  }
  {
    const { headers } = await head(B + "/admin");
    check("7.5 /admin: frame-ancestors صریح", (headers.get("content-security-policy") || "") === "frame-ancestors 'none'");
    const { headers: sp } = await head(B + "/seller-panel");
    check("7.5 /seller-panel: frame-ancestors صریح", (sp.get("content-security-policy") || "") === "frame-ancestors 'none'");
  }
  {
    /* هدرها روی API هم اعمال می‌شوند */
    const { headers } = await head(B + "/api/products");
    check("7.5 API: nosniff + CSP", headers.get("x-content-type-options") === "nosniff" && !!headers.get("content-security-policy"));
  }

  /* ========== 7.2/7.3 — رفتار dev (باز) — production در build تست می‌شود ========== */
  {
    const install = await head(B + "/install");
    check("7.2 dev: /install قابل دسترس (تولید: 404)", install.status === 200);
    const devApi = await fetch(B + "/api/dev/webhook-receiver");
    check("7.3 dev: /api/dev باز (تولید: 404)", devApi.status === 200);
  }

  /* ========== 7.4 — x-request-id + لاگ ساختاریافته ========== */
  {
    const login = await fetch(B + "/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "login", phone: TEST_ADMIN_PHONE, password: "wrong-password" }),
    });
    const rid = login.headers.get("x-request-id");
    check("7.4 x-request-id در پاسخ API حیاتی", !!rid && rid.length >= 8, rid?.slice(0, 12) || "—");

    /* لاگ ساختاریافته: خط JSON با فیلدهای الزامی در dev.log */
    await new Promise((r) => setTimeout(r, 1200));
    let logText = "";
    try {
      logText = fs.readFileSync("dev.log", "utf8").slice(-200_000);
    } catch {
      logText = "";
    }
    const lines = logText.split("\n").filter((l) => l.trim().startsWith("{"));
    const apiLogs = lines
      .map((l) => { try { return JSON.parse(l); } catch { return null; } })
      .filter((o) => o && (o.event === "api_request" || o.event === "api_error"));
    const hasStructure = apiLogs.some(
      (o) => o.ts && o.level && o.route && o.status !== undefined && o.durationMs !== undefined && o.requestId
    );
    check("7.4 لاگ ساختاریافته JSON (ts/level/route/status/durationMs/requestId)", hasStructure,
      apiLogs.length ? `${apiLogs.length} خطای لاگ اخیر` : "خطی پیدا نشد — dev.log مسیر لاگ است");

    /* پاسخ خطای ورود نباید جزئیات داخلی لو بدهد */
    const body: any = await login.clone().json().catch(() => ({}));
    check("7.4 پیام خطا عمومی (بدون stack/جزئیات)", !JSON.stringify(body).includes("at ") && !JSON.stringify(body).toLowerCase().includes("prisma"));
  }

  /* ========== 7.1 — ابزارهای محیط ========== */
  {
    check("7.1 .env.example وجود دارد (مستندات کلیدها بدون مقادیر)", fs.existsSync(".env.example"));
    const example = fs.readFileSync(".env.example", "utf8");
    check("7.1 .env.example مقدار واقعی Secret ندارد", !example.includes("admin1234") && !/JWT_SECRET=\S{10,}/.test(example));
    const gitignore = fs.readFileSync(".gitignore", "utf8");
    check("7.1 .env از git خارج است ولی .env.example مجاز", gitignore.includes(".env*") && gitignore.includes("!.env.example"));
    check("7.1 scripts/env-check.ts موجود", fs.existsSync("scripts/env-check.ts"));
    check("7.6 اسکریپت‌های backup موجود", fs.existsSync("scripts/backup/backup.ts") && fs.existsSync("scripts/backup/restore-test.ts") && fs.existsSync("scripts/backup/restore.sh"));
  }

  console.log(`\n══════════ نتیجه فاز ۷ (dev): ${passCount} سبز / ${failCount} قرمز ══════════`);
  console.log("   (تست حالت production: npm run build + استندالون روی پورت 3100 — جداگانه)");
  process.exit(failCount ? 1 : 0);
}

main().catch((e) => {
  console.error("💥 خطا:", e);
  process.exit(1);
});
