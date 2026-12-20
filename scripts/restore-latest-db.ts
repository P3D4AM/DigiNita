/**
 * بازیابی فوری دیتابیس از آخرین snapshot امن (git یا backup)
 *
 * این اسکریپت بعد از هر حادثه از دست رفتن داده در یک ثانیه DB را برمی‌گرداند.
 * ترتیب جستجو:
 *   1. آخرین snapshot داخل git (db/custom.db — کامیت‌شده با -f)
 *   2. جدیدترین فایل backups/daily/*.db
 *
 * اجرا:  bun run scripts/restore-latest-db.ts
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, copyFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DB_PATH = join(process.cwd(), 'db', 'custom.db');

function fromGit(): boolean {
  try {
    const sha = execSync('git ls-tree HEAD db/custom.db', { encoding: 'utf8' }).split(/\s+/)[2];
    if (!sha) return false;
    const size = Number(execSync(`git cat-file -s ${sha}`, { encoding: 'utf8' }).trim());
    if (size < 100_000) return false; // دیتابیس خالی/خرید — رد
    execSync(`git cat-file blob ${sha} > ${DB_PATH}`);
    console.log(`✅ از git snapshot بازیابی شد (${(size / 1024).toFixed(0)}KB)`);
    return true;
  } catch {
    return false;
  }
}

function fromBackups(): boolean {
  const dir = join(process.cwd(), 'backups', 'daily');
  if (!existsSync(dir)) return false;
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.db'))
    .map((f) => ({ f, m: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.m - a.m);
  if (!files.length) return false;
  const src = join(dir, files[0].f);
  if (statSync(src).size < 100_000) return false;
  copyFileSync(src, DB_PATH);
  console.log(`✅ از backup بازیابی شد: ${files[0].f}`);
  return true;
}

function counts(): string {
  try {
    return execSync('bun run scripts/check-db-counts.ts', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .split('\n')
      .find((l) => l.trim().startsWith('{')) ?? '(خروجی JSON شمارش پیدا نشد)';
  } catch {
    return '(شمارش ناموفق — دستی بررسی کنید)';
  }
}

if (fromGit() || fromBackups()) {
  console.log('شمارش رکوردها:', counts());
  console.log('⚠️  اگر schema تغییر کرده: bun run db:migrate && bun run scripts/backup/reconcile-ledger.ts');
} else {
  console.error('❌ هیچ منبع بازیابی‌ای پیدا نشد (نه git snapshot، نه backup)');
  process.exit(1);
}
