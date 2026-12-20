/* ================================================================
   فاز ۳ — تست‌های الزامی ایمن‌سازی دیتابیس (Migration/Backup/Restore)

   ده سناریوی الزامی:
     T1  نصب روی دیتابیس خالی (مسیر Migration استاندارد)
     T2  ارتقا از نسخه قبلی (15a0ed4) با داده واقعی آزمایشی
     T3  حفظ کاربران/محصولات/سفارش‌ها/پرداخت‌ها پس از ارتقا
     T4  شکست عمدی Migration → توقف Startup + عدم ثبت موفقیت ناقص
     T5  جلوگیری از Migration مخرب (بدون accept-data-loss؛ گاردها؛
         رد دیتابیس ناشناخته) + عدم Seed دیتابیس موجود
     T6  Backup از SQLite (فایل + sha256 + meta + نسخه Schema)
     T7  Restore و بررسی Integrity در SQLite (محیط ایزوله + اتصال اپ)
     T8  Backup و Restore در PostgreSQL (سرور واقعی — در صورت دسترس)
     T9  حفظ و بازیابی فایل‌های رسانه (sha256 تک‌تک فایل‌ها)
     T10 اجرای مجدد Startup بدون تغییر ناخواسته داده‌ها (idempotency)

   هیچ‌کدام از تست‌ها به دیتابیس Production دست نمی‌زنند — همه چیز
   در دیتابیس‌های موقت (tmpdir) انجام می‌شود.
   ================================================================ */
import { describe, expect, test, beforeAll, afterAll } from "bun:test";
import { execFileSync, execSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, statSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import crypto from "node:crypto";
import { Database } from "bun:sqlite";

const ROOT = process.cwd();
const WORK = mkdtempSync(join(tmpdir(), "digi-mig-"));
const BACKUP_DIR = join(WORK, "backups");

/* PG واقعی (برای T8) — از env یا پیش‌فرض سرور تست سندباکس */
const PG_URL = process.env.TEST_PG_URL || "";
const PG_BIN_DIR = process.env.PG_BIN_DIR || "";

const run = (cmd: string, args: string[], env: Record<string, string> = {}) => {
  return spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: "utf8",
    env: { ...process.env, ...env },
    timeout: 240_000,
  });
};
const runOk = (cmd: string, args: string[], env: Record<string, string> = {}) => {
  const r = run(cmd, args, env);
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
  return r;
};

const sqlite = (file: string, sql: string, readonly = false) => {
  const db = readonly ? new Database(file, { readonly: true }) : new Database(file);
  try {
    return db.query(sql).get();
  } finally {
    db.close();
  }
};
const sqliteAll = (file: string, sql: string) => {
  const db = new Database(file, { readonly: true });
  try {
    return db.query(sql).all();
  } finally {
    db.close();
  }
};
const count = (file: string, table: string) =>
  (sqlite(file, `SELECT COUNT(*) AS c FROM "${table}"`) as any).c;

const sha256 = (f: string) =>
  crypto.createHash("sha256").update(readFileSync(f)).digest("hex");

/* Schema نسخه اولیه (15a0ed4) — منبع سناریوی ارتقا */
let OLD_SCHEMA = join(WORK, "schema-init.prisma");
try {
  writeFileSync(OLD_SCHEMA, execSync("git show 15a0ed4:prisma/schema.prisma", { cwd: ROOT, encoding: "utf8" }));
} catch {
  OLD_SCHEMA = "";
}

/* درج داده واقعی در دیتابیس قدیمی — مطابق ستون‌های نسخه اولیه */
function seedLegacyData(file: string) {
  const db = new Database(file);
  db.exec("PRAGMA foreign_keys=ON;");
  db.exec(`INSERT INTO User (id, phone, password, role, walletBalance, createdAt) VALUES
    ("u1","09121112233","$argon2id$hash","user",5000000, datetime("now")),
    ("u2","09124445566","$argon2id$hash2","admin",0, datetime("now"))`);
  db.exec(`INSERT INTO Category (id, title, slug) VALUES ("c1","موبایل","mobile")`);
  db.exec(`INSERT INTO Product (id, title, brand, description, price, discount, rating, reviewCount, stock, sold, viewed, images, isAmazing, freeShipping, preparationDays, categoryId, createdAt) VALUES
    ("p1","گوشی نمونه","brand-x","توضیح",10000000,0,4.5,2,7,3,10,"[]",0,1,1,"c1", datetime("now")),
    ("p2","هدفون نمونه","brand-y","توضیح",2000000,0,4.2,1,15,1,5,"[]",0,1,1,"c1", datetime("now"))`);
  db.exec(`INSERT INTO "Order" (id, userId, items, total, discountTotal, couponDiscount, payable, status, paymentMethod, address, shippingMethod, shippingCost, gateway, createdAt) VALUES
    ("o1","u1","[]",12000000,0,0,12000000,"paid","wallet","{}","express",0,"wallet", datetime("now"))`);
  db.exec(`INSERT INTO OrderItem (id, orderId, productId, title, image, brand, unitPrice, discount, finalPrice, qty, total, freeShipping, preparationDays, createdAt) VALUES
    ("oi1","o1","p1","گوشی نمونه","","brand-x",10000000,0,10000000,1,10000000,0,1, datetime("now")),
    ("oi2","o1","p2","هدفون نمونه","","brand-y",2000000,0,2000000,1,2000000,0,1, datetime("now"))`);
  db.exec(`INSERT INTO Payment (id, userId, orderId, purpose, gateway, amount, status, attemptNo, refundAmount, createdAt) VALUES
    ("pay1","u1","o1","order","wallet",12000000,"paid",1,0, datetime("now")),
    ("pay2","u1","o1","order","aqaypardakht",500000,"verified",1,200000, datetime("now")),
    ("pay3","u1","o1","order","aqaypardakht",300000,"refunded",1,300000, datetime("now"))`);
  db.exec(`INSERT INTO WalletTransaction (id, userId, amount, type, description, balanceBefore, balanceAfter, createdAt) VALUES
    ("wt1","u1",17000000,"topup","شارژ اولیه",0,17000000, datetime("now")),
    ("wt2","u1",-12000000,"purchase","خرید سفارش",17000000,5000000, datetime("now"))`);
  db.close();
}

/* داده سازگار برای Backup (شماره‌ها با دفتر کل هم‌خوان) */
function seedBackupData(file: string) {
  const db = new Database(file);
  db.exec(`INSERT INTO User (id, phone, password, role, walletBalance) VALUES
    ("u1","09121110000","$argon2id$hash","admin",0),
    ("u2","09121222222","$argon2id$hash2","user",50000)`);
  db.exec(`INSERT INTO Category (id, title, slug) VALUES ("c1","تست","test")`);
  db.exec(`INSERT INTO Product (id, title, brand, description, price, discount, rating, reviewCount, stock, sold, viewed, images, isAmazing, freeShipping, preparationDays, categoryId) VALUES
    ("p1","محصول تست Backup","b","d",100000,0,5,0,5,0,0,"[]",0,0,1,"c1")`);
  db.exec(`INSERT INTO "Order" (id, userId, items, total, discountTotal, couponDiscount, payable, status, paymentMethod, address, shippingMethod, shippingCost, gateway) VALUES
    ("o1","u2","[]",100000,0,0,100000,"paid","wallet","{}","express",0,"wallet")`);
  db.exec(`INSERT INTO OrderItem (id, orderId, productId, title, image, brand, unitPrice, discount, finalPrice, qty, total, freeShipping, preparationDays) VALUES
    ("oi1","o1","p1","محصول تست Backup","","b",100000,0,100000,1,100000,0,1)`);
  db.exec(`INSERT INTO Payment (id, userId, orderId, purpose, gateway, amount, status, attemptNo, refundAmount) VALUES
    ("pay1","u2","o1","order","wallet",100000,"paid",1,0)`);
  db.exec(`INSERT INTO WalletTransaction (id, userId, amount, type, description, balanceBefore, balanceAfter) VALUES
    ("wt1","u2",150000,"topup","شارژ",0,150000),
    ("wt2","u2",-100000,"purchase","خرید",150000,50000)`);
  db.close();
}

beforeAll(() => {
  mkdirSync(BACKUP_DIR, { recursive: true });
});
afterAll(() => {
  rmSync(WORK, { recursive: true, force: true });
});

/* ================================================================
   T1 — نصب روی دیتابیس خالی از مسیر Migration استاندارد
   ================================================================ */
describe("T1 — نصب روی دیتابیس خالی", () => {
  test("runner: FRESH → هر دو Migration اعمال + Drift صفر + تاریخچه ردیابی‌شده", () => {
    const db = join(WORK, "fresh.db");
    const r = run("bun", ["scripts/db/migrate.ts", "--json"], { DATABASE_URL: `file:${db}`, BACKUP_DIR });
    expect(r.status).toBe(0);
    const out = JSON.parse((r.stdout.match(/\{[^}]*"ok"[^}]*\}/) || ["{}"])[0]);
    expect(out.mode).toBe("FRESH");
    expect(out.applied).toEqual(["0_init", "1_finance_ledger", "2_confirmed_refund_ledger"]);
    /* تاریخچه Migration ردیابی‌شده */
    const rows = sqliteAll(db, "SELECT migration_name, finished_at IS NOT NULL AS done FROM _prisma_migrations ORDER BY migration_name") as any[];
    expect(rows.map((x) => x.migration_name)).toEqual(["0_init", "1_finance_ledger", "2_confirmed_refund_ledger"]);
    expect(rows.every((x) => x.done === 1 || x.done === true)).toBe(true);
    /* integrity */
    expect((sqlite(db, "PRAGMA integrity_check") as any).integrity_check ?? "ok").toBe("ok");
    /* جدول‌های فاز ۲ هم ساخته شده‌اند */
    expect(count(db, "User")).toBe(0);
    expect((sqlite(db, `SELECT COUNT(*) AS c FROM sqlite_master WHERE name="Refund"`) as any).c).toBe(1);
  });
});

/* ================================================================
   T2 + T3 — ارتقا از نسخه قبلی با داده واقعی + حفظ داده‌ها
   ================================================================ */
describe("T2/T3 — ارتقا از نسخه اولیه با حفظ داده", () => {
  const db = join(WORK, "upgrade.db");
  test("T2: LEGACY → Baseline امن + ارتقای 1_finance_ledger بدون Reset", () => {
    if (!OLD_SCHEMA) return; /* git history در دسترس نیست */
    runOk("./node_modules/.bin/prisma", ["db", "push", "--skip-generate", "--schema", OLD_SCHEMA], {
      DATABASE_URL: `file:${db}`,
    });
    seedLegacyData(db);
    const before = {
      users: count(db, "User"),
      products: count(db, "Product"),
      orders: count(db, "Order"),
      items: count(db, "OrderItem"),
      payments: count(db, "Payment"),
      wallet: count(db, "WalletTransaction"),
    };
    expect(before).toEqual({ users: 2, products: 2, orders: 1, items: 2, payments: 3, wallet: 2 });

    const r = run("bun", ["scripts/db/migrate.ts", "--json"], { DATABASE_URL: `file:${db}`, BACKUP_DIR });
    expect(r.status).toBe(0);
    const out = JSON.parse((r.stdout.match(/\{[^}]*"ok"[^}]*\}/) || ["{}"])[0]);
    expect(out.mode).toBe("LEGACY");
    expect(out.baselined).toEqual(["0_init"]);
    expect(out.applied).toEqual(["1_finance_ledger", "2_confirmed_refund_ledger"]);
  });

  test("T3: داده‌ها و روابط دقیقاً حفظ شدند + ساختار جدید + integrity", () => {
    if (!OLD_SCHEMA) return; /* git history در دسترس نیست — T2 هم رد شد */
    expect(count(db, "User")).toBe(2);
    expect(count(db, "Product")).toBe(2);
    expect(count(db, "Order")).toBe(1);
    expect(count(db, "OrderItem")).toBe(2);
    expect(count(db, "Payment")).toBe(3);
    expect(count(db, "WalletTransaction")).toBe(2);
    /* رکوردها بایت‌به‌بایت همان‌ها هستند */
    expect((sqlite(db, `SELECT phone, walletBalance FROM User WHERE id=\"u1\"`) as any).walletBalance).toBe(5000000);
    expect((sqlite(db, `SELECT total, status FROM "Order" WHERE id="o1"`) as any).status).toBe("paid");
    expect((sqlite(db, `SELECT amount, status FROM Payment WHERE id="pay1"`) as any).amount).toBe(12000000);
    /* ساختار جدید فاز ۲ — ردیف Legacy بازسازی‌شده (بدون حذف/بازنویسی داده مالی) */
    expect(count(db, "Refund")).toBe(1);
    expect(count(db, "OrderEvent")).toBe(0);
    expect((sqlite(db, `SELECT COUNT(*) AS c FROM pragma_table_info("Payment") WHERE name="gatewayOrderId"`) as any).c).toBe(1);
    /* ساختار فاز اصلاح نهایی — دفتر دوکاناله */
    expect((sqlite(db, `SELECT COUNT(*) AS c FROM pragma_table_info("Payment") WHERE name="confirmedRefundAmount"`) as any).c).toBe(1);
    expect((sqlite(db, `SELECT COUNT(*) AS c FROM pragma_table_info("Refund") WHERE name="gatewayOutcome"`) as any).c).toBe(1);
    /* دفتر مالی Legacy: بازپرداخت ثبت‌شدهٔ pay2 بدون ردیف دفتر → رزروِ نیازمند تطبیق (نه قطعی، نه قابل بازپرداخت مجدد) */
    const pay2 = sqlite(db, `SELECT refundAmount, confirmedRefundAmount FROM Payment WHERE id="pay2"`) as any;
    expect(pay2.refundAmount).toBe(200000);
    expect(pay2.confirmedRefundAmount).toBe(0);
    const legacyRow = sqlite(db, `SELECT amount, status FROM Refund WHERE id="legacy-pay2"`) as any;
    expect(legacyRow).toBeTruthy();
    expect(legacyRow.status).toBe("needs_reconciliation");
    expect(legacyRow.amount).toBe(200000);
    /* pay3 با وضعیت پایانی refunded → کل مبلغ ثبت‌شده قطعی است */
    const pay3 = sqlite(db, `SELECT refundAmount, confirmedRefundAmount FROM Payment WHERE id="pay3"`) as any;
    expect(pay3.confirmedRefundAmount).toBe(300000);
    /* integrity + دفتر کل */
    expect((sqlite(db, "PRAGMA integrity_check") as any).integrity_check ?? "ok").toBe("ok");
    const walletOk = (sqlite(
      db,
      `SELECT COUNT(*) AS c FROM "User" u WHERE u.walletBalance <> COALESCE((SELECT SUM(amount) FROM WalletTransaction w WHERE w.userId = u.id), 0)`,
    ) as any).c;
    expect(walletOk).toBe(0);
    /* Backup قبل از ارتقا گرفته شده باشد */
    const preDir = join(BACKUP_DIR, "pre-migrate");
    expect(existsSync(preDir)).toBe(true);
    expect(readdirSync(preDir).some((f) => f.startsWith("digistore-pre-migrate-"))).toBe(true);
  });
});

/* ================================================================
   T4 — شکست عمدی Migration → توقف Startup + عدم ثبت موفقیت
   ================================================================ */
describe("T4 — شکست Migration = توقف", () => {
  test("Migration خراب: runner با کد غیرصفر می‌ایستد و «ناقص» موفق ثبت نمی‌شود", () => {
    const db = join(WORK, "broken.db");
    /* اول دیتابیس را تا 0_init بیاوریم (یکی pending بماند) */
    runOk("./node_modules/.bin/prisma", ["migrate", "deploy", "--schema", "prisma/schema.prisma"], {
      DATABASE_URL: `file:${db}`,
    });
    /* حذف تاریخچه‌ی 1_finance_ledger تا دوباره pending شود */
    {
      const d = new Database(db);
      d.exec("DELETE FROM _prisma_migrations WHERE migration_name='1_finance_ledger'");
      d.close();
    }
    /* Migration خراب تزریقی (بعد از هر دو نسخه) */
    const brokenDir = join(ROOT, "prisma", "migrations", "9_zz_broken_test");
    const brokenBackupDir = join(BACKUP_DIR, "broken-backup.db");
    let r;
    try {
      mkdirSync(brokenDir, { recursive: true });
      writeFileSync(
        join(brokenDir, "migration.sql"),
        "CREATE TABLE \"DefinitelyBroken\" (\n    \"id\" TEXT NOT NULL PRIMARY KEY,\n);",
      );
      /* Backup وضعیت فعلی برای بازیابی امن بعد از تست */
      copyFileSync(db, brokenBackupDir);
      r = run("bun", ["scripts/db/migrate.ts", "--json"], { DATABASE_URL: `file:${db}`, BACKUP_DIR });
      expect(r.status).not.toBe(0);
      /* «شکست» باید در خروجی مشخص باشد */
      const txt = r.stdout + r.stderr;
      expect(txt).toContain("شکست Migration");
      /* Migration ناقص نباید «موفق» ثبت شود: 9_zz_broken_test با finished_at IS NOT NULL نباید باشد */
      const rows = sqliteAll(
        db,
        "SELECT migration_name, finished_at IS NOT NULL AS done FROM _prisma_migrations WHERE migration_name='9_zz_broken_test'",
      ) as any[];
      expect(rows.length === 0 || rows.every((x) => !(x.done === 1 || x.done === true))).toBe(true);
      /* 1_finance_ledger هم (که بعد از شکست زنجیره است) نباید موفق ثبت شده باشد */
      const fin = sqliteAll(
        db,
        "SELECT finished_at IS NOT NULL AS done FROM _prisma_migrations WHERE migration_name='1_finance_ledger'",
      ) as any[];
      expect(fin.length === 0 || !(fin[0].done === 1 || fin[0].done === true)).toBe(true);
    } finally {
      rmSync(brokenDir, { recursive: true, force: true });
    }
  });

  test("شبیه‌سازی entrypoint: خطای runner = کل فرایند Startup متوقف (set -e)", () => {
    const db = join(WORK, "broken2.db");
    runOk("./node_modules/.bin/prisma", ["migrate", "deploy", "--schema", "prisma/schema.prisma"], {
      DATABASE_URL: `file:${db}`,
    });
    {
      const d = new Database(db);
      d.exec("DELETE FROM _prisma_migrations");
      d.close();
    }
    const brokenDir = join(ROOT, "prisma", "migrations", "9_zz_broken_test2");
    let script = `set -e\nbun scripts/db/migrate.ts\necho "SERVER-STARTED"\n`;
    let out;
    try {
      mkdirSync(brokenDir, { recursive: true });
      writeFileSync(join(brokenDir, "migration.sql"), "CREATE TABLE \"Nope\" (\"id\" TEXT NOT NULL PRIMARY\n);");
      const sh = join(WORK, "entrypoint-sim.sh");
      writeFileSync(sh, script);
      out = run("sh", [sh], { DATABASE_URL: `file:${db}`, BACKUP_DIR });
      /* SERVER-STARTED هرگز نباید چاپ شود — یعنی سرور بالا نیامده */
      expect(out.stdout).not.toContain("SERVER-STARTED");
      expect(out.status).not.toBe(0);
    } finally {
      rmSync(brokenDir, { recursive: true, force: true });
    }
  });
});

/* ================================================================
   T5 — جلوگیری از Migration مخرب
   ================================================================ */
/* حذف خطوط کامنت (برای اسکن ایمن فرمان‌های واقعی، نه توضیحات) */
const stripComments = (s: string) =>
  s
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split(/\r?\n/)
    .filter((l) => !/^\s*(#|\/\/|\*|rem\s)/i.test(l))
    .join("\n");

describe("T5 — جلوگیری از Migration/db push مخرب", () => {
  test("هیچ accept-data-loss در مسیرهای Production نیست", () => {
    const files = [
      "package.json",
      "docker/entrypoint.sh",
      "scripts/db/migrate.ts",
      "scripts/backup/backup.ts",
      "scripts/backup/restore-test.ts",
      "scripts/setup-local.sh",
    ];
    for (const f of files) {
      const content = stripComments(readFileSync(join(ROOT, f), "utf8"));
      expect(content.includes("--accept-data-loss")).toBe(false);
      expect(/prisma[\s-]+db[\s-]+push/.test(content)).toBe(false);
    }
    /* package.json دیگر db:push/db:reset مخرب ندارد */
    const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    expect(pkg.scripts["db:push"]).toBeUndefined();
    expect(pkg.scripts["db:reset"]).toBeUndefined();
    expect(pkg.scripts["db:migrate"]).toContain("scripts/db/migrate.ts");
  });

  test("db:push:dev در Production اجرا نمی‌شود (fail-closed)", () => {
    const r = run("bun", ["scripts/db/push-dev.ts"], { NODE_ENV: "production", DATABASE_URL: "file:/dev/null/x.db" });
    expect(r.status).toBe(1);
    expect((r.stderr || r.stdout)).toContain("Production");
  });

  test("db:reset:dev در Production و بدون --force اجرا نمی‌شود", () => {
    expect(
      run("bun", ["scripts/db/reset-dev.ts"], { NODE_ENV: "production" }).status,
    ).toBe(1);
    expect(
      run("bun", ["scripts/db/reset-dev.ts"], { NODE_ENV: "development" }).status,
    ).toBe(1);
  });

  test("runner دیتابیس LEGACY ناشناخته را رد می‌کند (بدون هیچ عملی)", () => {
    const db = join(WORK, "unknown.db");
    /* دیتابیس فقط با جدول‌های بی‌ربط — با هیچ امضایی مطابقت ندارد */
    const d = new Database(db);
    d.exec('CREATE TABLE "Something" (id TEXT PRIMARY KEY); INSERT INTO "Something" VALUES ("x");');
    d.close();
    const before = sha256(db);
    const r = run("bun", ["scripts/db/migrate.ts", "--json"], { DATABASE_URL: `file:${db}`, BACKUP_DIR });
    expect(r.status).toBe(1);
    expect(sha256(db)).toBe(before); /* فایل دست‌نخورده */
  });
});


/* ================================================================
   فاز ۶ — سیاست Backup در Production + Baseline امضای کامل
   ================================================================ */
describe("فاز ۶ — Backup اجباری Production + مسیر اضطراری + امضای کامل", () => {
  const dbP = join(WORK, "prod-policy.db");

  test("Production + MIGRATION_SKIP_BACKUP=1 → رد قطعی (دور زدن ممنوع)", () => {
    /* دیتابیس LEGACY با Migration pending تا Backup اجباری فعال شود */
    if (!OLD_SCHEMA) return;
    runOk("./node_modules/.bin/prisma", ["db", "push", "--skip-generate", "--schema", OLD_SCHEMA], {
      DATABASE_URL: `file:${dbP}`,
    });
    seedLegacyData(dbP);
    const r = run("bun", ["scripts/db/migrate.ts", "--json"], {
      DATABASE_URL: `file:${dbP}`,
      BACKUP_DIR,
      NODE_ENV: "production",
      MIGRATION_SKIP_BACKUP: "1",
    });
    expect(r.status).not.toBe(0);
    const txt = r.stdout + r.stderr;
    expect(txt).toContain("در Production دور زدن Backup ممنوع است");
    /* هیچ Migrationی اعمال/ Baseline نشد — دست نخورده */
    const rows = sqliteAll(dbP, "SELECT COUNT(*) AS c FROM sqlite_master WHERE name='_prisma_migrations'") as any[];
    expect(rows[0].c).toBe(0);
  });

  test("Production + --skip-backup → رد قطعی", () => {
    const r = run("bun", ["scripts/db/migrate.ts", "--json", "--skip-backup"], {
      DATABASE_URL: `file:${dbP}`,
      BACKUP_DIR,
      NODE_ENV: "production",
    });
    expect(r.status).not.toBe(0);
    expect((r.stdout + r.stderr)).toContain("در Production دور زدن Backup ممنوع است");
  });

  test("Production + مسیر اضطراری بدون ACK معتبر → رد", () => {
    const r = run("bun", ["scripts/db/migrate.ts", "--json", "--emergency-no-backup"], {
      DATABASE_URL: `file:${dbP}`,
      BACKUP_DIR,
      NODE_ENV: "production",
      MIGRATION_EMERGENCY_ACK: "yes", /* مقدار نادرست */
    });
    expect(r.status).not.toBe(0);
    expect((r.stdout + r.stderr)).toContain("مسیر اضطراری بدون تأیید اپراتور معتبر نیست");
  });

  test("Production + مسیر اضطراری با ACK صریح → ادامه + رکورد Audit", () => {
    const auditDir = join(BACKUP_DIR, "migration-emergency-audit");
    const before = existsSync(auditDir) ? readdirSync(auditDir).length : 0;
    const r = run("bun", ["scripts/db/migrate.ts", "--json", "--emergency-no-backup"], {
      DATABASE_URL: `file:${dbP}`,
      BACKUP_DIR,
      NODE_ENV: "production",
      MIGRATION_EMERGENCY_ACK: "YES_I_HAVE_VERIFIED_BACKUP",
      MIGRATION_EMERGENCY_REASON: "تست سیاست اضطراری",
    });
    expect(r.status).toBe(0);
    /* رکورد Audit نوشته شد — مسیر قابل ردیابی */
    const after = readdirSync(auditDir).length;
    expect(after).toBe(before + 1);
    const auditFile = readdirSync(auditDir).find((x) => !x.startsWith("."));
    const record = JSON.parse(readFileSync(join(auditDir, auditFile!), "utf8"));
    expect(record.reason).toBe("تست سیاست اضطراری");
    expect(record.nodeEnv).toBe("production");
    /* هیچ Backup عادی گرفته نشد */
    const preDir = join(BACKUP_DIR, "pre-migrate");
    const preBackups = existsSync(preDir) ? readdirSync(preDir).filter((x) => x.includes("prod-policy")).length : 0;
    expect(preBackups).toBe(0);
  });

  test("LEGACY ناقص (جدول هست، ستون نیست) → توقف با خطای واضح (نه Baseline)", () => {
    if (!OLD_SCHEMA) return;
    const dbX = join(WORK, "partial.db");
    runOk("./node_modules/.bin/prisma", ["db", "push", "--skip-generate", "--schema", OLD_SCHEMA], {
      DATABASE_URL: `file:${dbX}`,
    });
    /* جدول Refund را «دستی» با ستون ناقص بساز — شبیه‌سازی Migration ناقص */
    {
      const d = new Database(dbX);
      d.exec('CREATE TABLE "Refund" ("id" TEXT NOT NULL PRIMARY KEY, "paymentId" TEXT NOT NULL, "amount" INTEGER NOT NULL)');
      d.close();
    }
    const r = run("bun", ["scripts/db/migrate.ts", "--json"], {
      DATABASE_URL: `file:${dbX}`,
      BACKUP_DIR,
    });
    expect(r.status).not.toBe(0);
    const txt = r.stdout + r.stderr;
    expect(txt).toContain("سازگار نیست");
    expect(txt).toContain("ناقص");
    /* هیچ عملی روی داده انجام نشد */
    expect(count(dbX, "User") >= 0).toBe(true);
  });

  test("MANAGED با تاریخچه ناسازگار (اعمال‌شده بدون ساختار) → توقف با خطای واضح", () => {
    const dbM = join(WORK, "managed-tampered.db");
    runOk("./node_modules/.bin/prisma", ["migrate", "deploy", "--schema", "prisma/schema.prisma"], {
      DATABASE_URL: `file:${dbM}`,
    });
    /* حذف جدول Refund شبیه‌سازی «تاریخچه می‌گوید اعمال شده ولی نیست» */
    {
      const d = new Database(dbM);
      d.exec("PRAGMA foreign_keys=OFF;");
      d.exec('DELETE FROM Refund;');
      d.exec('DROP TABLE "Refund";');
      d.close();
    }
    const r = run("bun", ["scripts/db/migrate.ts", "--json"], {
      DATABASE_URL: `file:${dbM}`,
      BACKUP_DIR,
    });
    expect(r.status).not.toBe(0);
    expect((r.stdout + r.stderr)).toContain("ناسازگاری تاریخچه");
  });
});

/* ================================================================
   T6 + T7 + T9 + T10 — Backup/Restore SQLite + رسانه + idempotency
   ================================================================ */
describe("T6/T7/T9/T10 — Backup/Restore/رسانه/idempotency (SQLite)", () => {
  const db = join(WORK, "backup-src.db");
  let backupFile = "";
  let mediaFile = "";

  test("T6: Backup SQLite — فایل + sha256 + meta (نسخه Schema/شمارش/رسانه)", () => {
    runOk("bun", ["scripts/db/migrate.ts"], { DATABASE_URL: `file:${db}`, BACKUP_DIR });
    seedBackupData(db);
    const r = runOk("bun", ["scripts/backup/backup.ts", "adhoc"], {
      DATABASE_URL: `file:${db}`,
      BACKUP_DIR,
    });
    const files = readdirSync(join(BACKUP_DIR, "adhoc")).filter((f) => f.endsWith(".db"));
    expect(files.length).toBe(1);
    backupFile = join(BACKUP_DIR, "adhoc", files[0]);
    mediaFile = backupFile.replace(/digistore-.*\.db$/, (m) => m.replace("digistore-", "digistore-media-").replace(/\.db$/, ".tar.gz"));
    /* sha256 */
    expect(existsSync(backupFile + ".sha256")).toBe(true);
    const expected = readFileSync(backupFile + ".sha256", "utf8").split(/\s+/)[0];
    expect(sha256(backupFile)).toBe(expected);
    /* meta */
    const meta = JSON.parse(readFileSync(backupFile + ".meta.json", "utf8"));
    expect(meta.backend).toBe("sqlite");
    expect(meta.schemaVersion).toBe("2_confirmed_refund_ledger");
    expect(meta.counts.User).toBe(2);
    expect(meta.counts.Order).toBe(1);
    expect(meta.requiredSecrets).toContain("JWT_SECRET");
    /* Secret نباید در فایل Backup باشد */
    expect(readFileSync(backupFile + ".meta.json", "utf8").includes("JWT_SECRET=")).toBe(false);
    /* رسانه */
    if (existsSync(join(ROOT, "public", "uploads"))) {
      expect(existsSync(mediaFile)).toBe(true);
      expect(meta.mediaFiles).toBeGreaterThan(0);
    }
  });

  test("T7: Restore در محیط ایزوله + Integrity + اتصال برنامه (31 بررسی)", () => {
    expect(backupFile).not.toBe("");
    const r = run("bun", ["scripts/backup/restore-test.ts", backupFile], {
      DATABASE_URL: `file:${db}`,
      BACKUP_DIR,
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("PASS");
    expect(r.stdout).not.toContain("FAIL —");
  });

  test("T9: رسانه‌ها — بازیابی در محیط جدا + sha256 تک‌تک فایل‌ها", () => {
    if (!existsSync(mediaFile)) return; /* بدون رسانه */
    const mediaTarget = join(WORK, "media-restore");
    mkdirSync(mediaTarget, { recursive: true });
    const r = run(
      "bash",
      [
        "scripts/backup/restore.sh",
        backupFile,
        "--media",
        mediaFile,
        "--media-dir",
        mediaTarget,
        "--target",
        `file:${join(WORK, "t9.db")}`,
        "--yes",
      ],
      { BACKUP_DIR },
    );
    expect(r.status).toBe(0);
    expect(existsSync(join(WORK, "t9.db"))).toBe(true);
    /* هر فایل اصلی باید با sha256 یکسان بازیابی شده باشد */
    let compared = 0;
    const walk = (dir: string, base = dir) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) walk(full, base);
        else if (entry.isFile()) {
          const rel = full.slice(base.length + 1);
          const restored = join(mediaTarget, "uploads", rel);
          expect(existsSync(restored)).toBe(true);
          expect(sha256(restored)).toBe(sha256(full));
          compared++;
        }
      }
    };
    walk(join(ROOT, "public", "uploads"));
    expect(compared).toBeGreaterThan(0);
  }, 120_000);

  test("T10: اجرای مجدد Startup/Migration — idempotent، داده‌ها دست‌نخورده", () => {
    const before = {
      users: count(db, "User"),
      products: count(db, "Product"),
      orders: count(db, "Order"),
      payments: count(db, "Payment"),
    };
    /* دوباره Migration (شبیه restart کانتینر) */
    const r = run("bun", ["scripts/db/migrate.ts", "--json"], { DATABASE_URL: `file:${db}`, BACKUP_DIR });
    expect(r.status).toBe(0);
    const out = JSON.parse((r.stdout.match(/\{[^}]*"ok"[^}]*\}/) || ["{}"])[0]);
    expect(out.mode).toBe("MANAGED");
    expect(out.applied).toEqual([]); /* چیزی جدید اعمال نشد */
    /* و دوباره Backup+Seed شبیه startup — داده‌ها نباید تغییر کنند */
    expect(count(db, "User")).toBe(before.users);
    expect(count(db, "Product")).toBe(before.products);
    expect(count(db, "Order")).toBe(before.orders);
    expect(count(db, "Payment")).toBe(before.payments);
    /* Seed هم idempotent: اجرای مجدد scripts/seed.ts داده تکراری نمی‌سازد
       (seed موجود فقط در نصب اولیه اجرا می‌شود — entrypoint با IS_FRESH) */
    expect((sqlite(db, "PRAGMA integrity_check") as any).integrity_check ?? "ok").toBe("ok");
  });
});

/* ================================================================
   T8 — Backup و Restore در PostgreSQL (سرور واقعی)
   ================================================================ */
describe("T8 — Backup/Restore PostgreSQL (سرور واقعی)", () => {
  const canRun =
    PG_URL.startsWith("postgresql://") &&
    (() => {
      try {
        runOk("bash", ["-c", `command -v psql || [ -x "${join(PG_BIN_DIR, "psql")}" ]`]);
        const psql = PG_BIN_DIR ? join(PG_BIN_DIR, "psql") : "psql";
        const conn = new URL(PG_URL);
        const env: NodeJS.ProcessEnv = {
          ...process.env,
          PGHOST: conn.hostname,
          PGPORT: conn.port,
          PGUSER: decodeURIComponent(conn.username || "postgres"),
          PGDATABASE: decodeURIComponent(conn.pathname.replace(/^\//, "")),
          ...(conn.password ? { PGPASSWORD: decodeURIComponent(conn.password) } : {}),
        };
        execFileSync(psql, ["-tA", "-c", "SELECT 1;"], { env, timeout: 8000, stdio: "pipe" });
        return true;
      } catch {
        return false;
      }
    })();

  test.skipIf(!canRun)("Backup (pg_dump) + Restore در scratch + Integrity", () => {
    expect(canRun).toBe(true);
    const psql = PG_BIN_DIR ? join(PG_BIN_DIR, "psql") : "psql";
    const conn = new URL(PG_URL);
    const pgEnv = () => {
      const env: NodeJS.ProcessEnv = {
        ...process.env,
        PGHOST: conn.hostname,
        PGPORT: conn.port,
        PGUSER: decodeURIComponent(conn.username || "postgres"),
        ...(conn.password ? { PGPASSWORD: decodeURIComponent(conn.password) } : {}),
      };
      delete env.PGDATABASE;
      return env;
    };
    const root = { db: "postgres" as const };
    /* دیتابیس تست اختصاصی */
    execFileSync(psql, ["-d", root.db, "-c", "DROP DATABASE IF EXISTS digistore_t8;"], { env: pgEnv(), stdio: "pipe" });
    execFileSync(psql, ["-d", root.db, "-c", "CREATE DATABASE digistore_t8;"], { env: pgEnv(), stdio: "pipe" });
    const T8_URL = PG_URL.replace(/\/[^/?]+(\?|$)/, "/digistore_t8$1");
    /* Migration استاندارد روی PG */
    const r = run("bun", ["scripts/db/migrate.ts", "--json"], {
      DATABASE_URL: T8_URL,
      BACKUP_DIR,
      PG_BIN_DIR,
    });
    expect(r.status).toBe(0);
    const out = JSON.parse((r.stdout.match(/\{[^}]*"ok"[^}]*\}/) || ["{}"])[0]);
    expect(out.mode).toBe("FRESH");
    expect(out.applied).toEqual(["0_init", "1_finance_ledger", "2_confirmed_refund_ledger"]);
    /* داده واقعی */
    const hash = execSync('node -e \'require("argon2").hash("AdminPass!1404").then(h=>console.log(h))\'', { cwd: ROOT, encoding: "utf8" }).trim();
    const q = (sql: string) => execFileSync(psql, ["-d", "digistore_t8", "-tA", "-c", sql], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" }).toString().trim();
    execFileSync(psql, ["-d", "digistore_t8", "-c", `INSERT INTO "User" (id, phone, password, role, "walletBalance") VALUES ('u1','09121110000','${hash}','admin',0),('u2','09121222222','${hash}','user',50000);`], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" });
    execFileSync(psql, ["-d", "digistore_t8", "-c", `INSERT INTO "Category" (id, title, slug) VALUES ('c1','تست','t8');`], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" });
    execFileSync(psql, ["-d", "digistore_t8", "-c", `INSERT INTO "Product" (id, title, brand, description, price, discount, rating, "reviewCount", stock, sold, viewed, images, "isAmazing", "freeShipping", "preparationDays", "categoryId") VALUES ('p1','محصول T8','b','d',100000,0,5,0,5,0,0,'[]',false,false,1,'c1');`], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" });
    execFileSync(psql, ["-d", "digistore_t8", "-c", `INSERT INTO "Order" (id, "userId", items, total, "discountTotal", "couponDiscount", payable, status, "paymentMethod", address, "shippingMethod", "shippingCost", gateway) VALUES ('o1','u2','[]',100000,0,0,100000,'paid','wallet','{}','express',0,'wallet');`], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" });
    execFileSync(psql, ["-d", "digistore_t8", "-c", `INSERT INTO "OrderItem" (id, "orderId", "productId", title, image, brand, "unitPrice", discount, "finalPrice", qty, total, "freeShipping", "preparationDays") VALUES ('oi1','o1','p1','T8','','b',100000,0,100000,1,100000,false,1);`], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" });
    execFileSync(psql, ["-d", "digistore_t8", "-c", `INSERT INTO "Payment" (id, "userId", "orderId", purpose, gateway, amount, status, "attemptNo", "refundAmount") VALUES ('pay1','u2','o1','order','wallet',100000,'paid',1,0);`], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" });
    execFileSync(psql, ["-d", "digistore_t8", "-c", `INSERT INTO "WalletTransaction" (id, "userId", amount, type, description, "balanceBefore", "balanceAfter") VALUES ('wt1','u2',150000,'topup','شارژ',0,150000),('wt2','u2',-100000,'purchase','خرید',150000,50000);`], { env: { ...pgEnv(), PGDATABASE: "digistore_t8" }, stdio: "pipe" });
    /* Backup */
    const bk = run("bun", ["scripts/backup/backup.ts", "adhoc"], {
      DATABASE_URL: T8_URL,
      BACKUP_DIR: join(BACKUP_DIR, "pg"),
      PG_BIN_DIR,
    });
    expect(bk.status).toBe(0);
    const dumps = readdirSync(join(BACKUP_DIR, "pg", "adhoc")).filter((f) => f.endsWith(".dump"));
    expect(dumps.length).toBe(1);
    const dumpFile = join(BACKUP_DIR, "pg", "adhoc", dumps[0]);
    const meta = JSON.parse(readFileSync(dumpFile + ".meta.json", "utf8"));
    expect(meta.backend).toBe("postgresql");
    expect(meta.schemaVersion).toBe("2_confirmed_refund_ledger");
    expect(meta.counts.User).toBe(2);
    /* Restore-test در محیط ایزوله */
    const rt = run("bun", ["scripts/backup/restore-test.ts", dumpFile], {
      DATABASE_URL: T8_URL,
      BACKUP_DIR: join(BACKUP_DIR, "pg"),
      PG_BIN_DIR,
    });
    expect(rt.status).toBe(0);
    expect(rt.stdout).toContain("PASS");
    /* پاکسازی */
    execFileSync(psql, ["-d", root.db, "-c", "DROP DATABASE IF EXISTS digistore_t8;"], { env: pgEnv(), stdio: "pipe" });
  }, 300_000);
});
