/* ================================================================
   ابزار توسعه — Reset دیتابیس (مخرب، فقط توسعه)

   `prisma migrate reset` کل دیتابیس را می‌اندازد و Migrationها را
   از نو اعمال می‌کند. این wrapper:
     • در NODE_ENV=production هرگز اجرا نمی‌شود (fail-closed)
     • فقط با فلگ صریح --force اجرا می‌شود
     • قبل از اجرا یک Backup از وضعیت فعلی (SQLite) می‌گیرد
   ================================================================ */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { loadProjectEnv } from "../../src/lib/env";

loadProjectEnv();

if (process.env.NODE_ENV === "production") {
  console.error("[db:reset:dev] ⛔ Reset دیتابیس در Production ممنوع است.");
  process.exit(1);
}
if (!process.argv.includes("--force")) {
  console.error(
    "[db:reset:dev] ⛔ این عملیات کل داده‌ها را حذف می‌کند.\n" +
      "   اگر مطمئنید، اجرا کنید: bun run db:reset:dev -- --force",
  );
  process.exit(1);
}

/* Backup ایمنی از SQLite قبل از Reset (اگر فایل موجود و سالم است) */
const url = process.env.DATABASE_URL || "";
if (url.startsWith("file:")) {
  const dbFile = url.replace(/^file:/, "");
  if (fs.existsSync(dbFile) && fs.statSync(dbFile).size > 0) {
    const out = path.join("backups", "pre-reset", `digistore-pre-reset-${Date.now()}.db`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const { Database } = await import("bun:sqlite");
    const db = new Database(dbFile, { readonly: true });
    try {
      db.exec("VACUUM INTO '" + out.replace(/'/g, "''") + "'");
      console.log(`[db:reset:dev] 🛡 Backup وضعیت فعلی: ${out}`);
    } finally {
      db.close();
    }
  }
}

const PRISMA = path.join("node_modules", ".bin", "prisma");
console.log("[db:reset:dev] Reset و اعمال مجدد همه Migrationها…");
execFileSync(PRISMA, ["migrate", "reset", "--force", "--skip-generate"], {
  stdio: "inherit",
  env: { ...process.env },
});
