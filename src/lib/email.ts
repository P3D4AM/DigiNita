import { db } from "@/lib/db";

/* ================================================================
   سرور ارسال ایمیل — SMTP + قالب‌های آماده
   در حالت آزمایشی ایمیل‌ها در صندوق خروجی (لاگ) ثبت می‌شوند؛
   در حالت واقعی از طریق رله SMTP/HTTP اعلام‌شده ارسال می‌شوند.
   ================================================================ */

export interface EmailSettings {
  /** حالت آزمایشی */
  simulation: boolean;
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  from: string;
  fromName: string;
  /** آدرس Webhook/Relay برای ارسال واقعی (مثلاً سرویس Resend/SMTP relay) */
  relayUrl: string;
}

export const DEFAULT_EMAIL_SETTINGS: EmailSettings = {
  simulation: true,
  enabled: true,
  host: "smtp.digistore.ir",
  port: 587,
  secure: false,
  username: "noreply@digistore.ir",
  password: "",
  from: "noreply@digistore.ir",
  fromName: "دیجی‌استور",
  relayUrl: "",
};

/* ---------- قالب‌های ایمیل ---------- */
export interface EmailTemplate {
  id: string;
  title: string;
  subject: string;
  /** {{name}} {{amount}} {{orderId}} {{points}} جایگزین می‌شوند */
  body: string;
  builtin: boolean;
}

export const DEFAULT_TEMPLATES: EmailTemplate[] = [
  {
    id: "welcome",
    title: "خوش‌آمدگویی",
    subject: "به دیجی‌استور خوش آمدید {{name}} عزیز",
    body: "<p>{{name}} عزیز سلام،</p><p>حساب کاربری شما در <b>دیجی‌استور</b> با موفقیت ساخته شد. از اولین خرید خود لذت ببرید!</p><p>تیم دیجی‌استور</p>",
    builtin: true,
  },
  {
    id: "order-placed",
    title: "تأیید سفارش",
    subject: "سفارش {{orderId}} با موفقیت ثبت شد",
    body: "<p>{{name}} عزیز سلام،</p><p>سفارش شما به شماره <b>{{orderId}}</b> با مبلغ <b>{{amount}} تومان</b> با موفقیت ثبت شد و در حال پردازش است.</p><p>می‌توانید وضعیت سفارش را از بخش «سفارش‌های من» دنبال کنید.</p>",
    builtin: true,
  },
  {
    id: "wallet-topup",
    title: "شارژ کیف پول",
    subject: "کیف پول شما شارژ شد",
    body: "<p>{{name}} عزیز سلام،</p><p>مبلغ <b>{{amount}} تومان</b> به کیف پول شما افزوده شد. موجودی فعلی: <b>{{balance}} تومان</b>.</p>",
    builtin: true,
  },
  {
    id: "loyalty-earned",
    title: "کسب امتیاز باشگاه مشتریان",
    subject: "{{points}} امتیاز به حساب شما اضافه شد 🎁",
    body: "<p>{{name}} عزیز سلام،</p><p>به مناسبت خرید اخیر، <b>{{points}} امتیاز</b> به حساب باشگاه مشتریان شما اضافه شد. امتیازها را می‌توانید در پرداخت سفارش‌های بعدی استفاده کنید.</p>",
    builtin: true,
  },
  {
    id: "order-shipped",
    title: "ارسال سفارش",
    subject: "سفارش {{orderId}} ارسال شد",
    body: "<p>{{name}} عزیز سلام،</p><p>سفارش <b>{{orderId}}</b> تحویل شرکت پست شد و به‌زودی به دست شما می‌رسد.</p>",
    builtin: true,
  },
  {
    id: "return-status",
    title: "وضعیت مرجوعی",
    subject: "درخواست مرجوعی {{returnId}} — {{status}}",
    body: "<p>{{name}} عزیز سلام،</p><p>وضعیت درخواست مرجوعی <b>{{returnId}}</b> به «<b>{{status}}</b>» تغییر کرد.</p><p>مبلغ مرتبط: {{amount}}</p>",
    builtin: true,
  },
  {
    id: "shipment-status",
    title: "وضعیت مرسوله",
    subject: "مرسوله سفارش {{orderId}} — {{status}}",
    body: "<p>{{name}} عزیز سلام،</p><p>وضعیت مرسوله سفارش <b>{{orderId}}</b> (حمل با {{carrier}}): «<b>{{status}}</b>».</p><p>کد رهگیری: <b>{{trackingCode}}</b></p><p>پیگیری مرسوله از بخش «سفارش‌های من» امکان‌پذیر است.</p>",
    builtin: true,
  },
  {
    id: "seller-request",
    title: "درخواست فروشندگی",
    subject: "درخواست فروشندگی {{storeName}} — {{status}}",
    body: "<p>{{name}} عزیز سلام،</p><p>وضعیت درخواست فروشندگی فروشگاه <b>{{storeName}}</b>: «<b>{{status}}</b>».</p><p>از همراهی شما سپاسگزاریم — تیم دیجی‌استور</p>",
    builtin: true,
  },
];

export async function getEmailSettings(): Promise<EmailSettings> {
  try {
    const row = await db.setting.findUnique({ where: { key: "email" } });
    if (!row) return DEFAULT_EMAIL_SETTINGS;
    return { ...DEFAULT_EMAIL_SETTINGS, ...JSON.parse(row.value) };
  } catch {
    return DEFAULT_EMAIL_SETTINGS;
  }
}

export async function saveEmailSettings(s: EmailSettings) {
  await db.setting.upsert({
    where: { key: "email" },
    update: { value: JSON.stringify(s) },
    create: { key: "email", value: JSON.stringify(s) },
  });
}

export async function getTemplates(): Promise<EmailTemplate[]> {
  try {
    const row = await db.setting.findUnique({ where: { key: "email-templates" } });
    const saved: EmailTemplate[] = row ? JSON.parse(row.value) : [];
    // ادغام قالب‌های توکار (که ممکن است به‌روز شده باشند) با قالب‌های سفارشی
    const custom = saved.filter((t) => !DEFAULT_TEMPLATES.some((d) => d.id === t.id));
    const overridden = DEFAULT_TEMPLATES.map(
      (d) => saved.find((s) => s.id === d.id) || d
    );
    return [...overridden, ...custom];
  } catch {
    return DEFAULT_TEMPLATES;
  }
}

export async function saveTemplates(list: EmailTemplate[]) {
  await db.setting.upsert({
    where: { key: "email-templates" },
    update: { value: JSON.stringify(list) },
    create: { key: "email-templates", value: JSON.stringify(list) },
  });
}

/** جایگزینی متغیرهای {{key}} در متن */
export function renderTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? "");
}

/** ساخت HTML کامل ایمیل با قالب برند دیجی‌استور */
export function wrapEmailHtml(inner: string): string {
  return `<!doctype html><html lang="fa" dir="rtl"><body style="margin:0;padding:24px;background:#f4f5f7;font-family:Tahoma,Arial,sans-serif">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;border:1px solid #e5e7eb">
    <div style="background:linear-gradient(270deg,#ef4056,#d62839);padding:20px 24px;text-align:center">
      <span style="color:#fff;font-size:20px;font-weight:bold">دیجی‌استور</span>
    </div>
    <div style="padding:24px;color:#1f2937;font-size:14px;line-height:2">${inner}</div>
    <div style="padding:16px 24px;border-top:1px solid #f3f4f6;color:#9ca3af;font-size:11px;text-align:center">
      این ایمیل به‌صورت خودکار ارسال شده است — دیجی‌استور، بازار آنلاین ایران
    </div>
  </div></body></html>`;
}

/* ---------- ارسال ---------- */
export interface SendEmailResult {
  ok: boolean;
  status: "sent" | "simulated" | "failed";
  message: string;
}

const EMAIL_TIMEOUT = 8000;

export async function sendEmail(
  to: string,
  subject: string,
  bodyHtml: string,
  opts?: { toName?: string; template?: string }
): Promise<SendEmailResult> {
  const settings = await getEmailSettings();

  if (!settings.enabled) {
    return { ok: false, status: "failed", message: "سرور ایمیل غیرفعال است" };
  }

  // ---- حالت آزمایشی: ثبت در صندوق خروجی ----
  if (settings.simulation) {
    await db.emailLog.create({
      data: {
        to,
        toName: opts?.toName || null,
        subject,
        body: bodyHtml,
        template: opts?.template || null,
        status: "simulated",
        response: "ارسال آزمایشی — برای ارسال واقعی Relay/SMTP را در تنظیمات وارد و حالت آزمایشی را خاموش کنید",
      },
    });
    return { ok: true, status: "simulated", message: "ایمیل (آزمایشی) در صندوق خروجی ثبت شد" };
  }

  // ---- ارسال واقعی از طریق Relay HTTP (مثل Resend / Mailgun / SMTP-Relay) ----
  if (!settings.relayUrl) {
    const res = "آدرس Relay برای ارسال واقعی تنظیم نشده است";
    await db.emailLog.create({
      data: { to, toName: opts?.toName || null, subject, body: bodyHtml, template: opts?.template || null, status: "failed", response: res },
    });
    return { ok: false, status: "failed", message: res };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), EMAIL_TIMEOUT);
    const res = await fetch(settings.relayUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(settings.password ? { Authorization: `Bearer ${settings.password}` } : {}),
      },
      body: JSON.stringify({
        from: `${settings.fromName} <${settings.from}>`,
        to: opts?.toName ? `${opts.toName} <${to}>` : to,
        subject,
        html: bodyHtml,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    const text = (await res.text()).slice(0, 500);
    const ok = res.ok;

    await db.emailLog.create({
      data: {
        to,
        toName: opts?.toName || null,
        subject,
        body: bodyHtml,
        template: opts?.template || null,
        status: ok ? "sent" : "failed",
        response: `HTTP ${res.status} — ${text}`,
      },
    });
    return {
      ok,
      status: ok ? "sent" : "failed",
      message: ok ? "ایمیل ارسال شد" : `خطای سرور ایمیل (کد ${res.status})`,
    };
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : "خطای شبکه";
    await db.emailLog.create({
      data: { to, toName: opts?.toName || null, subject, body: bodyHtml, template: opts?.template || null, status: "failed", response: `خطای اتصال: ${msg}` },
    });
    return { ok: false, status: "failed", message: `اتصال به سرور ایمیل برقرار نشد: ${msg}` };
  }
}

/** ارسال ایمیل بر اساس قالب ذخیره‌شده (با امکان جایگزینی موضوع) */
export async function sendTemplateEmail(
  templateId: string,
  to: string,
  vars: Record<string, string>,
  toName?: string,
  subjectOverride?: string
): Promise<SendEmailResult> {
  const templates = await getTemplates();
  const t = templates.find((x) => x.id === templateId);
  if (!t) return { ok: false, status: "failed", message: "قالب ایمیل یافت نشد" };
  return sendEmail(
    to,
    subjectOverride || renderTemplate(t.subject, vars),
    wrapEmailHtml(renderTemplate(t.body, vars)),
    { toName, template: templateId }
  );
}
