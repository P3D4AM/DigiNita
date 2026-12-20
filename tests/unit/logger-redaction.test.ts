/* ================================================================
   فاز ۵ — تست‌های الزامی Redaction مرکزی لاگ

   سناریوها:
     • Secret در Error Message پاک‌سازی می‌شود
     • Secret در Stack Trace پاک‌سازی می‌شود
     • Secret در فیلدهای تو در توی JSON (کلید حساس) ماسک می‌شود
     • Headerهای حساس (authorization/cookie/api key) ماسک می‌شوند
     • Connection String (postgres/redis/mysql) رمز عبورش ماسک می‌شود
     • Bearer / JWT / enc:v1 ماسک می‌شوند
     • اطلاعات عیب‌یابی (requestId، route، method، status، خط‌های Stack) حفظ می‌شود
     • Redaction در Production «و» Development اعمال می‌شود
   ================================================================ */
import { beforeAll, describe, expect, test } from "bun:test";

let structLog: (level: "debug" | "info" | "warn" | "error", event: string, fields?: Record<string, unknown>) => void;
let redactString: (s: string) => string;
let logRouteError: (route: string, e: unknown, extra?: Record<string, unknown>) => void;

let lines: string[] = [];
const origWrite = process.stdout.write.bind(process.stdout);

beforeAll(async () => {
  ({ structLog, redactString, logRouteError } = await import("../../src/lib/logger"));
  (process.stdout as unknown as { write: (c: string) => boolean }).write = (chunk: string) => {
    lines.push(String(chunk));
    return true;
  };
  process.env.LOG_LEVEL = "debug";
});

function lastLine(): any {
  const raw = lines[lines.length - 1];
  return raw ? JSON.parse(raw) : {};
}

function allOutput(): string {
  return lines.join("\n");
}

/* ساخت Secretهای ساختگی برای تست */
const SECRETS = {
  dbPassword: "S3cr3t-DB-Pass_w0rd",
  apiKey: "ak_live_9f8e7d6c5b4a3210",
  bearer: "Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1",
  jwt: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjMiLCJ0eXBlIjoiYWNjZXNzIn0.X-kZqprP1CzGeS0uxE2cQ",
  connString: `postgresql://digistore:${"S3cr3t-DB-Pass_w0rd"}@db.internal:5432/shop`,
  cookie: "sid=abc123xyz456; session=deadbeef0912",
  encBox: "enc:v1:AAAAaaaaBBBBbbbb:CCCCccccDDDDdddd:EEEEeeeeFFFFffff==",
};

describe("فاز ۵ — Redaction مرکزی لاگ", () => {
  test("Error Message حاوی Secret → در خروجی Log نیست", () => {
    structLog("error", "test_error_message", {
      error: { message: `SECRET: internal db password is ${SECRETS.dbPassword}`, stack: `Error: boom
    at doWork (/app/src/lib/x.ts:12:9)
    at postgres://admin:${SECRETS.dbPassword}@db:5432/prod (db.ts:4:1)` },
    });
    const out = allOutput();
    expect(out).not.toContain(SECRETS.dbPassword);
    /* اطلاعات عیب‌یابی می‌ماند: مسیر فایل و شماره خط Stack */
    expect(out).toContain("/app/src/lib/x.ts:12:9");
    /* کلیدواژه باقی، مقدار ماسک */
    expect(lastLine().error.message).toContain("***");
  });

  test("Stack Trace حاوی Connection String → رمز عبور ماسک، میزبان می‌ماند", () => {
    structLog("error", "test_stack", {
      error: { message: "query failed", stack: `PrismaClientInitializationError: unable to connect
    at Engine.connect (${SECRETS.connString})
    at Server.start (/app/server.js:30:5)` },
    });
    const out = allOutput();
    expect(out).not.toContain(SECRETS.dbPassword);
    expect(out).toContain("db.internal:5432"); /* میزبان/پورت برای عیب‌یابی می‌ماند */
    expect(out).toContain("***@");
  });

  test("فیلدهای تو در توی JSON با کلید حساس → مقدار ماسک (ساختار می‌ماند)", () => {
    structLog("info", "test_nested", {
      requestId: "req-nested-1",
      context: {
        gateway: "saderat",
        credentials: {
          terminalId: "12345678",
          password: SECRETS.dbPassword,
          apiKey: SECRETS.apiKey,
          nested: { deep: { sessionToken: "tok-tok-tok-tok" } },
        },
        safe: { terminalCount: 3, mode: "real" },
      },
    });
    const line = lastLine();
    expect(line.requestId).toBe("req-nested-1"); /* عیب‌یابی حفظ شد */
    expect(line.context.gateway).toBe("saderat");
    expect(line.context.safe).toEqual({ terminalCount: 3, mode: "real" }); /* غیر حساس دست‌نخورده */
    expect(String(line.context.credentials.password)).toContain("***");
    expect(String(line.context.credentials.apiKey)).toContain("***");
    expect(String(line.context.credentials.nested.deep.sessionToken)).toContain("***");
    const out = allOutput();
    expect(out).not.toContain(SECRETS.dbPassword);
    expect(out).not.toContain(SECRETS.apiKey);
    expect(out).not.toContain("tok-tok-tok-tok");
  });

  test("Headerهای حساس → ماسک؛ نام هدرها می‌ماند", () => {
    structLog("warn", "test_headers", {
      requestId: "req-headers-1",
      headers: {
        "content-type": "application/json",
        authorization: SECRETS.bearer,
        cookie: SECRETS.cookie,
        "x-api-key": SECRETS.apiKey,
        "x-request-id": "incoming-42",
      },
    });
    const line = lastLine();
    const out = allOutput();
    expect(out).not.toContain(SECRETS.bearer.split(" ")[1]);
    expect(out).not.toContain("abc123xyz456");
    expect(out).not.toContain(SECRETS.apiKey);
    expect(String(line.headers.authorization)).toContain("***");
    expect(String(line.headers.cookie)).toContain("***");
    expect(line.headers["content-type"]).toBe("application/json"); /* غیر حساس دست‌نخورده */
    expect(line.headers["x-request-id"]).toBe("incoming-42");
  });

  test("Connection String مستقیم در مقدار رشته‌ای → رمز ماسک", () => {
    structLog("error", "test_conn", { detail: `اتصال شکست: ${SECRETS.connString} (تلاش ۲)` });
    const out = allOutput();
    expect(out).not.toContain(SECRETS.dbPassword);
    expect(out).toContain("digistore:***@db.internal:5432");
  });

  test("redis/mysql با user خالی/پر → رمز ماسک", () => {
    const r1 = redactString("redis://:hunter2master@cache:6379/0");
    expect(r1).not.toContain("hunter2master");
    expect(r1).toContain("redis://:***@cache");
    const r2 = redactString("mysql://root:toorpass@127.0.0.1:3306/db");
    expect(r2).not.toContain("toorpass");
    expect(r2).toContain("root:***@");
  });

  test("JWT و enc:v1 و Bearer خام → ماسک", () => {
    const out1 = redactString(`token=${SECRETS.jwt}`);
    expect(out1).not.toContain(SECRETS.jwt);
    expect(out1).toContain("***JWT***");
    const out2 = redactString(`stored secret box: ${SECRETS.encBox}`);
    expect(out2).not.toContain("EEEEeeeeFFFFffff");
    expect(out2).toContain("enc:v1:***");
    const out3 = redactString(`Authorization: ${SECRETS.bearer}`);
    expect(out3).not.toContain("wW1");
    expect(out3).toContain("Bearer ***");
  });

  test("logRouteError: Exception کامل (message+stack) Redaction می‌شود — requestId/مسیر می‌ماند", () => {
    const boom = new Error(`login failed: password is ${SECRETS.dbPassword}`);
    (boom as { stack?: string }).stack = `Error: login failed
    at login (${SECRETS.connString})
    at handler (/app/src/app/api/auth/route.ts:40:17)`;
    logRouteError("/api/test-route", boom, { requestId: "req-route-1", userId: "u1" });
    const line = lastLine();
    const out = allOutput();
    expect(line.event).toBe("api_error");
    expect(line.route).toBe("/api/test-route"); /* عیب‌یابی حفظ شد */
    expect(line.requestId).toBe("req-route-1");
    expect(out).not.toContain(SECRETS.dbPassword);
    expect(out).toContain("/app/src/app/api/auth/route.ts:40:17"); /* Stack قابل استفاده */
  });

  test("Redaction در Production هم اعمال می‌شود", () => {
    const prev = process.env.NODE_ENV;
    (process.env as { NODE_ENV?: string }).NODE_ENV = "production";
    try {
      structLog("error", "test_prod", {
        error: { message: `db password: ${SECRETS.dbPassword}` },
      });
      const out = allOutput();
      expect(out).not.toContain(SECRETS.dbPassword);
      expect(lastLine().error.message).toContain("***");
    } finally {
      (process.env as { NODE_ENV?: string }).NODE_ENV = prev;
    }
  });

  test("رشته بدون Secret دست‌نخورده می‌ماند (بدون تخریب لاگ عادی)", () => {
    structLog("info", "test_clean", {
      requestId: "req-clean-1",
      route: "/api/products",
      method: "GET",
      status: 200,
      durationMs: 42,
      note: "محصولات صفحه اول با موفقیت بارگذاری شد (۱۵ قلم)",
    });
    const line = lastLine();
    expect(line.requestId).toBe("req-clean-1");
    expect(line.route).toBe("/api/products");
    expect(line.method).toBe("GET");
    expect(line.status).toBe(200);
    expect(line.durationMs).toBe(42);
    expect(line.note).toContain("۱۵ قلم");
  });

  test("کلید idemKey (غیر حساس) ماسک نمی‌شود — شناسه‌های عملیاتی سالم می‌مانند", () => {
    structLog("info", "test_idem", {
      refundId: "cmx8yfzq0000test",
      idemKey: "refund-ab12cd34-1700000000-xyz9",
      paymentId: "pay_123",
      orderId: "ord_456",
    });
    const line = lastLine();
    expect(line.idemKey).toBe("refund-ab12cd34-1700000000-xyz9");
    expect(line.refundId).toBe("cmx8yfzq0000test");
  });
});
