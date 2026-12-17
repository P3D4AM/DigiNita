/* ================================================================
   Phase 7.6 / فاز ۳ — نسخه پشتیبان دیجی‌استور
   (دیتابیس + فایل‌های رسانه + Manifest کامل)

   اجرا:
     bun scripts/backup/backup.ts                → daily
     bun scripts/backup/backup.ts daily          → نگهداری ۷ نسخه
     bun scripts/backup/backup.ts weekly         → نگهداری ۴ نسخه
     bun scripts/backup/backup.ts monthly        → نگهداری ۱۲ نسخه
     bun scripts/backup/backup.ts adhoc          → بدون حذف

   هر نسخه شامل:
     • دیتابیس:
         - SQLite (file:...)  → VACUUM INTO (کپی تراکنشیِ سازگار حتی
           وسط نوشتن اپ — وضعیت WAL هم به‌طور خودکار حل می‌شود؛
           خروجی یک DB کامل و مستقل است)
         - PostgreSQL         → pg_dump -Fc (فرمت custom فشرده)
       + integrity_check روی «خود فایل خروجی» (SQLite)
     • رسانه‌ها (public/uploads) → tar.gz + sha256
       (برای بازسازی کامل سایت الزامی است)
     • meta.json: زمان، حجم، sha256، نسخه Schema (آخرین Migration
       اعمال‌شده)، نسخه اپ، شمارش رکوردهای کلیدی، فهرست «نام»
       متغیرهای Secret لازم برای Restore (بدون هیچ مقدار محرمانه!)

   ⛔ Secret ها (JWT_SECRET/ENCRYPTION_KEY/…) هرگز در Backup قرار
   نمی‌گیرند — سیاست و نحوه نگهداری آن‌ها در docs/BACKUP.md آمده است.
   ================================================================ */
import fs from "fs";
import path from "path";
import crypto from "crypto";
import { execFileSync } from "child_process";
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();

const RETENTION: Record<string, number> = {
  daily: 7,
  weekly: 4,
  monthly: 12,
  adhoc: Infinity,
};

const kind = (process.argv[2] || "daily").toLowerCase();
if (!(kind in RETENTION)) {
  console.error(`نوع نامعتبر: ${kind} — مجاز: ${Object.keys(RETENTION).join(" | ")}`);
  process.exit(1);
}

const url = process.env.DATABASE_URL || "";
if (!url) {
  console.error("⛔ DATABASE_URL تنظیم نشده است");
  process.exit(1);
}

const appVersion = (() => {
  try {
    return JSON.parse(fs.readFileSync("package.json", "utf8")).version || null;
  } catch {
    return null;
  }
})();

const stamp = new Date().toISOString().replace(/[:T.]/g, "-").slice(0, 19);
const backupRoot = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
const kindDir = path.join(backupRoot, kind);
fs.mkdirSync(kindDir, { recursive: true });

function sha256(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/* نام متغیرهای Secret که برای Restore کامل لازم‌اند (فقط نام — نه مقدار) */
const REQUIRED_SECRETS = [
  ...new Set([
    "JWT_SECRET",
    "WS_INTERNAL_SECRET",
    "ENCRYPTION_KEY",
    ...(fs.existsSync(".env")
      ? Object.keys(
          Object.fromEntries(
            fs
              .readFileSync(".env", "utf8")
              .split(/\r?\n/)
              .map((l) => l.trim())
              .filter((l) => l && !l.startsWith("#") && l.includes("="))
              .map((l) => [l.slice(0, l.indexOf("=")).trim(), true]),
          ),
        ).filter((k) => /(_KEY|SECRET|PASSWORD|PASS$|API_KEY)/.test(k))
      : []),
  ]),
];

/* ---------- نسخه Schema: آخرین Migration اعمال‌شده ---------- */
async function schemaVersionSqlite(dbPath: string): Promise<string | null> {
  const { Database } = await import("bun:sqlite");
  const db = new Database(dbPath, { readonly: true });
  try {
    const row = db
      .query(
        "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1",
      )
      .get() as { migration_name: string } | null;
    return row?.migration_name ?? null;
  } catch {
    return null; /* جدول _prisma_migrations نیست (LEGACY) */
  } finally {
    db.close();
  }
}

function schemaVersionPostgres(conn: URL): string | null {
  const pgBin = process.env.PG_BIN_DIR || "";
  const psql = process.env.PG_PSQL_BIN || (pgBin ? path.join(pgBin, "psql") : "psql");
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    PGHOST: conn.hostname || "127.0.0.1",
    PGPORT: conn.port || "5432",
    PGUSER: decodeURIComponent(conn.username || "postgres"),
    PGDATABASE: decodeURIComponent(conn.pathname.replace(/^\//, "")),
    ...(conn.password ? { PGPASSWORD: decodeURIComponent(conn.password) } : {}),
  };
  if (process.env.PG_LIB_DIR) {
    env.LD_LIBRARY_PATH = `${process.env.PG_LIB_DIR}:${env.LD_LIBRARY_PATH || ""}`;
  }
  try {
    return (
      execFileSync(
        psql,
        [
          "-tA",
          "-c",
          "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name DESC LIMIT 1;",
        ],
        { env, timeout: 60_000 },
      )
        .toString()
        .trim() || null
    );
  } catch {
    return null;
  }
}

/* شمارش رکوردهای کلیدی در PostgreSQL (برای راستی‌آزمایی Restore) */
function countsPostgres(conn: URL): Record<string, number> {
  const pgBin = process.env.PG_BIN_DIR || "";
  const psql = process.env.PG_PSQL_BIN || (pgBin ? path.join(pgBin, "psql") : "psql");
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    PGHOST: conn.hostname || "127.0.0.1",
    PGPORT: conn.port || "5432",
    PGUSER: decodeURIComponent(conn.username || "postgres"),
    PGDATABASE: decodeURIComponent(conn.pathname.replace(/^\//, "")),
    ...(conn.password ? { PGPASSWORD: decodeURIComponent(conn.password) } : {}),
  };
  if (process.env.PG_LIB_DIR) {
    env.LD_LIBRARY_PATH = `${process.env.PG_LIB_DIR}:${env.LD_LIBRARY_PATH || ""}`;
  }
  const out: Record<string, number> = {};
  for (const t of ["User", "Product", "Order", "OrderItem", "Payment", "Refund", "WalletTransaction"]) {
    try {
      out[t] = Number(
        execFileSync(psql, ["-tA", "-c", `SELECT COUNT(*) FROM "${t}";`], {
          env,
          timeout: 60_000,
        })
          .toString()
          .trim() || "-1",
      );
    } catch {
      out[t] = -1;
    }
  }
  return out;
}

/* ---------- شمارش رکوردهای کلیدی (برای راستی‌آزمایی Restore) ---------- */
async function countsSqlite(dbPath: string): Promise<Record<string, number>> {
  const { Database } = await import("bun:sqlite");
  const db = new Database(dbPath, { readonly: true });
  const out: Record<string, number> = {};
  try {
    for (const t of ["User", "Product", "Order", "OrderItem", "Payment", "Refund", "WalletTransaction"]) {
      try {
        out[t] = (db.query(`SELECT COUNT(*) AS c FROM "${t}";`).get() as any).c;
      } catch {
        out[t] = -1;
      }
    }
  } finally {
    db.close();
  }
  return out;
}

/* ---------- پاکسازی طبق سیاست نگهداری (قدیمی‌ها حذف) ---------- */
function applyRetention(): number {
  const keep = RETENTION[kind];
  if (!Number.isFinite(keep)) return 0;
  const files = fs
    .readdirSync(kindDir)
    .filter(
      (f) =>
        f.startsWith("digistore-") && (f.endsWith(".dump") || f.endsWith(".db")),
    )
    .sort(); // نام‌ها timestamp دارند → ترتیب زمانی
  let removed = 0;
  for (const f of files.slice(0, Math.max(0, files.length - keep))) {
    for (const suffix of ["", ".sha256", ".meta.json"]) {
      fs.rmSync(path.join(kindDir, f + suffix), { force: true });
    }
    removed++;
  }
  /* فایل‌های رسانه (digistore-media-<همان stamp>.tar.gz) هم به همان نسخه متصل‌اند:
     نام‌شان timestamp یکسان دارد؛ اگر DB متناظر حذف شد، آن‌ها هم حذف شوند */
  const mediaFiles = fs
    .readdirSync(kindDir)
    .filter((f) => f.startsWith("digistore-media-") && f.endsWith(".tar.gz"))
    .sort();
  for (const m of mediaFiles.slice(0, Math.max(0, mediaFiles.length - keep))) {
    for (const suffix of ["", ".sha256"]) {
      fs.rmSync(path.join(kindDir, m + suffix), { force: true });
    }
  }
  return removed;
}

/* ---------- SQLite: VACUUM INTO + integrity_check روی «خروجی» ---------- */
async function backupSqlite(dbPath: string): Promise<string> {
  const { Database } = await import("bun:sqlite");
  const out = path.join(kindDir, `digistore-${stamp}.db`);
  if (fs.existsSync(out)) fs.rmSync(out);
  const sqlite = new Database(dbPath, { readonly: true });
  try {
    sqlite.exec("VACUUM INTO '" + out.replace(/'/g, "''") + "'");
  } finally {
    sqlite.close();
  }
  /* تست سلامت خود فایل پشتیبان (نه فقط فایل مبدا) */
  const check = new Database(out, { readonly: true });
  try {
    const res = check.query("PRAGMA integrity_check;").get() as unknown;
    const val =
      typeof res === "object" && res !== null
        ? String((res as Record<string, unknown>).integrity_check ?? Object.values(res)[0])
        : String(res);
    if (val !== "ok") throw new Error(`integrity_check روی فایل پشتیبان ناموفق بود: ${val}`);
  } finally {
    check.close();
  }
  return out;
}

/* ---------- PostgreSQL: pg_dump -Fc ---------- */
function backupPostgres(conn: URL): string {
  const out = path.join(kindDir, `digistore-${stamp}.dump`);
  const pgDumpBin = process.env.PG_DUMP_BIN || (process.env.PG_BIN_DIR ? path.join(process.env.PG_BIN_DIR, "pg_dump") : "pg_dump");
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
    PGHOST: conn.hostname || "127.0.0.1",
    PGPORT: conn.port || "5432",
    PGUSER: decodeURIComponent(conn.username || "postgres"),
    PGDATABASE: decodeURIComponent(conn.pathname.replace(/^\//, "")),
    ...(conn.password ? { PGPASSWORD: decodeURIComponent(conn.password) } : {}),
  };
  if (process.env.PG_LIB_DIR) {
    env.LD_LIBRARY_PATH = `${process.env.PG_LIB_DIR}:${env.LD_LIBRARY_PATH || ""}`;
  }
  const buf = execFileSync(pgDumpBin, ["-Fc"], { env });
  fs.writeFileSync(out, buf);
  if (!fs.existsSync(out) || fs.statSync(out).size < 1024) {
    throw new Error("خروجی pg_dump خیلی کوچک/خالی است");
  }
  /* اعتبارسنجی ساختار فایل پشتیبان */
  const pgRestoreBin =
    process.env.PG_RESTORE_BIN ||
    (process.env.PG_BIN_DIR ? path.join(process.env.PG_BIN_DIR, "pg_restore") : "pg_restore");
  try {
    execFileSync(pgRestoreBin, ["--list", out], { env, stdio: "pipe", timeout: 60_000 });
  } catch {
    throw new Error("فایل pg_dump قابل خواندن نیست (pg_restore --list ناموفق)");
  }
  return out;
}

/* ---------- رسانه‌ها: tar.gz از public/uploads ---------- */
function backupMedia(): { file: string; files: number } | null {
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  if (!fs.existsSync(uploadsDir)) return null;
  const entries = fs.readdirSync(uploadsDir);
  if (entries.length === 0) return null;
  const out = path.join(kindDir, `digistore-media-${stamp}.tar.gz`);
  execFileSync("tar", ["-czf", out, "-C", path.dirname(uploadsDir), "uploads"], {
    timeout: 10 * 60_000,
  });
  if (fs.statSync(out).size <= 0) return null;
  const files = execFileSync("tar", ["-tzf", out], { encoding: "utf8" })
    .split("\n")
    .filter((l) => l.trim() !== "" && !l.endsWith("/")).length;
  return { file: out, files };
}

/* ---------- اجرا ---------- */
const started = Date.now();
let outFile: string;
let backend: string;
let schemaVersion: string | null = null;
let counts: Record<string, number> = {};

if (url.startsWith("file:")) {
  backend = "sqlite";
  const dbPath = url.replace("file:", "");
  if (!fs.existsSync(dbPath)) {
    console.error(`⛔ فایل دیتابیس پیدا نشد: ${dbPath}`);
    process.exit(1);
  }
  outFile = await backupSqlite(dbPath);
  schemaVersion = await schemaVersionSqlite(dbPath);
  counts = await countsSqlite(dbPath);
} else if (url.startsWith("postgresql://") || url.startsWith("postgres://")) {
  backend = "postgresql";
  const conn = new URL(url);
  outFile = backupPostgres(conn);
  schemaVersion = schemaVersionPostgres(conn);
  counts = countsPostgres(conn);
} else {
  console.error(`⛔ DATABASE_URL پشتیبانی نمی‌شود: ${url.slice(0, 20)}...`);
  process.exit(1);
}

/* رسانه‌ها — بخشی از همان نسخه پشتیبان */
let mediaFile: string | null = null;
let mediaFiles = 0;
try {
  const m = backupMedia();
  if (m) {
    mediaFile = m.file;
    mediaFiles = m.files;
  }
} catch (e: any) {
  console.error(`⛔ تهیه Backup رسانه‌ها ناموفق بود: ${e?.message || e}`);
  process.exit(1);
}

const size = fs.statSync(outFile).size;
const sum = sha256(outFile);
fs.writeFileSync(outFile + ".sha256", `${sum}  ${path.basename(outFile)}\n`);

let mediaSum: string | null = null;
if (mediaFile) {
  mediaSum = sha256(mediaFile);
  fs.writeFileSync(mediaFile + ".sha256", `${mediaSum}  ${path.basename(mediaFile)}\n`);
}

fs.writeFileSync(
  outFile + ".meta.json",
  JSON.stringify(
    {
      kind,
      backend,
      appVersion,
      schemaVersion, // آخرین Migration اعمال‌شده (ردیابی سازگاری)
      size,
      sha256: sum,
      mediaFile: mediaFile ? path.basename(mediaFile) : null,
      mediaSha256: mediaSum,
      mediaFiles,
      counts,
      requiredSecrets: REQUIRED_SECRETS, // فقط نام‌ها — مقادیر هرگز ذخیره نمی‌شوند
      createdAt: new Date().toISOString(),
      source: url.replace(/:[^:@/]*@/, ":***@"),
    },
    null,
    2,
  ),
);

const removed = applyRetention();
console.log(`✅ نسخه پشتیبان ${kind} ساخته شد`);
console.log(`   فایل:            ${outFile}`);
console.log(`   حجم:             ${(size / 1024 / 1024).toFixed(2)} MB`);
console.log(`   sha256:           ${sum.slice(0, 16)}…`);
console.log(`   نسخه Schema:     ${schemaVersion ?? "بدون تاریخچه Migration (LEGACY)"}`);
if (mediaFile) {
  console.log(`   رسانه‌ها:         ${path.basename(mediaFile)} (${(fs.statSync(mediaFile).size / 1024).toFixed(0)} KB)`);
} else {
  console.log(`   رسانه‌ها:         public/uploads خالی است — فایل رسانه در این نسخه نیست`);
}
console.log(`   کلیدهای Restore:  ${REQUIRED_SECRETS.join(", ")} (مقادیر جداگانه نگهداری شوند — docs/BACKUP.md)`);
console.log(`   مدت:              ${Date.now() - started} ms`);
if (removed > 0) console.log(`   چرخش:            ${removed} نسخه قدیمی‌تر حذف شد (نگهداری ${RETENTION[kind]})`);
