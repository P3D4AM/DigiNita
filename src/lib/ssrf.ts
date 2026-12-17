/* ================================================================
   SSRF Guard — اعتبارسنجی مقصدهای خروجی (Outbound SSRF Protection)
   ----------------------------------------------------------------
   دفاع‌ها:
   • IPv4 و IPv6 و IPv4-mapped IPv6 بررسی می‌شوند (loopback، شبکه
     خصوصی، link-local، CGNAT، multicast، رزروشده، metadata).
   • دامنه‌ها با DNS resolve می‌شوند و «هر» آدرس دریافتی باید عمومی
     باشد (نه فقط نام میزبان).
   • DNS Rebinding: آدرس validate‌شده pin می‌شود و اتصال دقیقاً به
     همان IP انجام می‌شود (lookup override) — بین check و connect
     جای تعویض DNS نمی‌ماند.
   • Redirectها به‌طور پیش‌فرض دنبال نمی‌شوند؛ اگر دنبال شوند، هر
     مقصد جدید مجدداً با همین اعتبارسنجی کامل بررسی می‌شود.
   • Timeout و سقف حجم پاسخ رعایت می‌شود.
   ================================================================ */

import http from "http";
import https from "https";
import { lookup as dnsLookup } from "dns/promises";
import { normalizeIpv6 } from "@/lib/net";

export interface LookupAddress {
  address: string;
  family: number;
}

export type DnsLookupFn = (
  hostname: string
) => Promise<LookupAddress[]>;

const defaultLookup: DnsLookupFn = async (hostname) => {
  const results = await dnsLookup(hostname, { all: true, verbatim: true });
  return results.map((r) => ({ address: r.address, family: r.family }));
};

/* ---------------- طبقه‌بندی IP ---------------- */

function ipv4ToLong(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = (n << 8) + v;
  }
  return n >>> 0;
}

function ipv4InCidr(ipLong: number, base: string, bits: number): boolean {
  const baseLong = ipv4ToLong(base);
  if (baseLong == null) return false;
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipLong & mask) === (baseLong & mask);
}

const IPV4_UNSAFE_CIDRS: [string, number, string][] = [
  ["0.0.0.0", 8, "unspecified"],
  ["10.0.0.0", 8, "private"],
  ["100.64.0.0", 10, "CGNAT"],
  ["127.0.0.0", 8, "loopback"],
  ["169.254.0.0", 16, "link-local/metadata"],
  ["172.16.0.0", 12, "private"],
  ["192.0.0.0", 24, "IETF-protocol"],
  ["192.0.2.0", 24, "TEST-NET-1"],
  ["192.88.99.0", 24, "6to4-relay"],
  ["192.168.0.0", 16, "private"],
  ["198.18.0.0", 15, "benchmark"],
  ["198.51.100.0", 24, "TEST-NET-2"],
  ["203.0.113.0", 24, "TEST-NET-3"],
  ["224.0.0.0", 4, "multicast"],
  ["240.0.0.0", 4, "reserved"],
];

/** IPv4 نامعتبر/نامطبوع مثل 0177.0.0.1، 0x7f.1، 2130706433، 127.1 */
function parseLooseIpv4(hostname: string): string | null {
  if (!/^[\d.]+$/.test(hostname)) return null;
  const parts = hostname.split(".");
  if (parts.length === 0 || parts.length > 4) return null;

  const values: number[] = [];
  for (const part of parts) {
    if (part === "") return null;
    let v: number;
    if (/^0[xX][0-9a-fA-F]+$/.test(part)) v = parseInt(part.slice(2), 16);
    else if (/^\d+$/.test(part)) {
      if (/^0\d+/.test(part)) v = parseInt(part, 8); /* octal مثل 0177 */
      else v = parseInt(part, 10);
    } else return null;
    if (!Number.isInteger(v) || v < 0 || v > 0xffffffff) return null;
    values.push(v);
  }

  /* inet_aton: قسمت آخر باقی بایت‌ها را می‌پوشاند (127.1 → 127.0.0.1) */
  const last = values.pop() as number;
  if (last > 0xffffffff >> ((values.length) * 8)) return null;
  const bytes = [...values.map((v) => v & 0xff)];
  const remaining = 4 - bytes.length;
  for (let i = remaining - 1; i >= 0; i--) {
    bytes.push((last >>> (i * 8)) & 0xff);
  }
  return bytes.join(".");
}

/** آیا آدرس IPv4 (استاندارد) ناامن است؟ */
export function isUnsafeIpv4(ip: string): boolean {
  const ipLong = ipv4ToLong(ip);
  if (ipLong == null) return true; /* ناقص = ناامن */
  for (const [base, bits] of IPV4_UNSAFE_CIDRS) {
    if (ipv4InCidr(ipLong, base, bits)) return true;
  }
  /* آدرس‌های.Broadcast هر شبکه هم رزروشده‌اند */
  return false;
}

/** گسترش کامل IPv6 به ۸ گروه — با پشتیبانی IPv4 انتهایی (::ffff:1.2.3.4) */
function expandIpv6(raw: string): string[] | null {
  let clean = raw.replace(/^\[|\]$/g, "").split("%")[0];
  if (!clean.includes(":")) return null;

  /* بخش IPv4 انتهایی → دو گروه هگز تبدیل می‌شود */
  const v4Match = clean.match(/^(.*:)((\d{1,3}\.){3}\d{1,3})$/);
  if (v4Match) {
    const parts = v4Match[2].split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    const hi = ((parts[0] << 8) | parts[1]).toString(16).padStart(4, "0");
    const lo = ((parts[2] << 8) | parts[3]).toString(16).padStart(4, "0");
    clean = `${v4Match[1]}${hi}:${lo}`;
  }

  return normalizeIpv6(clean);
}

/** آیا آدرس IPv6 ناامن است؟ (شامل IPv4-mapped، 6to4، NAT64) */
export function isUnsafeIpv6(raw: string): boolean {
  const groups = expandIpv6(raw);
  if (!groups) return true; /* قابل تجزیه نیست = ناامن */

  const first = parseInt(groups[0], 16);
  const second = parseInt(groups[1], 16);

  /* ::/128 (unspecified) و ::1/128 (loopback) */
  if (groups.every((g) => g === "0000")) return true;
  if (groups[0] === "0000" && groups.slice(1, 7).every((g) => g === "0000") && groups[7] === "0001") return true;

  /* fc00::/7 — unique-local */
  if ((first & 0xfe00) === 0xfc00) return true;
  /* fe80::/10 — link-local (شامل metadata در برخی محیط‌ها) */
  if ((first & 0xffc0) === 0xfe80) return true;
  /* ff00::/8 — multicast */
  if ((first & 0xff00) === 0xff00) return true;
  /* 100::/64 — discard-only */
  if (first === 0x0100 && groups.slice(1, 8).every((g) => g === "0000")) return true;
  /* 2001:db8::/32 — مستندات */
  if (first === 0x2001 && second === 0x0db8) return true;

  /* ::ffff:0:0/96 — IPv4-mapped → آدرس IPv4 داخلی را ببین */
  if (groups.slice(0, 5).every((g) => g === "0000") && groups[5] === "ffff") {
    const first16 = parseInt(groups[6], 16);
    const last8 = parseInt(groups[7], 16);
    const embedded = `${(first16 >> 8) & 0xff}.${first16 & 0xff}.${(last8 >> 8) & 0xff}.${last8 & 0xff}`;
    if (isUnsafeIpv4(embedded)) return true;
  }

  /* 6to4 (2002::/16) و NAT64 (64:ff9b::/96) — آدرس IPv4 تعبیه‌شده */
  if (first === 0x2002) {
    const g2 = parseInt(groups[2], 16);
    const v4 = `${(second >> 8) & 0xff}.${second & 0xff}.${(g2 >> 8) & 0xff}.${g2 & 0xff}`;
    if (isUnsafeIpv4(v4)) return true;
  }
  if (first === 0x0064 && second === 0xff9b) {
    const g6 = parseInt(groups[6], 16);
    const g7 = parseInt(groups[7], 16);
    const v4 = `${(g6 >> 8) & 0xff}.${g6 & 0xff}.${(g7 >> 8) & 0xff}.${g7 & 0xff}`;
    if (isUnsafeIpv4(v4)) return true;
  }

  return false;
}

/** طبقه‌بندی یک آدرس IP (v4 یا v6) — فقط IP، نه hostname */
export function isUnsafeIp(ip: string): boolean {
  if (!ip) return true;
  const clean = ip.replace(/^\[|\]$/g, "").split("%")[0];
  if (clean.includes(":")) return isUnsafeIpv6(clean);
  return isUnsafeIpv4(clean);
}

/** نام‌های میزبان همیشه ناامن (حتی قبل از DNS) */
const UNSAFE_HOSTNAMES = new Set([
  "localhost", "localhost.localdomain", "local", "localdomain",
  "ip6-localhost", "ip6-loopback", "metadata", "metadata.google.internal",
  "instance-data", "169.254.169.254", "0.0.0.0",
]);

/* ---------------- اعتبارسنجی URL خروجی ---------------- */

export interface OutboundUrlCheck {
  ok: boolean;
  reason?: string;
  url?: URL;
  addresses?: LookupAddress[];
  pinned?: LookupAddress;
}

export interface ValidateUrlOptions {
  /** فقط تست — شبکه داخلی را مجاز می‌کند */
  allowPrivateNetwork?: boolean;
  /** تزریق lookup جایگزین (تست DNS rebinding) */
  lookup?: DnsLookupFn;
}

/**
 * اعتبارسنجی کامل یک URL خروجی:
 *  1) فقط http/https
 *  2) بدون userinfo
 *  3) hostname نباید literal ناامن یا نام رزروشده باشد
 *  4) DNS resolve؛ «هر» آدرس باید عمومی باشد
 * خروجی: آدرس validate‌شده (pin) برای اتصال
 */
export async function validateOutboundUrl(
  rawUrl: string,
  opts: ValidateUrlOptions = {}
): Promise<OutboundUrlCheck> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "URL_INVALID" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { ok: false, reason: "PROTOCOL_FORBIDDEN", url };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "URL_CREDENTIALS_FORBIDDEN", url };
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!hostname) return { ok: false, reason: "HOSTNAME_EMPTY", url };

  if (UNSAFE_HOSTNAMES.has(hostname) || hostname.endsWith(".localhost") || hostname.endsWith(".internal")) {
    return { ok: false, reason: "HOSTNAME_UNSAFE", url };
  }

  /* IP literal (شامل فرم‌های اکتال/هکس/کوتاه) */
  const literalV4 = parseLooseIpv4(hostname);
  if (literalV4 || /^[\d.]+$/.test(hostname)) {
    const ip = literalV4 || hostname;
    if (!opts.allowPrivateNetwork && isUnsafeIpv4(ip)) {
      return { ok: false, reason: "IP_UNSAFE", url, addresses: [{ address: ip, family: 4 }] };
    }
    return { ok: true, url, addresses: [{ address: ip, family: 4 }], pinned: { address: ip, family: 4 } };
  }
  if (hostname.includes(":")) {
    if (!opts.allowPrivateNetwork && isUnsafeIpv6(hostname)) {
      return { ok: false, reason: "IP_UNSAFE", url, addresses: [{ address: hostname, family: 6 }] };
    }
    return { ok: true, url, addresses: [{ address: hostname, family: 6 }], pinned: { address: hostname, family: 6 } };
  }

  /* دامنه — resolve و بررسی همه آدرس‌ها */
  const lookup = opts.lookup || defaultLookup;
  let addresses: LookupAddress[];
  try {
    addresses = await lookup(hostname);
  } catch {
    return { ok: false, reason: "DNS_RESOLUTION_FAILED", url };
  }
  if (!addresses || addresses.length === 0) {
    return { ok: false, reason: "DNS_EMPTY", url };
  }

  for (const addr of addresses) {
    if (isUnsafeIp(addr.address)) {
      return { ok: false, reason: "IP_UNSAFE", url, addresses };
    }
  }

  /* pin: اولین آدرس عمومی validate‌شده — اتصال دقیقاً به همین IP */
  return { ok: true, url, addresses, pinned: addresses[0] };
}

/* ---------------- درخواست امن (safe fetch) ---------------- */

export interface SafeFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Buffer;
  /** مهلت کل درخواست (پیش‌فرض 10s) */
  timeoutMs?: number;
  /** سقف حجم پاسخ (پیش‌فرض 1MB) */
  maxBytes?: number;
  /** دنبال‌کردن redirect — پیش‌فرض خاموش (fail-safe) */
  followRedirects?: boolean;
  /** حداکثر redirect (پیش‌فرض 3) */
  maxRedirects?: number;
  lookup?: DnsLookupFn;
  /** فقط تست */
  allowPrivateNetwork?: boolean;
}

export interface SafeFetchResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
  truncated: boolean;
  finalUrl: string;
}

/** خطای SSRF — پیام عمومی، مقصد افشا نمی‌شود */
export class SsrfBlockedError extends Error {
  code = "SSRF_BLOCKED";
  reason: string;
  constructor(reason: string) {
    super(`SSRF_BLOCKED: ${reason}`);
    this.reason = reason;
  }
}

function requestOnce(
  url: URL,
  pinned: LookupAddress,
  opts: SafeFetchOptions
): Promise<SafeFetchResponse> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const lib = isHttps ? https : http;
    const port = url.port ? Number(url.port) : isHttps ? 443 : 80;
    const path = `${url.pathname === "" ? "/" : url.pathname}${url.search}`;

    const timeoutMs = opts.timeoutMs ?? 10_000;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let settled = false;

    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };
    const ok = (v: SafeFetchResponse) => finish(() => resolve(v));
    const fail = (e: Error) => finish(() => reject(e));

    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port,
        path,
        method: opts.method || "GET",
        headers: opts.headers,
        /* DNS pinning — اتصال فقط به آدرس validate‌شده */
        lookup: (_hostname: string, options: any, callback: any) => {
          if (typeof options === "function") {
            callback = options;
            options = {};
          }
          callback(null, pinned.address, pinned.family);
        },
        family: pinned.family,
        /* SNI/CN درست برای https */
        ...(isHttps ? { servername: url.hostname } : {}),
      } as https.RequestOptions,
      (res) => {
        const chunks: Buffer[] = [];
        let truncated = false;
        const maxBytes = opts.maxBytes ?? 1024 * 1024;

        const snapshot = (): SafeFetchResponse => ({
          status: res.statusCode || 0,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8"),
          truncated,
          finalUrl: url.toString(),
        });

        res.on("data", (chunk: Buffer) => {
          if (Buffer.byteLength(chunk, "utf8") + Buffer.concat(chunks).length > maxBytes) {
            if (!truncated) {
              truncated = true;
              res.destroy();
              ok(snapshot());
            }
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => ok(snapshot()));
        res.on("close", () => ok(snapshot()));
        res.on("error", (e) => fail(e as Error));
      }
    );

    req.on("error", (e) => fail(e as Error));
    if (opts.body != null) req.write(opts.body);
    req.end();

    /* مهلت کل درخواست — مستقیم settle می‌شود (بدون اتکا به رخداد error) */
    timer = setTimeout(() => {
      const err = new Error(`TIMEOUT_AFTER_${timeoutMs}MS`);
      try {
        req.destroy(err);
      } catch {}
      fail(err);
    }, timeoutMs);
  });
}

/**
 * fetch خروجی امن:
 *  • اعتبارسنجی کامل مقصد (validateOutboundUrl) پیش از اتصال
 *  • اتصال pin‌شده به IP اعتبارسنجی‌شده (ضد DNS rebinding)
 *  • redirect فقط با re-validation کامل مقصد جدید
 *  • timeout و سقف پاسخ
 */
export async function safeFetch(rawUrl: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResponse> {
  let currentUrl = rawUrl;
  const maxRedirects = opts.maxRedirects ?? 3;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const check = await validateOutboundUrl(currentUrl, {
      lookup: opts.lookup,
      allowPrivateNetwork: opts.allowPrivateNetwork,
    });
    if (!check.ok || !check.pinned || !check.url) {
      throw new SsrfBlockedError(check.reason || "URL_UNSAFE");
    }

    const response = await requestOnce(check.url, check.pinned, opts);

    const isRedirect = [301, 302, 303, 307, 308].includes(response.status);
    const location = response.headers.location;

    if (isRedirect && location) {
      if (!opts.followRedirects) {
        /* پیش‌فرض: redirect دنبال نمی‌شود — پاسخ 3xx همان‌جا برمی‌گردد */
        return response;
      }
      if (hop === maxRedirects) {
        throw new SsrfBlockedError("TOO_MANY_REDIRECTS");
      }
      /* مقصد جدید با همان اعتبارسنجی کامل (hostname + DNS + IP) */
      const next = new URL(location, currentUrl).toString();
      currentUrl = next;
      continue;
    }

    return response;
  }

  throw new SsrfBlockedError("TOO_MANY_REDIRECTS");
}

/** بررسی ساده برای مواقعی که فقط اعتبار URL لازم است (بدون اتصال) */
export async function assertSafeOutboundUrl(rawUrl: string, opts: ValidateUrlOptions = {}): Promise<void> {
  const check = await validateOutboundUrl(rawUrl, opts);
  if (!check.ok) throw new SsrfBlockedError(check.reason || "URL_UNSAFE");
}
