/* بررسی ناسازگاری دفتر کل کیف پول در دیتابیس فعلی */
import fs from "fs";
import path from "path";
import { loadProjectEnv } from "../src/lib/env";

loadProjectEnv();
const dbPath = (process.env.DATABASE_URL || "").replace("file:", "");
const { Database } = await import("bun:sqlite");
const db = new Database(dbPath, { readonly: true });

const rows = db
  .query(
    `SELECT u.id, u.phone, u.walletBalance AS balance,
            COALESCE((SELECT SUM(amount) FROM WalletTransaction w WHERE w.userId = u.id), 0) AS ledger,
            (SELECT COUNT(*) FROM WalletTransaction w WHERE w.userId = u.id) AS ntx
     FROM "User" u
     WHERE u.walletBalance <> COALESCE((SELECT SUM(amount) FROM WalletTransaction w WHERE w.userId = u.id), 0)`
  )
  .all() as { id: string; phone: string; balance: number; ledger: number; ntx: number }[];

console.log(`ناسازگار: ${rows.length} کاربر`);
for (const r of rows) {
  console.log(`  ${r.phone}: مانده=${r.balance} دفتر=${r.ledger} (${r.ntx} تراکنش) — اختلاف ${r.balance - r.ledger}`);
}

// آخرین تراکنش‌های یکی از این کاربران برای تشخیص منشأ
if (rows.length) {
  console.log("\nتراکنش‌های نخستین کاربر ناسازگار:");
  const txs = db
    .query(`SELECT type, amount, description, createdAt FROM WalletTransaction WHERE userId = ? ORDER BY createdAt LIMIT 8`)
    .all(rows[0].id) as any[];
  for (const t of txs) console.log(`  ${t.type} ${t.amount} — ${t.description}`);
}
db.close();
