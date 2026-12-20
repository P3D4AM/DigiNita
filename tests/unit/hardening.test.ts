/* ================================================================
   Phase 7 — تست واحد: پرچم‌های production + لاگر ساختاریافته
   (بدون نیاز به سرور — مستقیم روی ماژول‌ها)
   ================================================================ */
import { describe, expect, test, beforeEach, afterEach } from "bun:test";

const ENV = process.env;


/** NODE_ENV در تایپ‌های Next فقط‌خواندنی است؛ در تست با Object.assign تغییرش می‌دهیم */
function setNodeEnv(v: "development" | "production" | "test") {
  Object.assign(process.env, { NODE_ENV: v });
}

describe("runtimeFlags — گارد سطح‌های فقط-توسعه (7.2/7.3)", () => {
  beforeEach(() => {
    process.env = { ...ENV };
  });
  afterEach(() => {
    process.env = ENV;
  });

  async function flags() {
    // ماژول تازه در هر فراخوانی (حذف از کش Bun) تا env جدید اثر کند
    for (const k of Object.keys(require.cache)) delete require.cache[k];
    return import("../../src/lib/runtimeFlags");
  }

  test("development: همه پیش‌فرض روشن", async () => {
    setNodeEnv("development");
    const f = await flags();
    expect(f.installWizardEnabled()).toBe(true);
    expect(f.devApiEnabled()).toBe(true);
    expect(f.simulatePaymentsEnabled()).toBe(true);
  });

  test("production: پیش‌فرض fail-closed (install/dev-api بسته)", async () => {
    setNodeEnv("production");
    delete process.env.INSTALL_ENABLED;
    delete process.env.DEV_API_ENABLED;
    const f = await flags();
    expect(f.installWizardEnabled()).toBe(false);
    expect(f.devApiEnabled()).toBe(false);
    // بانک شبیه‌سازی پیش‌فرض روشن می‌ماند (دمو) — با kill-switch بسته می‌شود
    expect(f.simulatePaymentsEnabled()).toBe(true);
  });

  test("production + فعال‌سازی صریح =true", async () => {
    setNodeEnv("production");
    process.env.INSTALL_ENABLED = "true";
    process.env.DEV_API_ENABLED = "true";
    const f = await flags();
    expect(f.installWizardEnabled()).toBe(true);
    expect(f.devApiEnabled()).toBe(true);
  });

  test("kill-switch simulate در production", async () => {
    setNodeEnv("production");
    process.env.SIMULATE_PAYMENTS = "false";
    const f = await flags();
    expect(f.simulatePaymentsEnabled()).toBe(false);
  });

  test("development + خاموش کردن صریح", async () => {
    setNodeEnv("development");
    process.env.INSTALL_ENABLED = "false";
    process.env.DEV_API_ENABLED = "0";
    const f = await flags();
    expect(f.installWizardEnabled()).toBe(false);
    expect(f.devApiEnabled()).toBe(false);
  });

  test("مقادیر بی‌معنی (yes/on/1) هم «روشن» هستند، بقیه خاموش", async () => {
    setNodeEnv("development");
    for (const v of ["1", "true", "YES", "On"]) {
      process.env.INSTALL_ENABLED = v;
      const f = await flags();
      expect(f.installWizardEnabled()).toBe(true);
    }
    for (const v of ["false", "0", "no", "off", "garbage"]) {
      process.env.INSTALL_ENABLED = v;
      const f = await flags();
      expect(f.installWizardEnabled()).toBe(false);
    }
  });
});

describe("logger — ساختار JSON و redaction (7.4)", () => {
  test("structLog خط JSON معتبر با فیلدهای الزامی تولید می‌کند", async () => {
    const { structLog } = await import("../../src/lib/logger");
    const lines: string[] = [];
    const origWrite = process.stdout.write.bind(process.stdout);
    (process.stdout as any).write = (chunk: any) => {
      lines.push(String(chunk));
      return true;
    };
    try {
      process.env.LOG_LEVEL = "debug";
      structLog("info", "api_request", {
        requestId: "req-1",
        userId: "user-1",
        route: "/api/test",
        status: 200,
        durationMs: 12,
      });
    } finally {
      (process.stdout as any).write = origWrite;
    }
    const parsed = JSON.parse(lines[lines.length - 1]);
    expect(parsed.event).toBe("api_request");
    expect(parsed.requestId).toBe("req-1");
    expect(parsed.userId).toBe("user-1");
    expect(parsed.route).toBe("/api/test");
    expect(parsed.status).toBe(200);
    expect(parsed.durationMs).toBe(12);
    expect(parsed.level).toBe("info");
    expect(typeof parsed.ts).toBe("string");
  });

  test("withApi در production پیام عمومی می‌دهد و stack را بیرون نمی‌دهد", async () => {
    const { withApi } = await import("../../src/lib/logger");
    const prev = process.env.NODE_ENV;
    setNodeEnv("production");
    try {
      const handler = withApi("/api/boom", async () => {
        throw new Error("SECRET: internal db password is xyz");
      });
      const res = await handler(new Request("http://x/api/boom") as any);
      expect(res.status).toBe(500);
      const body: any = await res.json();
      expect(body.code).toBe("INTERNAL");
      expect(body.error).toBe("خطای داخلی سرور"); // بدون جزئیات
      expect(JSON.stringify(body)).not.toContain("SECRET");
      expect(res.headers.get("x-request-id")).toBeTruthy(); // برای پیگیری پشتیبانی
    } finally {
      Object.assign(process.env, { NODE_ENV: prev });
    }
  });

  test("withApi در development پیام واقعی را برای دیباگ نشان می‌دهد", async () => {
    const { withApi } = await import("../../src/lib/logger");
    const prev = process.env.NODE_ENV;
    setNodeEnv("development");
    try {
      const handler = withApi("/api/boom-dev", async () => {
        throw new Error("boom-reason");
      });
      const res = await handler(new Request("http://x/api/boom-dev") as any);
      const body: any = await res.json();
      expect(body.error).toContain("boom-reason");
    } finally {
      Object.assign(process.env, { NODE_ENV: prev });
    }
  });

  test("withApi موفق: x-request-id در پاسخ + Response دست‌نخورده", async () => {
    const { withApi } = await import("../../src/lib/logger");
    const handler = withApi("/api/ok", async () => new Response("fine", { status: 201 }));
    const res = await handler(new Request("http://x/api/ok") as any);
    expect(res.status).toBe(201);
    expect(res.headers.get("x-request-id")).toBeTruthy();
    expect(await res.text()).toBe("fine");
  });
});
