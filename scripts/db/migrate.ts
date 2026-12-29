/* ================================================================
   Migration Runner امن دیجی‌استور — نسخه مقاوم‌شده (فاز ۶)

   اجرا (Docker/Production/CI):
     bun scripts/db/migrate.ts
   فلگ‌ها:
     --json                    خروجی JSON برای مصرف entrypoint/تست
     --skip-backup             رد کردن بکاپ pre-migrate — فقط dev/CI
                               (در Production «رد» می‌شود — فاز ۶)
     --emergency-no-backup     مسیر اضطراری Production: بدون بکاپ ادامه
                               بده؛ فقط با MIGRATION_EMERGENCY_ACK معتبر

   کاری که انجام می‌دهد (به‌ترتیب، fail-closed):
     ۱) تشخیص Provider از DATABASE_URL:
        • file:...     → SQLite → prisma/schema.prisma
        • postgres://… → PostgreSQL → prisma-pg/schema.prisma
     ۲) تشخیص وضعیت دیتابیس (FRESH/MANAGED/LEGACY)
     ۳) Baseline امن برای LEGACY — «امضای کامل» هر Migration علاوه بر
        جداول، ستون‌های اصلی + نوع داده + Constraintها را بررسی
        می‌کند (وجود جدول به‌تنهایی «اعمال‌شده» نیست — فاز ۶):
        • امضای کامل                   → resolve --applied
        • هیچ اثری از Migration نیست    → deploy اعمالش می‌کند
        • «ناقص» (جدول هست، ستون/قید نیست) → توقف با خطای واضح
          (Migration ناقص هرگز اعمال‌شده یا قابل بازنویسی نیست)
     ۴) Backup خودکار pre-migrate (SQLite: VACUUM INTO + integrity_check،
        PostgreSQL: pg_dump -Fc). شکست Backup = توقف.
        در Production (NODE_ENV=production):
        • --skip-backup / MIGRATION_SKIP_BACKUP=1 → «رد» می‌شود
        • مسیر اضطراری فقط --emergency-no-backup + MIGRATION_EMERGENCY_ACK
          (محدود، صریح، مستند، قابل Audit — فایل رکورد در BACKUP_DIR)
     ۵) `prisma migrate deploy` — شکست = توقف + کد خروج غیرصفر؛
        Migration ناقص هرگز «موفق» ثبت نمی‌شود (ضمانت خود Prisma).
     ۶) راستی‌آزمایی نهایی: `migrate diff --from-url` — Drift = توقف.

   هیچ‌جا `db push` یا `--accept-data-loss` استفاده نمی‌شود.
   ================================================================ */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();

/* ---------- آرگومان‌ها ---------- */
const ARGS = new Set(process.argv.slice(2));
const JSON_OUT = ARGS.has("--json");
const SKIP_BACKUP = ARGS.has("--skip-backup") || process.env.MIGRATION_SKIP_BACKUP === "1";
const EMERGENCY_NO_BACKUP = ARGS.has("--emergency-no-backup");

const IS_PRODUCTION = process.env.NODE_ENV === "production";
/** مقدار تأیید صریح اپراتور برای مسیر اضطراری (exact-match عمدی) */
const EMERGENCY_ACK_VALUE = "YES_I_HAVE_VERIFIED_BACKUP";

const log = (msg: string) => {
  if (!JSON_OUT) console.log(`[migrate] ${msg}`);
};
function fail(msg: string): never {
  if (JSON_OUT) {
    console.log(JSON.stringify({ ok: false, error: msg }));
  } else {
    console.error(`[migrate] ⛔ ${msg}`);
  }
  process.exit(1);
}

/* ---------- تشخیص Provider ---------- */
const DB_URL = process.env.DATABASE_URL || "";
if (!DB_URL) fail("DATABASE_URL تنظیم نشده است");

type Provider = "sqlite" | "postgres";
let provider: Provider;
let schemaPath: string;
let migrationsDir: string;
if (DB_URL.startsWith("file:")) {
  provider = "sqlite";
  schemaPath = "prisma/schema.prisma";
  migrationsDir = "prisma/migrations";
} else if (DB_URL.startsWith("postgresql://") || DB_URL.startsWith("postgres://")) {
  provider = "postgres";
  schemaPath = "prisma-pg/schema.prisma";
  migrationsDir = "prisma-pg/migrations";
} else {
  fail(`DATABASE_URL پشتیبانی نمی‌شود: ${DB_URL.slice(0, 24)}…`);
}

for (const p of [schemaPath, migrationsDir]) {
  if (!fs.existsSync(p)) fail(`فایل/پوشه لازم پیدا نشد: ${p} (از ریشه پروژه اجرا کنید)`);
}

/* فهرست Migrationهای موجود (نسخه‌بندی‌شده = نام پوشه، ترتیب الفبایی) */
const planned = fs
  .readdirSync(migrationsDir)
  .filter((d) => fs.existsSync(path.join(migrationsDir, d, "migration.sql")))
  .sort();
if (planned.length === 0) fail(`هیچ Migration در ${migrationsDir} پیدا نشد`);

/* ---------- اجرای Prisma CLI محلی (سازگار با Windows) ----------
   node_modules/.bin/prisma روی ویندوز فقط شل‌اسکریپت بدون پسوند است و
   با execFileSync اجرا نمی‌شود؛ بنابراین CLI را با ران‌تایم جاری (bun/node)
   از ورودی JS واقعی آن اجرا می‌کنیم — روی هر دو پلتفرم یک مسیر واحد. */
const PRISMA_JS = path.join("node_modules", "prisma", "build", "index.js");
if (!fs.existsSync(PRISMA_JS)) fail("Prisma CLI یافت نشد (node_modules/prisma/build/index.js) — ابتدا نصب وابستگی‌ها");

function prisma(args: string[]): string {
  return execFileSync(process.execPath, [PRISMA_JS, ...args, "--schema", schemaPath], {
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: DB_URL },
    timeout: 15 * 60_000,
  });
}

/* ================================================================
   امضای کامل هر Migration (فاز ۶)
   «امضا» = جداول + ستون‌های اصلی + نوع داده + قیدهای مهم.
   Migrationهای آینده: هنگام افزودن، امضایشان را اینجا ثبت کنید.
   ================================================================ */
export interface MigrationSignature {
  /** جدول‌هایی که باید وجود داشته باشند */
  tables: string[];
  /** ستون‌های الزامی هر جدول (جدول → ستون‌ها) */
  columns: Record<string, string[]>;
  /** ستون‌هایی که نوع داده‌شان هم بررسی می‌شود: "Table.column" → type */
  columnTypes?: Record<string, string>;
  /** ایندکس‌های یکتای الزامی: "Table.columns" (مثل "Refund.idemKey") */
  uniques?: string[];
  /** ایندکس‌های عادی الزامی بر اساس نام */
  indexes?: string[];
}

const SIGNATURES: Record<string, MigrationSignature> = {
  "0_init": {
    tables: ["User", "Category", "Product", "Order", "OrderItem", "Payment", "WalletTransaction"],
    columns: {
      User: ["id", "phone", "password", "role", "walletBalance", "createdAt"],
      Product: ["id", "title", "price", "stock", "sold", "categoryId", "createdAt"],
      Order: ["id", "userId", "items", "total", "payable", "status", "paymentMethod", "address"],
      Payment: ["id", "userId", "orderId", "purpose", "gateway", "amount", "status", "attemptNo", "refundAmount", "createdAt"],
    },
    columnTypes: {
      "Payment.amount": "INTEGER",
      "Payment.refundAmount": "INTEGER",
      "Payment.status": "TEXT",
      "User.walletBalance": "INTEGER",
    },
    uniques: ["User.phone", "User.id", "Payment.authority"],
  },
  "1_finance_ledger": {
    tables: ["Refund", "OrderEvent"],
    columns: {
      Refund: ["id", "paymentId", "amount", "status", "idemKey", "gateway", "gatewayRef", "actorId", "reason", "message", "raw", "resolvedAt", "createdAt"],
      OrderEvent: ["id", "orderId", "type", "fromStatus", "toStatus", "actorId", "actorRole", "reason", "note", "createdAt"],
      Payment: ["gatewayOrderId"],
    },
    columnTypes: {
      "Refund.amount": "INTEGER",
      "Refund.status": "TEXT",
      "Payment.gatewayOrderId": "INTEGER",
    },
    uniques: ["Refund.idemKey", "Payment.gatewayOrderId"],
    indexes: ["Refund_paymentId_idx", "Refund_status_idx", "OrderEvent_orderId_idx"],
  },
  "2_confirmed_refund_ledger": {
    tables: [],
    columns: {
      Payment: ["confirmedRefundAmount"],
      Refund: ["gatewayOutcome"],
    },
    columnTypes: {
      "Payment.confirmedRefundAmount": "INTEGER",
      "Refund.gatewayOutcome": "TEXT",
    },
    indexes: ["Refund_gatewayOutcome_idx"],
  },
};

/* ---------- بررسی امضا روی SQLite ---------- */
interface ColumnMeta {
  name: string;
  type: string;
  notnull: number | boolean;
}




/** ستون‌های یکتا (توسط ایندکس unique یا PK) یک جدول SQLite */
/** Database از bun:sqlite — ستون‌های یکتا (unique index یا PK) یک جدول */
function sqliteUniqueColumns(db: import("bun:sqlite").Database, table: string): string[] {
  const out: string[] = [];
  const idxRows = db.query(`PRAGMA index_list("${table}")`).all() as Record<string, unknown>[];
  for (const idx of idxRows) {
    if (!Number(idx.unique)) continue;
    const cols = db.query(`PRAGMA index_info("${String(idx.name)}")`).all() as Record<string, unknown>[];
    for (const c of cols) out.push(String(c.name));
  }
  /* PK تک‌ستونی هم یکتاست */
  const ti = db.query(`PRAGMA table_info("${table}")`).all() as Record<string, unknown>[];
  const pkCols = ti.filter((r) => Number(r.pk) > 0).map((r) => String(r.name));
  if (pkCols.length === 1) out.push(pkCols[0]);
  return out;
}

/* ---------- بررسی امضا روی PostgreSQL ---------- */

/* ================================================================
   نتیجه بررسی امضا:
     applied  → امضای کامل؛ Migration اعمال‌شده تلقی می‌شود
     absent   → هیچ اثری نیست؛ deploy اعمالش می‌کند
     partial  → ناقص/ناسازگار → توقف (جزئیات در reason)
   ================================================================ */
type SigResult = { state: "applied" } | { state: "absent" } | { state: "partial"; reason: string };

/* شمارش اجزای امضا: همه باشند → applied؛ هیچ → absent؛ بعضی → partial (توقف) */
async function loadSqlite(): Promise<typeof import("bun:sqlite").Database> {
  const mod = await import("bun:sqlite");
  return mod.Database as unknown as typeof import("bun:sqlite").Database;
}

async function checkSignatureSqlite(dbFile: string, sig: MigrationSignature): Promise<SigResult> {
  const Database = await loadSqlite();
  const db = new Database(dbFile, { readonly: true });
  try {
    const missing: string[] = [];
    let total = 0;
    let evidence = 0;

    const tables = new Set(
      (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name),
    );
    const columnsOf = (table: string): Map<string, ColumnMeta> => {
      const m = new Map<string, ColumnMeta>();
      if (!tables.has(table)) return m;
      const rows = db.query(`PRAGMA table_info("${table}")`).all() as Record<string, unknown>[];
      for (const r of rows) {
        m.set(String(r.name), { name: String(r.name), type: String(r.type || "").toUpperCase(), notnull: Number(r.notnull ?? 0) });
      }
      return m;
    };

    for (const t of sig.tables) {
      total++;
      if (tables.has(t)) evidence++;
      else missing.push(`جدول ${t}`);
    }

    const colCache = new Map<string, Map<string, ColumnMeta>>();
    for (const [table, cols] of Object.entries(sig.columns)) {
      if (!colCache.has(table)) colCache.set(table, columnsOf(table));
      const have = colCache.get(table)!;
      for (const c of cols) {
        total++;
        if (have.has(c)) evidence++;
        else missing.push(`ستون ${table}.${c}`);
      }
    }

    for (const [key, expected] of Object.entries(sig.columnTypes || {})) {
      const [t, c] = key.split(".");
      const col = (colCache.get(t) || columnsOf(t)).get(c);
      if (!col) continue; /* گم‌شدن ستون بالا دستگیر شد */
      total++;
      const actual = col.type;
      if (actual && actual === expected.toUpperCase()) evidence++;
      else if (actual) missing.push(`نوع ${key}=${actual} (باید ${expected} باشد)`);
    }

    for (const u of sig.uniques || []) {
      const [table, col] = u.split(".");
      if (!tables.has(table)) continue; /* جدول غایب بالا دستگیر شد */
      total++;
      if (sqliteUniqueColumns(db, table).includes(col)) evidence++;
      else missing.push(`قید یکتای ${u}`);
    }

    for (const idxName of sig.indexes || []) {
      total++;
      const rows = db.query("SELECT name FROM sqlite_master WHERE type='index' AND name=?").all(idxName) as unknown[];
      if (rows.length > 0) evidence++;
      else missing.push(`ایندکس ${idxName}`);
    }

    if (evidence === total) return { state: "applied" };
    if (evidence === 0) return { state: "absent" };
    return { state: "partial", reason: `ناقص — موجود نیست: ${missing.slice(0, 6).join("،")}${missing.length > 6 ? "…" : ""}` };
  } finally {
    db.close();
  }
}

function checkSignaturePostgres(env: NodeJS.ProcessEnv, psqlBin: string, sig: MigrationSignature): SigResult {
  const q = (sql: string) => {
    try {
      return execFileSync(psqlBin, ["-tA", "-c", sql], { env, encoding: "utf8", timeout: 60_000 }).trim();
    } catch (e: any) {
      fail(`اجرای psql برای بررسی امضا ناموفق: ${(e?.message || String(e)).split("\n")[0]}`);
    }
  };
  const missing: string[] = [];
  let total = 0;
  let evidence = 0;

  for (const t of sig.tables) {
    total++;
    const n = q(`SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='${t}';`);
    if (n !== "0") evidence++;
    else missing.push(`جدول ${t}`);
  }

  for (const [table, cols] of Object.entries(sig.columns)) {
    const csv = q(`SELECT string_agg(column_name, ',' ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='public' AND table_name='${table}';`);
    const have = csv ? csv.split(",") : [];
    for (const c of cols) {
      total++;
      if (have.includes(c)) evidence++;
      else missing.push(`ستون ${table}.${c}`);
    }
  }

  for (const [key, expected] of Object.entries(sig.columnTypes || {})) {
    const [t, c] = key.split(".");
    const actual = q(`SELECT data_type FROM information_schema.columns WHERE table_schema='public' AND table_name='${t}' AND column_name='${c}';`);
    if (!actual) continue; /* ستون غایب بالا دستگیر شد */
    total++;
    const norm = (s: string) => s.toLowerCase().replace("integer", "int").replace("character varying", "text");
    if (norm(actual) === norm(expected)) evidence++;
    else missing.push(`نوع ${key}=${actual} (باید ${expected} باشد)`);
  }

  for (const idxName of sig.indexes || []) {
    total++;
    const n = q(`SELECT COUNT(*) FROM pg_indexes WHERE schemaname='public' AND indexname='${idxName}';`);
    if (n !== "0") evidence++;
    else missing.push(`ایندکس ${idxName}`);
  }

  if (evidence === total) return { state: "applied" };
  if (evidence === 0) return { state: "absent" };
  return { state: "partial", reason: `ناقص — موجود نیست: ${missing.slice(0, 6).join(", ")}${missing.length > 6 ? "…" : ""}` };
}

/* ---------- بررسی وضعیت دیتابیس ---------- */
type State =
  | { mode: "FRESH"; applied: string[] }
  | { mode: "MANAGED"; applied: string[] }
  | { mode: "LEGACY"; applied: string[]; existingTables: Set<string> };

async function detectStateSqlite(): Promise<State> {
  const { Database } = await import("bun:sqlite");
  const dbFile = DB_URL.replace(/^file:/, "").split("?")[0];
  if (!fs.existsSync(dbFile) || fs.statSync(dbFile).size === 0) return { mode: "FRESH", applied: [] };
  const db = new Database(dbFile, { readonly: true });
  try {
    const tables = new Set(
      (db.query("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[]).map((r) => r.name),
    );
    const appTables = [...tables].filter((t) => !t.startsWith("sqlite_") && t !== "_prisma_migrations");
    if (appTables.length === 0) return { mode: "FRESH", applied: [] };
    if (tables.has("_prisma_migrations")) {
      const rows = db
        .query("SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL")
        .all() as { migration_name: string }[];
      return { mode: "MANAGED", applied: rows.map((r) => r.migration_name) };
    }
    return { mode: "LEGACY", applied: [], existingTables: new Set(appTables) };
  } finally {
    db.close();
  }
}

/* PG: با psql (باینری کلاینت) — استقرارهای PostgreSQL ابزار کلاینت دارند */
function pgEnv(): { env: NodeJS.ProcessEnv; psqlBin: string; pgDumpBin: string } {
  const conn = new URL(DB_URL);
  const binDir = process.env.PG_BIN_DIR || "";
  const psqlBin = process.env.PG_PSQL_BIN || (binDir ? path.join(binDir, "psql") : "psql");
  const pgDumpBin = process.env.PG_DUMP_BIN || (binDir ? path.join(binDir, "pg_dump") : "pg_dump");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PGHOST: conn.hostname || "127.0.0.1",
    PGPORT: conn.port || "5432",
    PGUSER: decodeURIComponent(conn.username || "postgres"),
    PGDATABASE: decodeURIComponent(conn.pathname.replace(/^\//, "")),
    ...(conn.password ? { PGPASSWORD: decodeURIComponent(conn.password) } : {}),
  };
  if (process.env.PG_LIB_DIR) env.LD_LIBRARY_PATH = `${process.env.PG_LIB_DIR}:${env.LD_LIBRARY_PATH || ""}`;
  return { env, psqlBin, pgDumpBin };
}

function detectStatePostgres(): State {
  const { env, psqlBin } = pgEnv();
  const q = (sql: string) => {
    try {
      return execFileSync(psqlBin, ["-tA", "-c", sql], { env, encoding: "utf8", timeout: 60_000 }).trim();
    } catch (e: any) {
      fail(
        `اتصال PostgreSQL برقرار نشد (psql: ${psqlBin}): ${(e?.message || String(e)).split("\n")[0]}\n` +
          "برای مسیرهای غیراستاندارد PG_BIN_DIR یا PG_PSQL_BIN را تنظیم کنید",
      );
    }
  };
  const hasMigTable = q("SELECT to_regclass('public._prisma_migrations') IS NOT NULL;") === "t";
  const appTables = new Set(
    q(
      "SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name <> '_prisma_migrations';",
    )
      .split("\n")
      .filter(Boolean),
  );
  if (appTables.size === 0) return { mode: "FRESH", applied: [] };
  if (hasMigTable) {
    const applied = q(
      "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY migration_name;",
    )
      .split("\n")
      .filter(Boolean);
    return { mode: "MANAGED", applied };
  }
  return { mode: "LEGACY", applied: [], existingTables: appTables };
}

/* ---------- Backup قبل از Migration (fail-closed) ---------- */
const stamp = new Date().toISOString().replace(/[:T.]/g, "-").slice(0, 19);
const preMigrateDir = path.join(process.env.BACKUP_DIR || "backups", "pre-migrate");

async function backupBeforeMigrate(): Promise<string> {
  fs.mkdirSync(preMigrateDir, { recursive: true });
  if (provider === "sqlite") {
    const { Database } = await import("bun:sqlite");
    const out = path.join(preMigrateDir, `digistore-pre-migrate-${stamp}.db`);
    if (fs.existsSync(out)) fs.rmSync(out);
    const dbFile = DB_URL.replace(/^file:/, "").split("?")[0];
    const db = new Database(dbFile, { readonly: true });
    try {
      db.exec("VACUUM INTO '" + out.replace(/'/g, "''") + "'");
    } finally {
      db.close();
    }
    /* صحت فایل پشتیبان */
    const chk = new Database(out, { readonly: true });
    try {
      const res = chk.query("PRAGMA integrity_check;").get() as unknown;
      const val =
        typeof res === "object" && res !== null
          ? String((res as Record<string, unknown>).integrity_check ?? Object.values(res)[0])
          : String(res);
      if (val !== "ok") throw new Error(`integrity_check فایل پشتیبان: ${val}`);
    } finally {
      chk.close();
    }
    return out;
  }
  const { env, pgDumpBin } = pgEnv();
  const out = path.join(preMigrateDir, `digistore-pre-migrate-${stamp}.dump`);
  const buf = execFileSync(pgDumpBin, ["-Fc", "-d", new URL(DB_URL).pathname.replace(/^\//, "")], {
    env,
    timeout: 10 * 60_000,
  });
  fs.writeFileSync(out, buf);
  if (fs.statSync(out).size < 1024) throw new Error("خروجی pg_dump خیلی کوچک/خالی است");
  return out;
}

/* ---------- سیاست Backup (فاز ۶) ----------
   Production: دور زدن ممنوع؛ مسیر اضطراری صریح + محدود + قابل Audit.
   dev/CI: --skip-backup/MIGRATION_SKIP_BACKUP مجاز (سبک‌کردن تست). */
function resolveBackupPolicy(): { skip: boolean } {
  if (!IS_PRODUCTION) {
    if (SKIP_BACKUP) log("ℹ skip-backup (dev/CI) فعال شد — در Production رد می‌شود");
    return { skip: SKIP_BACKUP };
  }
  /* ---- Production ---- */
  if (SKIP_BACKUP && !EMERGENCY_NO_BACKUP) {
    fail(
      "در Production دور زدن Backup ممنوع است — MIGRATION_SKIP_BACKUP/--skip-backup رد شد. " +
        "برای وضعیت اضطراری واقعی: --emergency-no-backup همراه MIGRATION_EMERGENCY_ACK=YES_I_HAVE_VERIFIED_BACKUP " +
        "(محدود، قابل Audit و مستند در scripts/db/migrate.ts)",
    );
  }
  if (EMERGENCY_NO_BACKUP) {
    const ack = process.env.MIGRATION_EMERGENCY_ACK || "";
    if (ack !== EMERGENCY_ACK_VALUE) {
      fail(
        "مسیر اضطراری بدون تأیید اپراتور معتبر نیست — " +
          `MIGRATION_EMERGENCY_ACK باید دقیقاً "${EMERGENCY_ACK_VALUE}" باشد`,
      );
    }
    /* رکورد Audit — مسیر معمول نصب/ارتقا هرگز این‌جا نمی‌آید */
    const auditDir = path.join(process.env.BACKUP_DIR || "backups", "migration-emergency-audit");
    fs.mkdirSync(auditDir, { recursive: true });
    const record = {
      timestamp: new Date().toISOString(),
      operator: process.env.USER || "unknown",
      nodeEnv: "production",
      migrations: planned,
      database: DB_URL.replace(/\/\/[^@]*@/, "//***@"),
      reason: process.env.MIGRATION_EMERGENCY_REASON || "(دلیل ثبت نشده)",
      host: os.hostname(),
      pid: process.pid,
    };
    const auditFile = path.join(auditDir, `emergency-${stamp}.json`);
    fs.writeFileSync(auditFile, JSON.stringify(record, null, 2));
    log(`⚠ مسیر اضطاری بدون Backup (تأیید اپراتور) — رکورد Audit: ${auditFile}`);
    return { skip: true };
  }
  return { skip: false };
}

/* ================================================================
   اجرای اصلی
   ================================================================ */
const state = provider === "sqlite" ? await detectStateSqlite() : detectStatePostgres();
const result: Record<string, unknown> = { ok: true, provider, schema: schemaPath, mode: state.mode };

log(`Provider: ${provider === "sqlite" ? "SQLite" : "PostgreSQL"} — Schema: ${schemaPath}`);
log(`Migrationهای موجود (${planned.length}): ${planned.join(" | ")}`);
log(
  `وضعیت دیتابیس: ${
    state.mode === "FRESH"
      ? "خالی (نصب جدید)"
      : state.mode === "MANAGED"
        ? "تحت مدیریت Prisma Migrate"
        : "موجود بدون تاریخچه Migration (Baseline لازم)"
  }`,
);

/* ---------- LEGACY: Baseline امن با «امضای کامل» ---------- */
let applied = state.applied;

/* ---------- MANAGED: سازگاری تاریخچه با ساختار واقعی (فاز ۶) ----------
   تاریخچه «اعمال‌شده» بدون ساختار متناظر = ناسازگاری/دستکاری —
   با خطای واضح متوقف شو (به‌جای خطای مبهم Prisma در ادامه). */
if (state.mode === "MANAGED") {
  for (const m of applied) {
    const sig = SIGNATURES[m];
    if (!sig) {
      fail(
        `امضای Migration «${m}» (در تاریخچه دیتابیس) در جدول SIGNATURES ثبت نشده — دیتابیس با نسخه‌ی جدید ابزار ناسازگار است`,
      );
    }
    const r = provider === "sqlite"
      ? await checkSignatureSqlite(DB_URL.replace(/^file:/, "").split("?")[0], sig)
      : checkSignaturePostgres(pgEnv().env, pgEnv().psqlBin, sig);
    if (r.state === "absent") {
      fail(
        `ناسازگاری تاریخچه: Migration «${m}» در _prisma_migrations «موفق» ثبت شده ولی ساختارش در دیتابیس نیست — ` +
          "تاریخچه دستکاری/دیتابیس جابجا شده است. بدون بازبینی دستی ادامه نمی‌یابد.",
      );
    }
    if (r.state === "partial") {
      fail(
        `ناسازگاری تاریخچه: Migration «${m}» «موفق» ثبت شده ولی ساختارش کامل نیست (${r.reason}) — ` +
          "پیش از ادامه، از Backup بازیابی یا وضعیت را دستی بررسی کنید.",
      );
    }
  }
}
if (state.mode === "LEGACY") {
  const checkOne = async (name: string): Promise<SigResult> => {
    const sig = SIGNATURES[name];
    if (!sig) {
      fail(
        `امضای Migration «${name}» در جدول SIGNATURES ثبت نشده — برای Baseline امن دیتابیس LEGACY این ثبت الزامی است`,
      );
    }
    return provider === "sqlite"
      ? await checkSignatureSqlite(DB_URL.replace(/^file:/, "").split("?")[0], sig)
      : checkSignaturePostgres(pgEnv().env, pgEnv().psqlBin, sig);
  };

  /* آخرین پیشوند از planned که امضای «کامل» آن اعمال شده است */
  let cut = 0;
  for (let i = 0; i < planned.length; i++) {
    const r = await checkOne(planned[i]);
    if (r.state === "applied") {
      cut = i + 1;
      continue;
    }
    if (r.state === "partial") {
      fail(
        `دیتابیس LEGACY با Migration «${planned[i]}» سازگار نیست: ${r.reason}. ` +
          "این الگو («Migration ناقص») به‌طور خودکار Baseline یا بازنویسی نمی‌شود — " +
          "پیش از ادامه، وضعیت را دستی بررسی و از Backup بازیابی کنید. هیچ عملی انجام نشد.",
      );
    }
    break; /* absent → این و بعدی هنوز اعمال نشده‌اند */
  }
  if (cut === 0) {
    fail(
      "دیتابیس موجود با هیچ نسخه Schema شناخته‌شده‌ای مطابقت ندارد (جدول‌های پایه هم نیستند). " +
        "پیش از ادامه، وضعیت دستی بررسی شود — هیچ عملی انجام نشد.",
    );
  }
  const toBaseline = planned.slice(0, cut);
  const remaining = planned.slice(cut);
  if (remaining.length > 0) {
    const policy = resolveBackupPolicy();
    if (!policy.skip) {
      try {
        const b = await backupBeforeMigrate();
        result.backup = b;
        log(`🛡 Backup قبل از Baseline/ارتقا: ${b}`);
      } catch (e: any) {
        fail(`Backup قبل از Migration شکست خورد — استارتاپ متوقف شد: ${String(e?.message || e).split("\n")[0]}`);
      }
    }
  }
  for (const m of toBaseline) {
    prisma(["migrate", "resolve", "--applied", m]);
    log(`Baseline: «${m}» به‌عنوان اعمال‌شده ثبت شد (امضای کامل تأیید شد)`);
  }
  applied = toBaseline;
  result.baselined = toBaseline;
}

/* ---------- Migrationهای pending ---------- */
const pending = planned.filter((m) => !applied.includes(m));

if (state.mode === "MANAGED" && pending.length > 0) {
  /* ارتقای واقعی — قبل از تغییر ساختاری Backup اجباری (سیاست Production اعمال می‌شود) */
  const policy = resolveBackupPolicy();
  if (!policy.skip) {
    try {
      const b = await backupBeforeMigrate();
      result.backup = b;
      log(`🛡 Backup قبل از ارتقا: ${b}`);
    } catch (e: any) {
      fail(`Backup قبل از Migration شکست خورد — استارتاپ متوقف شد: ${String(e?.message || e).split("\n")[0]}`);
    }
  }
}

if (pending.length > 0) {
  log(`Migrationهای اعمال‌نشده (${pending.length}): ${pending.join(" | ")}`);
  try {
    const out = prisma(["migrate", "deploy"]);
    const lines = out.split("\n").filter((l) => l.trim().startsWith("└─") || l.includes("applied"));
    for (const l of lines) log(l.trim());
  } catch (e: any) {
    fail(
      "شکست Migration — استارتاپ ادامه نمی‌یابد (دیتابیس ناسازگار راه‌اندازی نمی‌شود).\n" +
        `پاسخ Prisma:\n${(e?.stdout || e?.message || String(e)).toString().split("\n").slice(-8).join("\n")}`,
    );
  }
  result.applied = pending;
} else {
  log("Migration جدیدی برای اعمال نیست");
  result.applied = [];
}

/* ---------- راستی‌آزمایی نهایی: Drift و تطابق تاریخچه ---------- */
try {
  const diff = execFileSync(
    process.execPath,
    [PRISMA_JS, "migrate", "diff", "--from-url", DB_URL, "--to-schema-datamodel", schemaPath, "--script"],
    { encoding: "utf8", env: { ...process.env, DATABASE_URL: DB_URL }, timeout: 5 * 60_000 },
  );
  const empty = diff.trim() === "" || diff.includes("This is an empty migration");
  if (!empty) {
    fail(
      "⚠ Drift: دیتابیس با Schema مدل مطابقت ندارد (دیتابیس MANAGED خارج از Migration تغییر کرده؟).\n" +
        "تفاوت‌ها:\n" +
        diff.split("\n").slice(0, 20).join("\n"),
    );
  }
  log("✔ دیتابیس دقیقاً با Schema هم‌خوان است (Drift = 0)");
} catch (e: any) {
  const out = (e?.stdout || e?.message || String(e)).toString();
  if (!out.includes("This is an empty migration")) {
    fail(`راستی‌آزمایی Drift ناموفق:\n${out.split("\n").slice(-6).join("\n")}`);
  }
  log("✔ دیتابیس دقیقاً با Schema هم‌خوان است (Drift = 0)");
}

log("✅ Migration کامل شد — نسخه‌ها ردیابی‌شده و سازگاری تأیید شد");
if (JSON_OUT) console.log(JSON.stringify(result));
