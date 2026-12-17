import { db } from "@/lib/db";

/* ================================================================
   سامانه ارسال پیامک — اتصال به پنل‌های پیامکی معروف ایران
   پشتیبانی: پارس‌گرین، کاوه‌نگار، ملی‌پیامک، SMS.ir، قاصدک
   ================================================================ */

export interface SmsProviderField {
  key: string;
  label: string;
  placeholder: string;
  hint?: string;
  type?: "text" | "password";
}

export interface SmsProvider {
  id: string;
  name: string;
  company: string;
  color: string;
  docs: string;
  fields: SmsProviderField[];
  /** ساخت درخواست واقعی به API سرویس */
  buildRequest: (config: Record<string, string>, to: string, message: string) => {
    url: string;
    method: string;
    headers: Record<string, string>;
    body: Record<string, unknown>;
  };
}

/* ---------- رجیستری پنل‌های پیامکی ---------- */
export const SMS_PROVIDERS: SmsProvider[] = [
  {
    id: "parsgreen",
    name: "پارس‌گرین",
    company: "ParsGreen",
    color: "#16a34a",
    docs: "https://parsgreen.com",
    fields: [
      { key: "apiKey", label: "کلید API (apikey)", placeholder: "مثلاً: 2b3c...f9", type: "password", hint: "از پنل پارس‌گرین → بخش API دریافت می‌شود" },
      { key: "from", label: "شماره خط ارسال", placeholder: "مثلاً: 50004000", hint: "خط خدماتی خریداری‌شده در پنل" },
      { key: "smsId", label: "شناسه پیامک (اختیاری)", placeholder: "uuid برای پیگیری", type: "text" },
    ],
    buildRequest: (c, to, message) => ({
      url: "https://api.parsgreen.com/v1/message/send",
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: c.apiKey },
      body: {
        mobile: to,
        message,
        from: c.from || "",
        smsId: c.smsId || crypto.randomUUID(),
      },
    }),
  },
  {
    id: "kavenegar",
    name: "کاوه‌نگار",
    company: "Kavenegar",
    color: "#0ea5e9",
    docs: "https://kavenegar.com",
    fields: [
      { key: "apiKey", label: "کلید API", placeholder: "مثلاً: 4d6...KEY", type: "password", hint: "از پنل کاوه‌نگار → حساب کاربری → کلیدهای API" },
      { key: "from", label: "شماره خط ارسال (اختیاری)", placeholder: "مثلاً: 10004346", type: "text" },
    ],
    buildRequest: (c, to, message) => ({
      url: `https://api.kavenegar.com/v1/${c.apiKey}/sms/send.json`,
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: { receptor: to, message, sender: c.from || "" },
    }),
  },
  {
    id: "melipayamak",
    name: "ملی‌پیامک",
    company: "Melipayamak",
    color: "#7c3aed",
    docs: "https://melipayamak.com",
    fields: [
      { key: "username", label: "نام کاربری پنل", placeholder: "username", type: "text" },
      { key: "password", label: "رمز عبور پنل", placeholder: "••••••••", type: "password" },
      { key: "from", label: "شماره خط ارسال", placeholder: "مثلاً: 50004000", type: "text" },
    ],
    buildRequest: (c, to, message) => ({
      url: "https://rest.payamak-panel.com/api/SendSMS/SendSMS",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: { username: c.username, password: c.password, to, from: c.from, text: message },
    }),
  },
  {
    id: "smsir",
    name: "SMS.ir",
    company: "Sms.ir",
    color: "#f97316",
    docs: "https://sms.ir",
    fields: [
      { key: "apiKey", label: "کلید API (x-api-key)", placeholder: "مثلاً: 8f2e...c1", type: "password", hint: "از پنل SMS.ir → توسعه‌دهندگان → کلید API" },
      { key: "from", label: "شماره خط ارسال", placeholder: "مثلاً: 30007457", type: "text" },
    ],
    buildRequest: (c, to, message) => ({
      url: "https://api.sms.ir/v1/send/bulk",
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": c.apiKey },
      body: { lineNumber: c.from, messageText: message, mobiles: [to] },
    }),
  },
  {
    id: "ghasedak",
    name: "قاصدک",
    company: "Ghasedak",
    color: "#e11d48",
    docs: "https://ghasedak.me",
    fields: [
      { key: "apiKey", label: "کلید API (api-key)", placeholder: "مثلاً: 91a3...7d", type: "password" },
      { key: "from", label: "شماره خط ارسال", placeholder: "مثلاً: 10008566", type: "text" },
    ],
    buildRequest: (c, to, message) => ({
      url: "https://api.ghasedak.me/v2/sms/send/simple",
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", "api-key": c.apiKey },
      body: { receptor: to, linenumber: c.from, message, sender: c.from },
    }),
  },
];

export function getSmsProvider(id: string): SmsProvider | undefined {
  return SMS_PROVIDERS.find((p) => p.id === id);
}

/* ---------- تنظیمات ذخیره‌شده ---------- */
export interface SmsSettings {
  provider: string;
  /** حالت آزمایشی: پیامک فقط در لاگ ثبت می‌شود و واقعاً ارسال نمی‌شود */
  simulation: boolean;
  enabled: boolean;
  configs: Record<string, Record<string, string>>; // providerId → fieldKey → value
}

export const DEFAULT_SMS_SETTINGS: SmsSettings = {
  provider: "parsgreen",
  simulation: true,
  enabled: true,
  configs: {
    parsgreen: { apiKey: "", from: "50004000" },
    kavenegar: { apiKey: "", from: "10004346" },
    melipayamak: { username: "", password: "", from: "50004000" },
    smsir: { apiKey: "", from: "30007457" },
    ghasedak: { apiKey: "", from: "10008566" },
  },
};

export async function getSmsSettings(): Promise<SmsSettings> {
  try {
    const row = await db.setting.findUnique({ where: { key: "sms" } });
    if (!row) return DEFAULT_SMS_SETTINGS;
    const parsed = JSON.parse(row.value);
    return {
      ...DEFAULT_SMS_SETTINGS,
      ...parsed,
      configs: { ...DEFAULT_SMS_SETTINGS.configs, ...(parsed.configs || {}) },
    };
  } catch {
    return DEFAULT_SMS_SETTINGS;
  }
}

export async function saveSmsSettings(s: SmsSettings) {
  await db.setting.upsert({
    where: { key: "sms" },
    update: { value: JSON.stringify(s) },
    create: { key: "sms", value: JSON.stringify(s) },
  });
}

/* ---------- ارسال پیامک ---------- */
export interface SendSmsResult {
  ok: boolean;
  status: "sent" | "simulated" | "failed";
  message: string;
  response?: string;
}

const SMS_TIMEOUT = 8000;

/**
 * ارسال پیامک از طریق پنل فعال.
 * در حالت آزمایشی (simulation) فقط در لاگ ثبت می‌شود.
 * در حالت واقعی، درخواست به API پنل انتخاب‌شده ارسال می‌شود.
 */
export async function sendSms(
  to: string,
  message: string,
  template?: string
): Promise<SendSmsResult> {
  const settings = await getSmsSettings();
  const provider = getSmsProvider(settings.provider);

  if (!settings.enabled) {
    return { ok: false, status: "failed", message: "سامانه پیامک غیرفعال است" };
  }
  if (!provider) {
    return { ok: false, status: "failed", message: "پنل پیامکی انتخاب‌شده معتبر نیست" };
  }

  // ---- حالت آزمایشی: ثبت در لاگ بدون ارسال واقعی ----
  if (settings.simulation) {
    await db.smsLog.create({
      data: {
        provider: provider.id,
        to,
        message,
        template: template || null,
        status: "simulated",
        response: `ارسال آزمایشی از طریق ${provider.name} — برای ارسال واقعی، حالت آزمایشی را در تنظیمات غیرفعال کنید`,
      },
    });
    return { ok: true, status: "simulated", message: `پیامک (آزمایشی) از ${provider.name} ثبت شد` };
  }

  // ---- ارسال واقعی به API پنل ----
  const config = settings.configs[provider.id] || {};
  const missing = provider.fields.filter((f) => f.type !== "text" && !config[f.key]);
  if (missing.length) {
    const res = `پیکربندی ناقص ${provider.name}: ${missing.map((m) => m.label).join("، ")}`;
    await db.smsLog.create({
      data: { provider: provider.id, to, message, template: template || null, status: "failed", response: res },
    });
    return { ok: false, status: "failed", message: res };
  }

  try {
    const req = provider.buildRequest(config, to, message);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SMS_TIMEOUT);
    const isForm = req.headers["Content-Type"]?.includes("x-www-form-urlencoded");
    const res = await fetch(req.url, {
      method: req.method,
      headers: req.headers,
      body: isForm ? new URLSearchParams(req.body as Record<string, string>).toString() : JSON.stringify(req.body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = (await res.text()).slice(0, 500);
    const ok = res.ok;

    await db.smsLog.create({
      data: {
        provider: provider.id,
        to,
        message,
        template: template || null,
        status: ok ? "sent" : "failed",
        response: `HTTP ${res.status} — ${text}`,
      },
    });
    return {
      ok,
      status: ok ? "sent" : "failed",
      message: ok ? `پیامک از ${provider.name} ارسال شد` : `خطای پنل ${provider.name} (کد ${res.status})`,
      response: text,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "خطای شبکه";
    await db.smsLog.create({
      data: {
        provider: provider.id,
        to,
        message,
        template: template || null,
        status: "failed",
        response: `خطای اتصال: ${msg}`,
      },
    });
    return { ok: false, status: "failed", message: `اتصال به ${provider.name} برقرار نشد: ${msg}` };
  }
}
