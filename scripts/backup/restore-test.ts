/* ================================================================
   Phase 7.6 — تست بازیابی خودکار (Restore Test)

   «Backup بدون Restore Test تقریباً نصف Backup است.»

   این اسکریپت کل چرخه را در یک محیط ایزوله انجام می‌دهد:
     Backup (یا آخرین نسخه موجود)
       ↓
     Restore در محیط تمیز (Scratch — هرگز روی دیتابیس اصلی!)
       ↓
     Smoke Test (جدول‌ها، شمارش‌ها، ادمین، سازگاری مالی)
       ↓
     گزارش PASS/FAIL + پاکسازی

   اجرا:
     bun scripts/backup/restore-test.ts              → آخرین نسخهٔ daily
     bun scripts/backup/restore-test.ts <فایل>       → نسخهٔ مشخص

   SQLite: کپی به temp + bun:sqlite (بدون دست زدن به فایل اصلی)
   PG:     createdb digistore_restoretest + pg_restore + psql
   ================================================================ */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execFileSync } from "child_process";
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();

const url = process.env.DATABASE_URL || "";
const backupRoot = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");

/* ---------- پیدا کردن نسخهٔ پشتیبان ---------- */
let backupFile = process.argv[2];
if (!backupFile) {
  const order = ["daily", "weekly", "monthly", "adhoc"];
  outer: for (const k of order) {
    const dir = path.join(backupRoot, k);
    if (!fs.existsSync(dir)) continue;
    const files = fs.readdirSync(dir).filter((f) => f.startsWith("digistore-") && (f.endsWith(".db") || f.endsWith(".dump"))).sort();
    for (const f of files.reverse()) {
      backupFile = path.join(dir, f);
      break outer;
    }
  }
}
if (!backupFile || !fs.existsSync(backupFile)) {
  console.error("⛔ نسخه پشتیبانی پیدا نشد — اول اجرا کنید: bun scripts/backup/backup.ts");
  process.exit(1);
}
console.log(`📦 نسخهٔ تحت تست: ${backupFile}`);

/* ---------- صحت sha256 ---------- */
const sumFile = backupFile + ".sha256";
if (fs.existsSync(sumFile)) {
  const expected = fs.readFileSync(sumFile, "utf8").split(/\s+/)[0];
  const actual = crypto.createHash("sha256").update(fs.readFileSync(backupFile)).digest("hex");
  if (expected !== actual) {
    console.error("⛔ sha256 مطابقت ندارد — فایل پشتیبان خراب/دستکاری شده است!");
    process.exit(1);
  }
  console.log("🔐 sha256 مطابقت دارد ✓");
}

const checks: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  checks.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};

/* ================================================================
   SQLite — بازیابی به فایل تمیز + smoke test با bun:sqlite
   ================================================================ */
async function restoreTestSqlite() {
  const { Database } = await import("bun:sqlite");
  const scratch = path.join("/tmp", `digistore-restoretest-${Date.now()}.db`);
  // «بازیابی» = کپی بایت‌به‌بایت نسخهٔ پشتیبان (خروجی VACUUM INTO یک DB کامل است)
  fs.copyFileSync(backupFile!, scratch);
  const db = new Database(scratch, { readonly: true });
  try {
    // ۱) سلامت فایل بازیابی‌شده
    const integ = db.query("PRAGMA integrity_check;").get() as unknown;
    const integVal =
      typeof integ === "object" && integ !== null
        ? String((integ as Record<string, unknown>).integrity_check ?? Object.values(integ)[0])
        : String(integ);
    check("integrity_check بعد از Restore", integVal === "ok", integVal);

    // ۲) جدول‌های اصلی
    const tables = (
      db.query("SELECT name FROM sqlite_master WHERE type='table';").all() as { name: string }[]
    ).map((r) => r.name);
    for (const t of ["User", "Product", "Order", "OrderItem", "Payment", "WalletTransaction", "Coupon", "Setting"]) {
      check(`جدول ${t} موجود است`, tables.includes(t));
    }

    // ۳) شمارش‌ها و داده معنادار
    const count = (t: string) => (db.query(`SELECT COUNT(*) AS c FROM "${t}";`).get() as any).c;
    const users = count("User");
    const products = count("Product");
    const orders = count("Order");
    check("کاربران موجود", users > 0, `${users} کاربر`);
    check("محصولات موجود", products > 0, `${products} محصول`);
    check("سفارش‌های موجود", orders >= 0, `${orders} سفارش`);

    // ۴) ادمین وجود دارد و رمزش هش است (نه plaintext)
    const admins = db
      .query("SELECT phone, password FROM User WHERE role IN ('admin','super_admin') LIMIT 5;")
      .all() as { phone: string; password: string }[];
    check("حداقل یک ادمین", admins.length > 0, admins.map((a) => a.phone).join(", "));
    check("رمز ادمین هش argon2 است", admins.every((a) => a.password.startsWith("$argon2")), "الگوی $argon2");

    // ۵) سازگاری مالی: هر سفارش اقلام نرمال دارد یا اقلام JSON آرشیو
    const orphanItems = (
      db.query(
        'SELECT COUNT(*) AS c FROM OrderItem oi LEFT JOIN "Order" o ON o.id = oi.orderId WHERE o.id IS NULL;'
      ).get() as any
    ).c;
    check("هیچ قتم یتیم (OrderItem بدون سفارش)", orphanItems === 0, `${orphanItems} قلم`);

    // ۶) دفتر کل کیف پول: مانده = مجموع تراکنش‌ها
    const walletOk = (
      db.query(
        `SELECT COUNT(*) AS c FROM "User" u
         WHERE u.walletBalance <> COALESCE((SELECT SUM(amount) FROM WalletTransaction w WHERE w.userId = u.id), 0)`
      ).get() as any
    ).c;
    check("دفتر کل کیف پول با مانده سازگار است", walletOk === 0, `${walletOk} ناسازگار`);
  } finally {
    db.close();
    fs.rmSync(scratch, { force: true });
  }
}

/* ================================================================
   PostgreSQL — scratch database + pg_restore + psql
   ================================================================ */
function restoreTestPostgres(conn: URL) {
  const pgBin = process.env.PG_BIN_DIR || "";
  const psql = pgBin ? path.join(pgBin, "psql") : "psql";
  const pgRestore = pgBin ? path.join(pgBin, "pg_restore") : "pg_restore";
  const createdb = pgBin ? path.join(pgBin, "createdb") : "createdb";
  const dropdb = pgBin ? path.join(pgBin, "dropdb") : "dropdb";

  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    PGHOST: conn.hostname || "127.0.0.1",
    PGPORT: conn.port || "5432",
    PGUSER: decodeURIComponent(conn.username || "postgres"),
    ...(conn.password ? { PGPASSWORD: decodeURIComponent(conn.password) } : {}),
  };
  if (process.env.PG_LIB_DIR) {
    env.LD_LIBRARY_PATH = `${process.env.PG_LIB_DIR}:${env.LD_LIBRARY_PATH || ""}`;
  }
  const scratchDb = "digistore_restoretest";
  const sql = (q: string) =>
    execFileSync(psql, ["-d", scratchDb, "-tA", "-c", q], { env }).toString().trim();

  try {
    execFileSync(dropdb, ["--if-exists", scratchDb], { env, stdio: "ignore" });
    execFileSync(createdb, [scratchDb], { env, stdio: "ignore" });
    console.log("🗄  دیتابیس تمیز digistore_restoretest ساخته شد");

    execFileSync(pgRestore, ["--no-owner", "--no-privileges", "-d", scratchDb, backupFile!], { env });
    console.log("♻️  Restore انجام شد");

    for (const t of ['"User"', "Product", '"Order"', '"OrderItem"', "Payment", "WalletTransaction"]) {
      const c = sql(`SELECT COUNT(*) FROM ${t};`);
      check(`جدول ${t} بازیابی شد`, Number(c) >= 0, `${c} ردیف`);
    }
    const admins = sql(`SELECT COUNT(*) FROM "User" WHERE role IN ('admin','super_admin');`);
    check("حداقل یک ادمین", Number(admins) > 0, `${admins} ادمین`);
    const orphan = sql(
      `SELECT COUNT(*) FROM "OrderItem" oi LEFT JOIN "Order" o ON o.id = oi."orderId" WHERE o.id IS NULL;`
    );
    check("هیچ قتم یتیم", Number(orphan) === 0);
  } finally {
    try {
      execFileSync(dropdb, ["--if-exists", scratchDb], { env, stdio: "ignore" });
      console.log("🧹 دیتابیس تست پاکسازی شد");
    } catch {
      /* best-effort */
    }
  }
}

/* ---------- اجرا ---------- */
console.log("\n═══ Restore Test ═══");
try {
  if (url.startsWith("file:")) await restoreTestSqlite();
  else if (url.startsWith("postgres")) restoreTestPostgres(new URL(url));
  else {
    console.error("⛔ DATABASE_URL پشتیبانی نمی‌شود");
    process.exit(1);
  }
} catch (e: any) {
  check("اجرای کامل Restore بدون خطا", false, e?.message || String(e));
}

const failed = checks.filter((c) => !c.ok);
console.log("\n═══ نتیجه ═══");
console.log(
  failed.length === 0
    ? `✅ PASS — ${checks.length}/${checks.length} بررسی سبز (این نسخه پشتیبان قابل اعتماد است)`
    : `⛔ FAIL — ${failed.length}/${checks.length} بررسی قرمز: ${failed.map((f) => f.name).join(" | ")}`
);
process.exit(failed.length ? 1 : 0);
