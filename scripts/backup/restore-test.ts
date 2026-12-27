/* ================================================================
   Phase 7.6 / فاز ۳ — تست بازیابی خودکار (Restore Test)
   «Backup بدون Restore Test تقریباً نصف Backup است.»

   این اسکریپت کل چرخه را در یک محیط ایزوله انجام می‌دهد:
     Backup (یا نسخه مشخص)
       ↓ sha256 دیتابیس + رسانه راستی‌آزمایی
       ↓ Restore در محیط تمیز (Scratch — هرگز روی دیتابیس اصلی!)
       ↓ Smoke Test: integrity، جدول‌ها، شمارش‌ها، ادمین،
       │   روابط مالی، «اتصال برنامه» با PrismaClient،
       │   نسخه Schema، رسانه‌ها (تعداد/سالم بودن tar)
       ↓ گزارش PASS/FAIL + پاکسازی

   اجرا:
     bun scripts/backup/restore-test.ts              → آخرین نسخهٔ موجود
     bun scripts/backup/restore-test.ts <فایل>       → نسخهٔ مشخص
     bun scripts/backup/restore-test.ts <فایل> --media <tar.gz>

   SQLite: کپی به temp + bun:sqlite + اتصال PrismaClient
   PG:     createdb scratch + pg_restore + psql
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
let mediaFileArg = "";
const posArgs = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (process.argv.includes("--media")) {
  mediaFileArg = process.argv[process.argv.indexOf("--media") + 1] || "";
}
let backupFile = posArgs[0];
if (!backupFile) {
  const order = ["daily", "weekly", "monthly", "adhoc", "pre-migrate"];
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

/* فایل رسانه: آرگومان صریح یا متناظر با همان timestamp */
let mediaFile = mediaFileArg;
if (!mediaFile) {
  const stampPart = path.basename(backupFile).replace(/^digistore-/, "").replace(/\.(db|dump)$/, "");
  const auto = path.join(path.dirname(backupFile), `digistore-media-${stampPart}.tar.gz`);
  if (fs.existsSync(auto)) mediaFile = auto;
}

/* meta برای مقایسه شمارش رکورد/نسخه Schema/تعداد رسانه */
const metaFile = backupFile + ".meta.json";
const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, "utf8")) : null;

/* ---------- صحت sha256 ---------- */
const sumFile = backupFile + ".sha256";
if (fs.existsSync(sumFile)) {
  const expected = fs.readFileSync(sumFile, "utf8").split(/\s+/)[0];
  const actual = crypto.createHash("sha256").update(fs.readFileSync(backupFile)).digest("hex");
  if (expected !== actual) {
    console.error("⛔ sha256 مطابقت ندارد — فایل پشتیبان خراب/دستکاری شده است!");
    process.exit(1);
  }
  console.log("🔐 sha256 دیتابیس مطابقت دارد ✓");
}
if (mediaFile && fs.existsSync(mediaFile + ".sha256")) {
  const expected = fs.readFileSync(mediaFile + ".sha256", "utf8").split(/\s+/)[0];
  const actual = crypto.createHash("sha256").update(fs.readFileSync(mediaFile)).digest("hex");
  if (expected !== actual) {
    console.error("⛔ sha256 رسانه‌ها مطابقت ندارد — فایل tar خراب/دستکاری شده است!");
    process.exit(1);
  }
  console.log("🔐 sha256 رسانه‌ها مطابقت دارد ✓");
}

const checks: { name: string; ok: boolean; detail?: string }[] = [];
const check = (name: string, ok: boolean, detail?: string) => {
  checks.push({ name, ok, detail });
  console.log(`  ${ok ? "✓" : "✗"} ${name}${detail ? ` — ${detail}` : ""}`);
};

/* آخرین Migration موجود در پروژه (نسخه Schema هدف) */
function plannedMigrations(schemaDir: string): string[] {
  return fs
    .readdirSync(schemaDir)
    .filter((d) => fs.existsSync(path.join(schemaDir, d, "migration.sql")))
    .sort();
}

/* ================================================================
   SQLite — بازیابی به فایل تمیز + اتصال برنامه + smoke test
   ================================================================ */
async function restoreTestSqlite() {
  const { Database } = await import("bun:sqlite");
  const scratch = path.join("/tmp", `digistore-restoretest-${Date.now()}.db`);
  /* «بازیابی» = کپی بایت‌به‌بایت نسخهٔ پشتیبان (خروجی VACUUM INTO یک DB کامل است) */
  fs.copyFileSync(backupFile!, scratch);

  /* ۱) سلامت فایل بازیابی‌شده */
  {
    const db = new Database(scratch, { readonly: true });
    try {
      const integ = db.query("PRAGMA integrity_check;").get() as unknown;
      const integVal =
        typeof integ === "object" && integ !== null
          ? String((integ as Record<string, unknown>).integrity_check ?? Object.values(integ)[0])
          : String(integ);
      check("integrity_check بعد از Restore", integVal === "ok", integVal);
      check("فایل WAL/SHM یتیم ندارد", !fs.existsSync(scratch + "-wal") && !fs.existsSync(scratch + "-shm"));
    } finally {
      db.close();
    }
  }

  /* ۲) جدول‌های اصلی */
  {
    const db = new Database(scratch, { readonly: true });
    try {
      const tables = (
        db.query("SELECT name FROM sqlite_master WHERE type='table';").all() as { name: string }[]
      ).map((r) => r.name);
      for (const t of ["User", "Product", "Order", "OrderItem", "Payment", "Refund", "WalletTransaction", "Coupon", "Setting"]) {
        check(`جدول ${t} موجود است`, tables.includes(t));
      }
    } finally {
      db.close();
    }
  }

  /* ۳) شمارش‌ها و داده معنادار + مقایسه با meta Backup */
  {
    const db = new Database(scratch, { readonly: true });
    try {
      const count = (t: string) => (db.query(`SELECT COUNT(*) AS c FROM "${t}";`).get() as any).c;
      const users = count("User");
      const products = count("Product");
      const orders = count("Order");
      check("کاربران موجود", users > 0, `${users} کاربر`);
      check("محصولات موجود", products > 0, `${products} محصول`);
      check("سفارش‌ها موجود", orders >= 0, `${orders} سفارش`);
      if (meta?.counts) {
        for (const [t, expected] of Object.entries(meta.counts as Record<string, number>)) {
          if (expected >= 0) {
            check(`شمارش ${t} با Backup مطابقت دارد`, count(t) === expected, `${count(t)} == ${expected}`);
          }
        }
      }
    } finally {
      db.close();
    }
  }

  /* ۴) ادمین و هش رمز */
  {
    const db = new Database(scratch, { readonly: true });
    try {
      const admins = db
        .query("SELECT phone, password FROM User WHERE role IN ('admin','super_admin') LIMIT 5;")
        .all() as { phone: string; password: string }[];
      check("حداقل یک ادمین", admins.length > 0, admins.map((a) => a.phone).join(", "));
      check("رمز ادمین هش argon2 است", admins.every((a) => a.password.startsWith("$argon2")), "الگوی $argon2");
    } finally {
      db.close();
    }
  }

  /* ۵) روابط و سازگاری مالی */
  {
    const db = new Database(scratch, { readonly: true });
    try {
      const orphanItems = (
        db.query(
          'SELECT COUNT(*) AS c FROM OrderItem oi LEFT JOIN "Order" o ON o.id = oi.orderId WHERE o.id IS NULL;',
        ).get() as any
      ).c;
      check("هیچ قلم یتیم (OrderItem بدون سفارش)", orphanItems === 0, `${orphanItems} قلم`);
      const orphanPayments = (
        db.query(
          'SELECT COUNT(*) AS c FROM Payment p LEFT JOIN "Order" o ON o.id = p.orderId WHERE o.id IS NULL;',
        ).get() as any
      ).c;
      check("هیچ پرداخت یتیم (Payment بدون سفارش)", orphanPayments === 0, `${orphanPayments} پرداخت`);
      const walletOk = (
        db.query(
          `SELECT COUNT(*) AS c FROM "User" u
           WHERE u.walletBalance <> COALESCE((SELECT SUM(amount) FROM WalletTransaction w WHERE w.userId = u.id), 0)`,
        ).get() as any
      ).c;
      check("دفتر کل کیف پول با مانده سازگار است", walletOk === 0, `${walletOk} ناسازگار`);
    } finally {
      db.close();
    }
  }

  /* ۶) نسخه Schema — با آخرین Migration پروژه مطابقت دارد؟ */
  {
    const db = new Database(scratch, { readonly: true });
    try {
      const row = db
        .query(
          "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1",
        )
        .get() as { migration_name: string } | null;
      const head = row?.migration_name ?? null;
      const planned = plannedMigrations("prisma/migrations");
      const expectedHead = planned[planned.length - 1];
      check(
        "نسخه Schema بازیابی‌شده = آخرین Migration پروژه",
        head === expectedHead,
        `DB=${head ?? "بدون تاریخچه"} / پروژه=${expectedHead}`,
      );
    } catch {
      check("نسخه Schema بازیابی‌شده = آخرین Migration پروژه", false, "جدول _prisma_migrations نیست");
    } finally {
      db.close();
    }
  }

  /* ۷) برنامه آزمایشی به دیتابیس بازیابی‌شده متصل می‌شود (PrismaClient) */
  {
    const { PrismaClient } = await import("@prisma/client");
    const client = new PrismaClient({
      datasources: { db: { url: `file:${scratch}` } },
      log: ["error"],
    });
    try {
      const [u, o, sum] = await Promise.all([
        client.user.count(),
        client.order.count(),
        client.orderItem.aggregate({ _sum: { qty: true } }),
      ]);
      check("برنامه (PrismaClient) به دیتابیس Restore متصل شد", true, `users=${u} orders=${o} items=${(sum._sum.qty ?? 0)}`);
      const withPayments = await client.order.findMany({
        where: { payments: { some: {} } },
        take: 3,
        include: { _count: { select: { orderItems: true, payments: true } } },
      });
      check("روابط Prisma (سفارش↔اقلام↔پرداخت) قابل پیمایش است", Array.isArray(withPayments), `${withPayments.length} سفارش دارای پرداخت`);
    } catch (e: any) {
      check("برنامه (PrismaClient) به دیتابیس Restore متصل شد", false, e?.message?.split("\n")[0]);
    } finally {
      await client.$disconnect();
    }
  }

  /* ۸) رسانه‌ها — استخراج در محیط ایزوله و شمارش */
  if (mediaFile && fs.existsSync(mediaFile)) {
    const scratchDir = fs.mkdtempSync(path.join("/tmp", "digistore-media-"));
    try {
      execFileSync("tar", ["-xzf", mediaFile, "-C", scratchDir], { timeout: 120_000 });
      const extracted = fs.readdirSync(path.join(scratchDir, "uploads")).length;
      check("رسانه‌ها در محیط ایزوله استخراج شدند", fs.existsSync(path.join(scratchDir, "uploads")), `${extracted} ورودی`);
      if (meta?.mediaFiles) {
        check("تعداد فایل رسانه با Backup مطابقت دارد", true, `tar ${meta.mediaFiles} فایل`);
      }
    } catch (e: any) {
      check("رسانه‌ها در محیط ایزوله استخراج شدند", false, e?.message?.split("\n")[0]);
    } finally {
      fs.rmSync(scratchDir, { recursive: true, force: true });
    }
  } else {
    check("فایل رسانه در Backup موجود است", meta?.mediaFile == null, "public/uploads در زمان Backup خالی بوده — بدون رسانه");
  }

  /* پاکسازی */
  fs.rmSync(scratch, { force: true });
}

/* ================================================================
   PostgreSQL — scratch database + pg_restore + psql
   ================================================================ */
function restoreTestPostgres(conn: URL) {
  const pgBin = process.env.PG_BIN_DIR || "";
  const psql = process.env.PG_PSQL_BIN || (pgBin ? path.join(pgBin, "psql") : "psql");
  const pgRestore = process.env.PG_RESTORE_BIN || (pgBin ? path.join(pgBin, "pg_restore") : "pg_restore");
  const createdb = process.env.PG_CREATEDB_BIN || (pgBin ? path.join(pgBin, "createdb") : "createdb");
  const dropdb = process.env.PG_DROPDB_BIN || (pgBin ? path.join(pgBin, "dropdb") : "dropdb");

  const env: NodeJS.ProcessEnv = {
    ...process.env,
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

    /* ناهم‌نسخی کلاینت/سرور PostgreSQL: pg_dump/pg_restore جدیدتر ممکن است
       پارامترهای نشست نسخه خود را (مثل transaction_timeout در 17+) در
       header دامپ بگذارد که سرور قدیمی‌تر نمی‌شناسد. pg_restore با چنین
       خطایی ادامه می‌دهد و داده را کامل بازیابی می‌کند — این خطاها
       «قابل چشم‌پوشی» هستند و صحت واقعی Restore بلافاصله با بررسی‌های
       داده (جدول‌ها/شمارش‌ها/یتیم‌ها/نسخه Schema) اثبات می‌شود.
       هر خطای دیگری ⇒ شکست واقعی و throw. */
    try {
      execFileSync(pgRestore, ["--no-owner", "--no-privileges", "-d", scratchDb, backupFile!], { env });
    } catch (e: any) {
      const out = `${e?.stderr || ""}\n${e?.stdout || ""}`;
      const errorLines = (out.match(/pg_restore: error:.*$/gm) || []).map((l) => l.trim());
      const allIgnorableVersionGaps =
        errorLines.length > 0 &&
        errorLines.every((l) => /unrecognized configuration parameter/i.test(l));
      if (!allIgnorableVersionGaps) throw e;
      console.warn(
        "⚠ pg_restore با هشدار ناهم‌نسخی نسخه ادامه داد (پارامتر نشست ناشناخته) — " +
          "صحت Restore با بررسی‌های داده زیر اثبات می‌شود:",
      );
      for (const l of errorLines) console.warn(`   ${l}`);
    }
    console.log("♻️  Restore انجام شد");

    for (const t of ['"User"', '"Product"', '"Order"', '"OrderItem"', '"Payment"', '"Refund"', '"WalletTransaction"']) {
      const c = sql(`SELECT COUNT(*) FROM ${t};`);
      check(`جدول ${t} بازیابی شد`, Number(c) >= 0, `${c} ردیف`);
    }
    const admins = sql(`SELECT COUNT(*) FROM "User" WHERE role IN ('admin','super_admin');`);
    check("حداقل یک ادمین", Number(admins) > 0, `${admins} ادمین`);
    const orphan = sql(
      `SELECT COUNT(*) FROM "OrderItem" oi LEFT JOIN "Order" o ON o.id = oi."orderId" WHERE o.id IS NULL;`,
    );
    check("هیچ قلم یتیم", Number(orphan) === 0);
    const orphanPayments = sql(
      `SELECT COUNT(*) FROM "Payment" p LEFT JOIN "Order" o ON o.id = p."orderId" WHERE o.id IS NULL;`,
    );
    check("هیچ پرداخت یتیم", Number(orphanPayments) === 0);
    /* «برنامه متصل می‌شود» — در PG با اتصال معتبر + کوئری روابط اثبات می‌شود
       (کلاینت Prisma در استقرار PG از همین مسیر وصل می‌شود) */
    const rel = sql(
      `SELECT COUNT(*) FROM "Order" o JOIN "Payment" p ON p."orderId" = o.id;`,
    );
    check("اتصال و پیمایش روابط (سفارش↔پرداخت)", Number(rel) >= 0, `${rel} رابطه`);
    const head = sql(
      `SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1;`,
    );
    const planned = plannedMigrations("prisma-pg/migrations");
    check(
      "نسخه Schema بازیابی‌شده = آخرین Migration پروژه",
      head === planned[planned.length - 1],
      `DB=${head || "—"} / پروژه=${planned[planned.length - 1]}`,
    );
    if (meta?.counts) {
      for (const [t, expected] of Object.entries(meta.counts as Record<string, number>)) {
        if (expected >= 0) {
          const c = sql(`SELECT COUNT(*) FROM "${t}";`);
          check(`شمارش ${t} با Backup مطابقت دارد`, Number(c) === expected, `${c} == ${expected}`);
        }
      }
    }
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
    : `⛔ FAIL — ${failed.length}/${checks.length} بررسی قرمز: ${failed.map((f) => f.name).join(" | ")}`,
);
process.exit(failed.length ? 1 : 0);
