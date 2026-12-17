import type { NextRequest } from "next/server";

/* ================================================================
   IP واقعی کلاینت — با اعتماد فقط به Proxyهای شناخته‌شده (Phase 6.4)
   ================================================================
   مسئله: x-forwarded-for را نمی‌توان کورکورانه باور گرفت —
   این هدر توسط کلاینت هم قابل جعل است.

   راه‌حل (الگوی express «trust proxy»):
   • TRUSTED_PROXIES  → فهرست CIDR/IP پروکسی‌های جلوی برنامه
                        (مثل 127.0.0.1,10.0.0.0/8,172.16.0.0/12)
   • TRUST_PROXY_DEPTH → تعداد hopهای قابل‌اعتماد (پیش‌فرض: تعداد
                        ورودی‌های TRUSTED_PROXIES)

   زنجیره XFF از راست پر می‌شود: [client, proxy1, proxy2]
   راست‌ترین = نزدیک‌ترین پروکسی. IP کلاینت = عضو شماره
   (طول - 1 - depth) از چپ. اگر پروکسی شناخته‌شده‌ای تنظیم
   نشده باشد، XFF هرگز باور نمی‌شود (fail-closed) و فقط IP
   سوکت مستقیم (خارج از دسترس Route Handler) → «local».

   تنظیم تولید (نمونه Nginx):
     proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
   و در .env برنامه:
     TRUSTED_PROXIES=10.0.0.0/8,172.16.0.0/12
     TRUST_PROXY_DEPTH=1
   ================================================================ */

function parseCidrs(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const TRUSTED_PROXIES = parseCidrs(process.env.TRUSTED_PROXIES);
const TRUST_PROXY_DEPTH = Number(process.env.TRUST_PROXY_DEPTH ?? (TRUSTED_PROXIES.length || 0));

/** آیا IP در یکی از بازه‌های مجاز است؟ (IPv4 CIDR + تطبیق دقیق + IPv6 ساده) */
export function ipInCidrs(ip: string, cidrs: string[]): boolean {
  if (!ip || cidrs.length === 0) return false;
  for (const cidr of cidrs) {
    if (!cidr.includes("/")) {
      if (ip === cidr) return true;
      continue;
    }
    const [base, bitsStr] = cidr.split("/");
    const bits = Number(bitsStr);
    if (Number.isNaN(bits)) continue;

    if (base.includes(".") && ip.includes(".")) {
      // IPv4
      const a = ipv4ToLong(ip);
      const b = ipv4ToLong(base);
      if (a == null || b == null) continue;
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      if ((a & mask) === (b & mask)) return true;
    } else {
      // IPv6 — تطبیق پیشوند ساده (نرمال‌سازی مقدماتی)
      const a = normalizeIpv6(ip);
      const b = normalizeIpv6(base);
      if (!a || !b) continue;
      const nibbles = Math.min(128, Math.max(0, bits));
      const bytes = Math.floor(nibbles / 16);
      if (a.slice(0, bytes).join("") === b.slice(0, bytes).join("")) return true;
    }
  }
  return false;
}

function ipv4ToLong(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!Number.isInteger(v) || v < 0 || v > 255) return null;
    n = (n << 8) + v;
  }
  return n >>> 0;
}

/** نرمال‌سازی IPv6 به ۸ گروه هگز ۴نویسه‌ای — برای مقایسه پیشوند */
export function normalizeIpv6(ip: string): string[] | null {
  const clean = ip.replace(/^\[|\]$/g, "").split("%")[0];
  if (!clean.includes(":")) return null;
  const halves = clean.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves[1] !== undefined ? (halves[1] ? halves[1].split(":") : []) : [];
  const missing = 8 - head.length - tail.length;
  const groups = missing > 0 ? [...head, ...Array(missing).fill("0"), ...tail] : [...head, ...tail];
  return groups.map((g) => g.padStart(4, "0").toLowerCase());
}

/** آیا اصلاً پروکسی قابل‌اعتمادی تنظیم شده؟ */
export function proxyTrustConfigured(): boolean {
  return TRUSTED_PROXIES.length > 0;
}

/**
 * IP کلاینت برای Rate-Limit / Audit.
 * • بدون XFF → «local» (اتصال مستقیم)
 * • با XFF ولی بدون تنظیم TRUSTED_PROXIES → «local» (XFF جعلی ممکن است — fail-closed)
 * • با XFF + تنظیم معتبر → عضو صحیح زنجیره پس از حذف hopهای مطمئن
 */
export function getClientIp(req: NextRequest): string {
  const xff = req.headers.get("x-forwarded-for");
  const xRealIp = req.headers.get("x-real-ip");

  if (!proxyTrustConfigured()) {
    /* بدون پروکسی قابل‌اعتماد، هیچ هدر IP‌ای باور نمی‌شود */
    return "local";
  }

  if (xff) {
    const chain = xff.split(",").map((s) => s.trim()).filter(Boolean);
    if (chain.length === 0) return "local";

    /* عمق اعتماد: تعداد hopهای جلوی برنامه (حداکثر طول زنجیره) */
    const depth = Math.max(0, Math.min(TRUST_PROXY_DEPTH, chain.length - 1));
    /* راست‌ترین عضوها باید پروکسی‌های شناخته‌شده باشند */
    const proxyHops = chain.slice(chain.length - depth);
    const trusted = proxyHops.every((hop) => ipInCidrs(hop, TRUSTED_PROXIES));
    if (!trusted) return "local";

    const idx = chain.length - 1 - depth;
    return chain[Math.max(0, idx)] || "local";
  }

  /* x-real-ip فقط وقتی معتبر است که از پروکسی قابل‌اعتماد آمده باشد؛
     چون peer را در Route Handler نمی‌بینیم، عمق صفر یعنی خود پروکسی ناشناس → محتاط */
  if (xRealIp && TRUST_PROXY_DEPTH === 0 && ipInCidrs(xRealIp, TRUSTED_PROXIES)) {
    return xRealIp;
  }
  return "local";
}
