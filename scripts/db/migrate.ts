/* ================================================================
   فاز ۳ (ایمن‌سازی دیتابیس) — Migration Runner امن دیجی‌استور

   اجرا (Docker/Production/CI):
     bun scripts/db/migrate.ts
   فلگ‌ها:
     --json        خروجی JSON برای مصرف entrypoint/تست
     --skip-backup رد کردن بکاپ pre-migrate (فقط CI/تست!)

   کاری که انجام می‌دهد (به‌ترتیب، fail-closed):
     ۱) تشخیص Provider از DATABASE_URL:
        • file:...     → SQLite → prisma/schema.prisma
        • postgres://… → PostgreSQL → prisma-pg/schema.prisma
        (هر Provider پوشه migrations «مخصوص خودش» را دارد)
     ۲) تشخیص وضعیت دیتابیس:
        • FRESH  : هیچ جدولی نیست → مسیر نصب استاندارد
        • MANAGED: جدول _prisma_migrations هست → ارتقای معمولی
        • LEGACY : جدول‌ها هست ولی تاریخچه Migration نیست → Baseline
     ۳) Baseline امن برای LEGACY (بدون Reset، بدون حذف داده):
        با «امضای» هر Migration (جدول‌های معرفش) تعیین می‌شود
        کدام Migrationها عملاً اعمال شده‌اند و فقط همان‌ها با
        `prisma migrate resolve --applied` علامت می‌خورند.
     ۴) اگر Migration_pending وجود دارد و دیتابیس خالی نیست:
        Backup خودکار pre-migrate (SQLite: VACUUM INTO + integrity_check،
        PostgreSQL: pg_dump -Fc). شکست Backup = توقف (fail-closed).
     ۵) `prisma migrate deploy` (نسخه‌بندی‌شده، قابل‌ردیابی، بدون
        accept-data-loss). شکست = توقف + کد خروج غیرصفر؛ Migration
        ناقص هرگز «موفق» ثبت نمی‌شود (ضمانت خود Prisma).
     ۶) راستی‌آزمایی نهایی: `migrate diff --from-url` — اگر دیتابیس
        با Schema هم‌خوان نباشد، خطا (Drift = توقف).

   هیچ‌جا `db push` یا `--accept-data-loss` استفاده نمی‌شود.
   ================================================================ */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();

/* ---------- آرگومان‌ها ---------- */
const ARGS = new Set(process.argv.slice(2));
const JSON_OUT = ARGS.has("--json");
const SKIP_BACKUP = ARGS.has("--skip-backup") || process.env.MIGRATION_SKIP_BACKUP === "1";

const log = (msg: string) => {
  if (!JSON_OUT) console.log(`[migrate] ${msg}`);
};
const fail = (msg: string): never => {
  if (JSON_OUT) {
    console.log(JSON.stringify({ ok: false, error: msg }));
  } else {
    console.error(`[migrate] ⛔ ${msg}`);
  }
  process.exit(1);
};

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

/* ---------- امضای هر Migration (برای Baseline دیتابیس‌های LEGACY) ----------
   «امضا» = جدول‌هایی که اگر Migration اعمال شده باشد باید وجود داشته باشند.
   Migrationهای آینده: هنگام افزودن، امضایشان را اینجا ثبت کنید. */
const SIGNATURES: Record<string, string[]> = {
  "0_init": ["User", "Product", "Order", "Payment"],
  "1_finance_ledger": ["Refund", "OrderEvent"],
};

/* ---------- اجرای Prisma CLI محلی ---------- */
const PRISMA = path.join("node_modules", ".bin", "prisma");
if (!fs.existsSync(PRISMA)) fail("Prisma CLI یافت نشد (node_modules/.bin/prisma) — ابتدا نصب وابستگی‌ها");

function prisma(args: string[]): string {
  return execFileSync(PRISMA, [...args, "--schema", schemaPath], {
    encoding: "utf8",
    env: { ...process.env, DATABASE_URL: DB_URL },
    timeout: 15 * 60_000,
  });
}

/* ---------- بررسی وضعیت دیتابیس ---------- */
type State =
  | { mode: "FRESH"; applied: string[] }
  | { mode: "MANAGED"; applied: string[] }
  | { mode: "LEGACY"; applied: string[]; existingTables: Set<string> };

async function detectStateSqlite(): Promise<State> {
  const { Database } = await import("bun:sqlite");
  const dbFile = DB_URL.replace(/^file:/, "");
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
function pgEnv(): { env: Record<string, string>; psqlBin: string; pgDumpBin: string } {
  const conn = new URL(DB_URL);
  const binDir = process.env.PG_BIN_DIR || "";
  const psqlBin = process.env.PG_PSQL_BIN || (binDir ? path.join(binDir, "psql") : "psql");
  const pgDumpBin = process.env.PG_DUMP_BIN || (binDir ? path.join(binDir, "pg_dump") : "pg_dump");
  const env: Record<string, string> = {
    ...(process.env as Record<string, string>),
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
    const dbFile = DB_URL.replace(/^file:/, "");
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

/* ---------- LEGACY: Baseline امن ---------- */
let applied = state.applied;
if (state.mode === "LEGACY") {
  const tables = state.existingTables;
  /* آخرین پیشوند از planned که «تمام امضای» Migrationهایش موجود است */
  let cut = 0;
  for (let i = 0; i < planned.length; i++) {
    const sig = SIGNATURES[planned[i]];
    if (!sig) {
      fail(
        `امضای Migration «${planned[i]}» در جدول SIGNATURES ثبت نشده — برای Baseline امن دیتابیس LEGACY این ثبت الزامی است`,
      );
    }
    const allPresent = sig.every((t) => tables.has(t));
    if (allPresent) cut = i + 1;
    else break;
  }
  if (cut === 0) {
    fail(
      "دیتابیس موجود با هیچ نسخه Schema شناخته‌شده‌ای مطابقت ندارد (جدول‌های پایه هم نیستند). " +
        "پیش از ادامه، وضعیت دستی بررسی شود — هیچ عملی انجام نشد.",
    );
  }
  const toBaseline = planned.slice(0, cut);
  const remaining = planned.slice(cut);
  if (remaining.length > 0 && !SKIP_BACKUP) {
    const b = await backupBeforeMigrate();
    result.backup = b;
    log(`🛡 Backup قبل از Baseline/ارتقا: ${b}`);
  }
  for (const m of toBaseline) {
    prisma(["migrate", "resolve", "--applied", m]);
    log(`Baseline: «${m}» به‌عنوان اعمال‌شده ثبت شد`);
  }
  applied = toBaseline;
  result.baselined = toBaseline;
}

/* ---------- Migrationهای pending ---------- */
const pending = planned.filter((m) => !applied.includes(m));

if (state.mode === "MANAGED" && pending.length > 0 && !SKIP_BACKUP) {
  /* ارتقای واقعی — قبل از تغییر ساختاری Backup بگیر */
  const b = await backupBeforeMigrate();
  result.backup = b;
  log(`🛡 Backup قبل از ارتقا: ${b}`);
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
    PRISMA,
    ["migrate", "diff", "--from-url", DB_URL, "--to-schema-datamodel", schemaPath, "--script"],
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
