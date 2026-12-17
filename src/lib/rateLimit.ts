import net from "node:net";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getClientIp } from "@/lib/net";

/* ================================================================
   Rate Limiter متمرکز (Phase 6.3)
   • قواعد استاندارد: login 10/min/IP، OTP 5/min/کاربر،
     API 100/min/کلید، checkout 20/min/کاربر، payment 10/min/کاربر
   • بک‌اند قابل‌تعویض:
       - REDIS_URL تنظیم شده → Redis (توزیع‌شده/production)
       - وگرنه → حافظه درون‌پروسه‌ای (توسعه/تک‌نمونه)
   • کلاینت Redis مینیمال (RESP روی node:net) — بدون وابستگی جدید
   ================================================================ */

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number; // ثانیه
}

export type RateLimitKeyKind = "ip" | "user" | "phone" | "apiKey" | "custom";

export interface RateLimitRule {
  scope: string;
  limit: number;
  windowMs: number;
  key: RateLimitKeyKind;
  desc: string;
}

/** رجیستری قواعد — تک‌منبع حقیقت محدودیت‌ها */
export const RATE_LIMIT_RULES = {
  login:         { scope: "login",    limit: 10,  windowMs: 60_000, key: "ip",     desc: "ورود/ثبت‌نام — ضد brute-force" },
  otp:           { scope: "otp",      limit: 5,   windowMs: 60_000, key: "user",   desc: "کد یکبارمصرف پرداخت" },
  api:           { scope: "api",      limit: 100, windowMs: 60_000, key: "apiKey", desc: "API Key — نرم‌افزار خارجی" },
  checkout:      { scope: "checkout", limit: 20,  windowMs: 60_000, key: "user",   desc: "ثبت سفارش" },
  payment:       { scope: "payment",  limit: 10,  windowMs: 60_000, key: "user",   desc: "ایجاد پرداخت" },
  "auth-refresh":{ scope: "auth-refresh", limit: 30, windowMs: 60_000, key: "ip",  desc: "تمدید توکن" },
  "review-upload": { scope: "review-upload", limit: 20, windowMs: 60_000, key: "ip", desc: "آپلود عکس دیدگاه" },
  general:       { scope: "general",  limit: 120, windowMs: 60_000, key: "ip",     desc: "عمومی" },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitRuleName = keyof typeof RATE_LIMIT_RULES;

/* ================================================================
   Store — رابط مشترک بک‌اندها
   ================================================================ */
interface RateLimitStore {
  readonly kind: "memory" | "redis";
  hit(key: string, limit: number, windowMs: number, consume?: boolean): Promise<RateLimitResult>;
}

/* ---------- حافظه درون‌پروسه‌ای — پنجره لغزان ---------- */
class MemoryStore implements RateLimitStore {
  readonly kind = "memory" as const;
  private buckets = new Map<string, number[]>();

  async hit(key: string, limit: number, windowMs: number, consume = true): Promise<RateLimitResult> {
    const now = Date.now();
    const stored = this.buckets.get(key) || [];
    /* پنجره لغزان — نتیجه فیلتر باید در Map نوشته شود تا انباشته شود */
    const bucket = stored.filter((t) => now - t < windowMs);
    this.buckets.set(key, bucket);
    if (bucket.length >= limit) {
      const oldest = bucket[0];
      return { allowed: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000)) };
    }
    /* consume=false فقط بررسی می‌کند (peek) — برای قواعدی که فقط تلاش ناموفق را می‌شمارند */
    if (consume) bucket.push(now);
    if (this.buckets.size > 20_000) {
      for (const [k, v] of this.buckets) {
        if (!v.length || now - v[v.length - 1] > windowMs * 2) this.buckets.delete(k);
      }
    }
    return { allowed: true, limit, remaining: limit - bucket.length, retryAfter: 0 };
  }
}

/* ---------- Redis — پنجره ثابت اتمیک با INCR + PEXPIRE ----------
   کلاینت RESP مینیمال؛ فقط INCR / PEXPIRE / PTTL / PING.
   خطای اتصال → fallback به حافظه (تا سرویس از دست نرود).      */
class RedisStore implements RateLimitStore {
  readonly kind = "redis" as const;
  private conn: net.Socket | null = null;
  private queue: { cmd: string; resolve: (v: string | null) => void; reject: (e: Error) => void }[] = [];
  private buffer = "";
  private pending: { resolve: (v: string | null) => void; reject: (e: Error) => void } | null = null;
  private connecting = false;
  private failedAt = 0;
  private readonly url: URL;

  constructor(urlStr: string) {
    this.url = new URL(urlStr);
  }

  private connect(): Promise<void> {
    if (this.conn?.writable) return Promise.resolve();
    if (this.connecting) {
      return new Promise<void>((_res, rej) => this.queue.push({ cmd: "__connect__", resolve: () => undefined, reject: rej }));
    }
    this.connecting = true;
    return new Promise((resolve, reject) => {
      const socket = net.createConnection(
        { host: this.url.hostname, port: Number(this.url.port || 6379) },
        () => {
          this.conn = socket;
          this.connecting = false;
          this.flush();
          resolve();
        }
      );
      socket.setTimeout(5000);
      socket.setNoDelay(true);
      socket.on("data", (d: Buffer) => this.onData(d));
      socket.on("error", (e) => this.onError(e));
      socket.on("close", () => this.onError(new Error("redis closed")));
      /* احراز هویت (در صورت وجود) */
      if (this.url.password) {
        const authCmd = this.url.username
          ? `AUTH ${this.escape(this.url.username)} ${this.escape(this.url.password)}`
          : `AUTH ${this.escape(this.url.password)}`;
        this.send(authCmd).catch(() => {});
      }
    });
  }

  private escape(s: string): string {
    return s.replace(/[\r\n ]/g, "");
  }

  private send(cmd: string): Promise<string | null> {
    return new Promise((resolve, reject) => {
      this.queue.push({ cmd, resolve, reject });
      this.connect().catch((e) => {
        this.connecting = false;
        this.drainQueue(e);
      });
      this.flush();
    });
  }

  private flush() {
    if (!this.conn?.writable || this.pending) return;
    const next = this.queue.shift();
    if (!next) return;
    if (next.cmd === "__connect__") {
      next.resolve(null);
      this.flush();
      return;
    }
    this.pending = { resolve: next.resolve, reject: next.reject };
    this.conn!.write(Buffer.from(next.cmd + "\r\n", "utf8"));
  }

  private onData(chunk: Buffer) {
    this.buffer += chunk.toString("utf8");
    /* RESP: +ساده / :عدد / -خطا / $طول\r\nداده (bulk مثل GET) / $-1 (null) */
    for (;;) {
      const idx = this.buffer.indexOf("\r\n");
      if (idx === -1) return;
      const line = this.buffer.slice(0, idx);
      let rest = this.buffer.slice(idx + 2);

      if (line.startsWith("$")) {
        const len = Number(line.slice(1));
        if (len === -1) {
          this.buffer = rest;
          this.finishPending(null);
          continue;
        }
        if (Buffer.byteLength(rest, "utf8") < len + 2) return; /* منتظر بدنه کامل */
        const body = rest.slice(0, len);
        this.buffer = rest.slice(len + 2);
        this.finishPending(body);
        continue;
      }

      this.buffer = rest;
      if (line.startsWith("-")) this.finishPending(null, new Error(line));
      else this.finishPending(line.startsWith(":") ? line.slice(1) : line.slice(1));
    }
  }

  private finishPending(value: string | null, err?: Error) {
    const pending = this.pending;
    this.pending = null;
    if (!pending) return;
    if (err) pending.reject(err);
    else pending.resolve(value);
    this.flush();
  }

  private onError(e: Error) {
    this.failedAt = Date.now();
    this.conn?.destroy();
    this.conn = null;
    this.connecting = false;
    this.drainQueue(e);
  }

  private drainQueue(e: Error) {
    const q = this.queue.splice(0);
    if (this.pending) {
      this.pending.reject(e);
      this.pending = null;
    }
    for (const item of q) {
      if (item.cmd === "__connect__") item.reject(e);
      else item.reject(e);
    }
  }

  async hit(key: string, limit: number, windowMs: number, consume = true): Promise<RateLimitResult> {
    /* بازگشت به حافظه در صورت خطای اخیر (مدار شکن ۳۰ ثانیه) */
    if (Date.now() - this.failedAt < 30_000) {
      return memoryStore.hit(key, limit, windowMs, consume);
    }
    try {
      const k = `rl:${key}`;
      if (!consume) {
        /* فقط خواندن شمارنده فعلی — بدون افزایش (peek) */
        const current = await this.send(`GET ${k}`);
        const n = Number(current || 0);
        if (n >= limit) {
          const ttl = await this.send(`PTTL ${k}`).catch(() => null);
          return { allowed: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil(Number(ttl || windowMs) / 1000)) };
        }
        return { allowed: true, limit, remaining: Math.max(0, limit - n), retryAfter: 0 };
      }
      const count = await this.send(`INCR ${k}`);
      if (count !== null && Number(count) === 1) {
        await this.send(`PEXPIRE ${k} ${windowMs}`).catch(() => {});
      }
      const n = Number(count || 0);
      if (n > limit) {
        const ttl = await this.send(`PTTL ${k}`).catch(() => null);
        return { allowed: false, limit, remaining: 0, retryAfter: Math.max(1, Math.ceil(Number(ttl || windowMs) / 1000)) };
      }
      return { allowed: true, limit, remaining: Math.max(0, limit - n), retryAfter: 0 };
    } catch {
      this.failedAt = Date.now();
      return memoryStore.hit(key, limit, windowMs, consume);
    }
  }
}

const memoryStore = new MemoryStore();

let store: RateLimitStore = memoryStore;
let storeInit = false;

function initStore(): RateLimitStore {
  if (storeInit) return store;
  storeInit = true;
  const redisUrl = process.env.REDIS_URL;
  if (redisUrl) {
    console.log("[rate-limit] بک‌اند Redis فعال شد (", redisUrl.replace(/\/\/.*@/, "//***@"), ")");
    store = new RedisStore(redisUrl);
  } else {
    console.log("[rate-limit] بک‌اند حافظه درون‌پروسه‌ای (توسعه) — برای production تنظیم کنید: REDIS_URL");
  }
  return store;
}

/* ================================================================
   API عمومی
   ================================================================ */

export interface RateLimitOptions {
  /** هویت کاربر (از JWT) — برای قواعد user */
  userId?: string;
  /** شماره موبایل — برای قواعد phone */
  phone?: string;
  /** کلید API — برای قواعد apiKey */
  apiKey?: string;
  /** کلید سفارشی — برای قواعد custom */
  customKey?: string;
  /** false = فقط بررسی سهمیه بدون مصرف (peek) — برای قواعد «شمارش تلاش ناموفق» */
  consume?: boolean;
}

/** ساخت کلید سهمیه بر اساس نوع قاعده */
export function rateLimitKey(req: NextRequest, rule: RateLimitRule, opts: RateLimitOptions = {}): string {
  switch (rule.key) {
    case "user": return `${rule.scope}:u:${opts.userId || "anon:" + getClientIp(req)}`;
    case "phone": return `${rule.scope}:p:${opts.phone || "unknown"}`;
    case "apiKey": return `${rule.scope}:k:${opts.apiKey || "none"}`;
    case "custom": return `${rule.scope}:c:${opts.customKey || getClientIp(req)}`;
    case "ip":
    default: return `${rule.scope}:${getClientIp(req)}`;
  }
}

/** بررسی سهمیه — async (بک‌اند Redis ممکن است) */
export async function rateLimit(
  req: NextRequest,
  ruleOrName: RateLimitRuleName | RateLimitRule,
  opts: RateLimitOptions = {}
): Promise<RateLimitResult> {
  const rule: RateLimitRule =
    typeof ruleOrName === "string" ? (RATE_LIMIT_RULES[ruleOrName] as RateLimitRule) : ruleOrName;
  const key = rateLimitKey(req, rule, opts);
  const s = initStore();
  try {
    return await s.hit(key, rule.limit, rule.windowMs, opts.consume !== false);
  } catch {
    return memoryStore.hit(key, rule.limit, rule.windowMs, opts.consume !== false);
  }
}

/** پاسخ استاندارد 429 */
export function tooManyRequests(r: RateLimitResult): NextResponse {
  return NextResponse.json(
    { error: `تعداد درخواست‌ها بیش از حد مجاز است. ${r.retryAfter} ثانیه دیگر تلاش کنید.`, code: "RATE_LIMITED" },
    {
      status: 429,
      headers: {
        "Retry-After": String(r.retryAfter),
        "X-RateLimit-Limit": String(r.limit),
        "X-RateLimit-Remaining": "0",
      },
    }
  );
}

/**
 * اعمال قاعده — در صورت عبور از سقف، پاسخ 429 برمی‌گرداند؛ وگرنه null.
 * نمونه: const limited = await enforceRateLimit(req, "login");
 */
export async function enforceRateLimit(
  req: NextRequest,
  ruleOrName: RateLimitRuleName | RateLimitRule,
  opts: RateLimitOptions = {}
): Promise<NextResponse | null> {
  const r = await rateLimit(req, ruleOrName, opts);
  return r.allowed ? null : tooManyRequests(r);
}

/** سازگاری با فراخوانی‌های قدیمی (scope/limit/windowMs دلخواه) — حالا async */
export async function checkRateLimit(
  req: NextRequest,
  scope: string,
  limit: number,
  windowMs: number
): Promise<NextResponse | null> {
  return enforceRateLimit(req, { scope, limit, windowMs, key: "ip", desc: "custom" });
}

/** آزمایش‌پذیری — تعویض اجباری بک‌اند (فقط تست) */
export function __setStoreForTests(s: RateLimitStore) {
  store = s;
  storeInit = true;
}
