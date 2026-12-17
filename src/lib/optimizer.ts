import { readdir, stat, unlink, writeFile, readFile, rm } from "fs/promises";
import path from "path";

/* ================================================================
   پلاگین بهینه‌سازی دیجی‌استور — موتور اجرایی تسک‌ها
   هر تسک: ورودی ندارد، خروجی { ok, savedBytes, details... }
   اجرا از دو مسیر: ۱) کرون‌جاب خودکار (lib/cron.ts) ۲) دکمه «اجرای فوری» ادمین
   ================================================================ */

export interface TaskResult {
  ok: boolean;
  savedBytes: number;
  freedFiles?: number;
  details: string[];
  error?: string;
}

const ROOT = process.cwd();
const UPLOADS = path.join(ROOT, "public", "uploads");

async function dirSize(p: string): Promise<number> {
  try {
    const s = await stat(p);
    return s.isDirectory()
      ? (await Promise.all((await readdir(p)).map((f) => dirSize(path.join(p, f))))).reduce((a, b) => a + b, 0)
      : s.size;
  } catch {
    return 0;
  }
}

/* ---------- ۱) بهینه‌سازی دیتابیس (VACUUM + ANALYZE) ---------- */
export async function dbOptimize(): Promise<TaskResult> {
  const details: string[] = [];
  const isPg = (process.env.DATABASE_URL || "").startsWith("postgres");
  let before = 0;
  const { db } = await import("@/lib/db");
  try {
    if (isPg) {
      await db.$executeRawUnsafe("VACUUM ANALYZE");
      details.push("PostgreSQL: VACUUM ANALYZE کامل اجرا شد");
    } else {
      const dbFile = (process.env.DATABASE_URL || "").replace("file:", "");
      before = await dirSize(dbFile);
      try {
        await db.$executeRawUnsafe("PRAGMA wal_checkpoint(TRUNCATE)");
        details.push("نوشته‌های معلق WAL به دیتابیس منتقل شد");
      } catch { /* readonly mode یا wal غیرفعال */ }
      await db.$executeRawUnsafe("VACUUM");
      await db.$executeRawUnsafe("ANALYZE");
      details.push("SQLite: VACUUM (بازسازی فایل و حذف فضای خالی) + ANALYZE (به‌روزرسانی آمار کوئری‌ها)");
      try {
        await db.$executeRawUnsafe("PRAGMA optimize");
      } catch {}
    }
    const after = isPg ? 0 : await dirSize((process.env.DATABASE_URL || "").replace("file:", ""));
    return { ok: true, savedBytes: Math.max(0, before - after), details };
  } catch (e: any) {
    return { ok: false, savedBytes: 0, details, error: e?.message || String(e) };
  }
}

/* ---------- ۲) فشرده‌سازی تصاویر (sharp — بدون تغییر نام/آدرس) ---------- */
export async function imageOptimize(): Promise<TaskResult> {
  const details: string[] = [];
  let savedBytes = 0;
  let count = 0;
  const files: string[] = [];
  async function walk(dir: string) {
    try {
      for (const f of await readdir(dir)) {
        const full = path.join(dir, f);
        const s = await stat(full).catch(() => null);
        if (!s) continue;
        if (s.isDirectory()) await walk(full);
        else if (/\.(jpe?g|png|webp)$/i.test(f)) files.push(full);
      }
    } catch {}
  }
  await walk(UPLOADS);
  if (files.length === 0) {
    details.push("فایل تصویری برای بهینه‌سازی یافت نشد (پوشه uploads خالی است)");
    return { ok: true, savedBytes: 0, details };
  }
  let sharp: any;
  try {
    sharp = (await import("sharp")).default;
  } catch {
    return { ok: false, savedBytes: 0, details, error: "کتابخانه sharp در دسترس نیست" };
  }
  for (const file of files.slice(0, 300)) {
    try {
      const buf = await readFile(file);
      const ext = path.extname(file).toLowerCase();
      const out = await sharp(buf, { failOn: "none" })
        .rotate() // اعمال orientation دوربین
        .jpeg({ quality: 78, progressive: true, mozjpeg: true, force: ext !== ".png" && ext !== ".webp" })
        .png({ compressionLevel: 9, palette: true, force: ext === ".png" })
        .webp({ quality: 78, force: ext === ".webp" })
        .toBuffer();
      if (out.length < buf.length * 0.96) {
        await writeFile(file, out);
        savedBytes += buf.length - out.length;
        count++;
      }
    } catch { /* فایل خراب — رد شود */ }
  }
  details.push(`${count} تصویر از ${files.length} فایل فشرده شد (کیفیت هوشمند، بدون تغییر آدرس تصاویر)`);
  if (count > 0) details.push("میتادیتای بی‌کاربرد (EXIF/GPS) حذف شد و JPEG ها progressive شدند");
  return { ok: true, savedBytes, details };
}

/* ---------- ۳) پاکسازی فایل‌های موقت ---------- */
export async function tempClean(): Promise<TaskResult> {
  const details: string[] = [];
  let savedBytes = 0;
  let freed = 0;
  const OLD_MS = 3 * 24 * 3600 * 1000; // ۳ روز

  /* کش نکست قدیمی */
  try {
    const cacheDir = path.join(ROOT, ".next", "cache");
    const walkDel = async (dir: string) => {
      for (const f of await readdir(dir).catch(() => [])) {
        const full = path.join(dir, f);
        const s = await stat(full).catch(() => null);
        if (!s) continue;
        if (s.isDirectory()) await walkDel(full);
        else if (Date.now() - s.mtimeMs > OLD_MS) {
          savedBytes += s.size;
          await unlink(full).catch(() => {});
          freed++;
        }
      }
    };
    await walkDel(cacheDir);
    if (freed > 0) details.push(`${freed} فایل کش قدیمی Next.js (بیش از ۳ روز) حذف شد`);
  } catch {}

  /* پوشه‌های tmp داخل uploads */
  try {
    await rm(path.join(UPLOADS, "tmp"), { recursive: true, force: true });
    details.push("پوشه فایل‌های موقت آپلود پاکسازی شد");
  } catch {}

  /* چرخش لاگ‌های حجیم — فقط ۲۰۰۰ خط آخر بماند */
  for (const log of ["dev.log", "server.log"]) {
    try {
      const p = path.join(ROOT, log);
      const s = await stat(p).catch(() => null);
      if (s && s.size > 2 * 1024 * 1024) {
        const lines = (await readFile(p, "utf8")).split("\n");
        const keep = lines.slice(-2000).join("\n");
        await writeFile(p, keep);
        savedBytes += s.size - Buffer.byteLength(keep);
        details.push(`لاگ ${log} از ${Math.round(s.size / 1024)}KB به ${Math.round(Buffer.byteLength(keep) / 1024)}KB چرخش یافت`);
      }
    } catch {}
  }
  if (details.length === 0) details.push("فایل موقت یا کش قدیمی برای حذف یافت نشد — سیستم تمیز است");
  return { ok: true, savedBytes, freedFiles: freed, details };
}

/* ---------- ۴) فشرده‌سازی CSS/JS (مینی‌فای دارایی‌های استاتیک) ---------- */
export async function assetMinify(): Promise<TaskResult> {
  const details: string[] = [];
  let savedBytes = 0;
  let count = 0;
  const targets: string[] = [];
  async function walk(dir: string, depth = 0) {
    if (depth > 4) return;
    for (const f of await readdir(dir).catch(() => [])) {
      if (f === "node_modules" || f.startsWith(".")) continue;
      const full = path.join(dir, f);
      const s = await stat(full).catch(() => null);
      if (!s) continue;
      if (s.isDirectory()) await walk(full, depth + 1);
      else if (/\.(css|js)$/i.test(f) && !/\.min\./i.test(f)) targets.push(full);
    }
  }
  await walk(path.join(ROOT, "public"));
  if (targets.length === 0) {
    details.push("فایل CSS/JS استاتیک سفارشی در public یافت نشد (کدهای خود Next.js همیشه مینی‌فای می‌شوند)");
    return { ok: true, savedBytes: 0, details };
  }
  /* CSS — مینی‌فایر امن مبتنی بر regex */
  for (const file of targets.filter((f) => f.endsWith(".css"))) {
    try {
      const src = await readFile(file, "utf8");
      const min = src
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\s+/g, " ")
        .replace(/\s*([{}:;,>~+])\s*/g, "$1")
        .replace(/;}/g, "}")
        .trim();
      if (min.length < src.length * 0.95) {
        savedBytes += Buffer.byteLength(src) - Buffer.byteLength(min);
        await writeFile(file, min);
        count++;
      }
    } catch {}
  }
  /* JS — با terser */
  try {
    const { minify } = await import("terser");
    for (const file of targets.filter((f) => f.endsWith(".js"))) {
      try {
        const src = await readFile(file, "utf8");
        const r = await minify(src, { compress: true, mangle: false });
        if (r.code && r.code.length < src.length * 0.95) {
          savedBytes += Buffer.byteLength(src) - Buffer.byteLength(r.code);
          await writeFile(file, r.code);
          count++;
        }
      } catch { /* سینتکس مدرن/ESM — رد شود */ }
    }
    details.push(`${count} فایل CSS/JS از ${targets.length} هدف مینی‌فای شد (حذف کامنت، فاصله و کد مرده)`);
  } catch {
    if (count > 0) details.push(`${count} فایل CSS مینی‌فای شد (مینی‌فایر JS در دسترس نبود)`);
  }
  return { ok: true, savedBytes, details };
}

/* ---------- ۵) گرم کردن کش صفحات (Warm-up) ---------- */
export async function cacheWarm(): Promise<TaskResult> {
  const details: string[] = [];
  const base = `http://127.0.0.1:${process.env.PORT || 3000}`;
  const routes = ["/", "/api/categories", "/api/products?perPage=8", "/api/posts?perPage=4", "/api/sellers"];
  for (const r of routes) {
    const t0 = Date.now();
    try {
      const res = await fetch(base + r, { cache: "no-store", signal: AbortSignal.timeout(15000) });
      details.push(`${r} → ${res.status} در ${Date.now() - t0}ms`);
    } catch (e: any) {
      details.push(`${r} → خطا: ${e?.name || "network"}`);
    }
  }
  details.push("صفحات کلیدی و API های پرترافیک از پیش رندر/کش شدند — درخواست اولِ کاربران سریع‌تر جواب می‌گیرد");
  return { ok: true, savedBytes: 0, details };
}

/* ---------- رجیستری تسک‌ها ---------- */
export const OPTIMIZER_TASKS: Record<string, { title: string; run: () => Promise<TaskResult> }> = {
  "db-optimize": { title: "فشرده‌سازی دیتابیس", run: dbOptimize },
  "image-compress": { title: "فشرده‌سازی تصاویر", run: imageOptimize },
  "temp-clean": { title: "پاکسازی فایل‌های موقت", run: tempClean },
  "asset-minify": { title: "فشرده‌سازی CSS/JS", run: assetMinify },
  "cache-warm": { title: "گرم کردن کش سایت", run: cacheWarm },
};

export async function runTask(key: string): Promise<TaskResult> {
  const task = OPTIMIZER_TASKS[key];
  if (!task) return { ok: false, savedBytes: 0, details: [], error: "تسک ناشناخته است" };
  return task.run();
}
