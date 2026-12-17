/* ================================================================
   Phase 7.6 — نسخه پشتیبان دیتابیس دیجی‌استور

   اجرا:
     bun scripts/backup/backup.ts                → daily
     bun scripts/backup/backup.ts daily          → نگهداری ۷ نسخه
     bun scripts/backup/backup.ts weekly         → نگهداری ۴ نسخه
     bun scripts/backup/backup.ts monthly        → نگهداری ۱۲ نسخه
     bun scripts/backup/backup.ts adhoc          → بدون حذف

   دو backend:
     • SQLite (file:...)   → VACUUM INTO (کپی تراکنشی و سازگار، حتی وسط نوشتن)
     • PostgreSQL          → pg_dump -Fc (فرمت custom فشرده)

   هر نسخه: فایل + sha256 + فایل meta (حجم/زمان/نوع)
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

const stamp = new Date().toISOString().replace(/[:T.]/g, "-").slice(0, 19);
const backupRoot = process.env.BACKUP_DIR || path.join(process.cwd(), "backups");
const kindDir = path.join(backupRoot, kind);
fs.mkdirSync(kindDir, { recursive: true });

function sha256(file: string): string {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

/* ---------- پاکسازی طبق سیاست نگهداری (قدیمی‌ها حذف) ---------- */
function applyRetention(): number {
  const keep = RETENTION[kind];
  if (!Number.isFinite(keep)) return 0;
  const files = fs
    .readdirSync(kindDir)
    .filter((f) => f.startsWith("digistore-") && (f.endsWith(".dump") || f.endsWith(".db")))
    .sort(); // نام‌ها timestamp دارند → ترتیب زمانی
  let removed = 0;
  for (const f of files.slice(0, Math.max(0, files.length - keep))) {
    for (const suffix of ["", ".sha256", ".meta.json"]) {
      fs.rmSync(path.join(kindDir, f + suffix), { force: true });
    }
    removed++;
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
  // تست سلامت خود فایل پشتیبان (نه فقط فایل مبدا)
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
  const pgDumpBin = process.env.PG_DUMP_BIN || "pg_dump";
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
  const buf = execFileSync(pgDumpBin, ["-Fc", "-d", conn.pathname.replace(/^\//, "")], { env });
  fs.writeFileSync(out, buf);
  if (!fs.existsSync(out) || fs.statSync(out).size < 1024) {
    throw new Error("خروجی pg_dump خیلی کوچک/خالی است");
  }
  return out;
}

/* ---------- اجرا ---------- */
const started = Date.now();
let outFile: string;
let backend: string;
if (url.startsWith("file:")) {
  backend = "sqlite";
  const dbPath = url.replace("file:", "");
  if (!fs.existsSync(dbPath)) {
    console.error(`⛔ فایل دیتابیس پیدا نشد: ${dbPath}`);
    process.exit(1);
  }
  outFile = await backupSqlite(dbPath);
} else if (url.startsWith("postgresql://") || url.startsWith("postgres://")) {
  backend = "postgresql";
  outFile = backupPostgres(new URL(url));
} else {
  console.error(`⛔ DATABASE_URL پشتیبانی نمی‌شود: ${url.slice(0, 20)}...`);
  process.exit(1);
}

const size = fs.statSync(outFile).size;
const sum = sha256(outFile);
fs.writeFileSync(outFile + ".sha256", `${sum}  ${path.basename(outFile)}\n`);
fs.writeFileSync(
  outFile + ".meta.json",
  JSON.stringify(
    {
      kind,
      backend,
      size,
      sha256: sum,
      createdAt: new Date().toISOString(),
      source: url.replace(/:[^:@/]*@/, ":***@"),
    },
    null,
    2
  )
);

const removed = applyRetention();
console.log(`✅ نسخه پشتیبان ${kind} ساخته شد`);
console.log(`   فایل:    ${outFile}`);
console.log(`   حجم:     ${(size / 1024 / 1024).toFixed(2)} MB`);
console.log(`   sha256:  ${sum.slice(0, 16)}…`);
console.log(`   مدت:     ${Date.now() - started} ms`);
if (removed > 0) console.log(`   چرخش:    ${removed} نسخه قدیمی‌تر حذف شد (نگهداری ${RETENTION[kind]})`);
