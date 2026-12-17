/**
 * نگهبان دیتابیس — اجرای خودکار قبل از dev server (predev)
 *
 * سه بار دیتابیس فروشگاه به‌طور ناخواسته پاک شده است (نشست‌های مختلف:
 * git clean/stash روی فایل untracked + prisma db push فایل خالی می‌سازد).
 * این نگهبان جلوی تکرار را می‌گیرد:
 *
 *   • اگر db/custom.db وجود ندارد یا «خالی» است (۰ محصول) و یک منبع
 *     بازیابی سالم (git snapshot یا backups/daily) موجود است →
 *     بازیابی خودکار + همگام‌سازی schema.
 *   • اگر دیتابیس سالم است → بدون هیچ کاری در چند دهم ثانیه خارج می‌شود.
 *
 * غیرفعال‌سازی عمدی (مثلاً برای تست‌های ریست‌کننده):
 *   SKIP_DB_GUARD=1 bun run dev
 */
import { execSync } from "node:child_process";
import { existsSync, readdirSync, copyFileSync, statSync } from "node:fs";
import { join } from "node:path";

const DB = join(process.cwd(), "db", "custom.db");
const MIN_SIZE = 100_000; // زیر ۱۰۰KB = قطعاً خالی/خراب

function log(msg: string) {
  console.log(`\x1b[36m[db-guard]\x1b[0m ${msg}`);
}

/** شمارش محصولات — فقط با sqlite خواندنی از طریق bun:sqlite */
function productCount(path: string): number {
  try {
    const { Database } = require("bun:sqlite");
    const db = new Database(path, { readonly: true });
    try {
      const row = db.query("SELECT COUNT(*) AS n FROM Product").get() as any;
      return row?.n ?? 0;
    } finally {
      db.close();
    }
  } catch {
    return -1; // جدول نیست / فایل خراب
  }
}

function isHealthy(path: string): boolean {
  if (!existsSync(path)) return false;
  if (statSync(path).size < MIN_SIZE) return false;
  return productCount(path) > 0;
}

/* ---------- منابع بازیابی به ترتیب اولویت ---------- */
function sources(): { label: string; restore: () => boolean }[] {
  return [
    {
      label: "git snapshot (آخرین کامیت db/custom.db)",
      restore: () => {
        try {
          const sha = execSync("git ls-tree HEAD db/custom.db", { encoding: "utf8" }).trim().split(/\s+/)[2];
          if (!sha) return false;
          if (Number(execSync(`git cat-file -s ${sha}`, { encoding: "utf8" }).trim()) < MIN_SIZE) return false;
          execSync(`git cat-file blob ${sha} > ${DB}`);
          return productCount(DB) > 0;
        } catch {
          return false;
        }
      },
    },
    {
      label: "backups/daily (جدیدترین)",
      restore: () => {
        try {
          const dir = join(process.cwd(), "backups", "daily");
          if (!existsSync(dir)) return false;
          const files = readdirSync(dir)
            .filter((f) => f.endsWith(".db"))
            .map((f) => ({ f, m: statSync(join(dir, f)).mtimeMs }))
            .sort((a, b) => b.m - a.m);
          for (const { f } of files) {
            const src = join(dir, f);
            if (statSync(src).size < MIN_SIZE) continue;
            copyFileSync(src, DB);
            if (productCount(DB) > 0) return true;
          }
          return false;
        } catch {
          return false;
        }
      },
    },
  ];
}

/* ---------- اجرای نگهبان ---------- */
function main() {
  if (process.env.SKIP_DB_GUARD === "1") {
    log("غیرفعال (SKIP_DB_GUARD=1)");
    return;
  }

  if (isHealthy(DB)) return; // همه‌چیز سالم — خروج سریع

  const wasEmpty = existsSync(DB);
  log(
    wasEmpty
      ? "⚠️  دیتابیس خالی/خراب شناسایی شد! در حال بازیابی خودکار…"
      : "⚠️  فایل دیتابیس وجود ندارد! در حال بازیابی خودکار…",
  );

  for (const s of sources()) {
    if (s.restore()) {
      log(`✅ بازیابی شد از: ${s.label}`);
      try {
        execSync("bunx prisma migrate deploy", { stdio: "ignore" });
        log("✅ schema از مسیر Migration ارتقا یافت (migrate deploy)");
      } catch {
        log("⚠️  ارتقای Migration ناموفق — دستی اجرا کنید: bun run db:migrate");
      }
      log(`محصولات: ${productCount(DB)} — سرور بالا می‌آید.`);
      return;
    }
  }

  if (!wasEmpty) {
    /* فایل نبود و منبعی هم نیست — بگذار prisma فایل تازه بسازد */
    log("منبع بازیابی‌ای پیدا نشد؛ دیتابیس جدید ساخته می‌شود.");
    return;
  }
  log(
    "❌ دیتابیس خالی است و هیچ منبع بازیابی سالمی (git snapshot / backup) پیدا نشد.\n" +
      "   اگر عمدی است: SKIP_DB_GUARD=1 bun run dev",
  );
}

main();
