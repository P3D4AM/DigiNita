import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import {
  getSmsSettings, saveSmsSettings, SMS_PROVIDERS, sendSms, type SmsSettings,
} from "@/lib/sms";
import { logRouteError } from "@/lib/logger";
import {
  getEmailSettings, saveEmailSettings, getTemplates, saveTemplates,
  sendEmail, sendTemplateEmail, wrapEmailHtml,
  type EmailTemplate,
} from "@/lib/email";

/* ===== مدیریت سامانه اطلاع‌رسانی: پنل پیامک + سرور ایمیل (ادمین) ===== */

export async function GET(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const [smsSettings, emailSettings, templates, smsLogs, emailLogs, users] = await Promise.all([
      getSmsSettings(),
      getEmailSettings(),
      getTemplates(),
      db.smsLog.findMany({ orderBy: { createdAt: "desc" }, take: 60 }),
      db.emailLog.findMany({ orderBy: { createdAt: "desc" }, take: 60 }),
      db.user.findMany({
        where: { role: "user" },
        select: { id: true, name: true, phone: true, email: true },
        take: 100,
      }),
    ]);

    return NextResponse.json({
      sms: {
        settings: { ...smsSettings, configs: maskConfigs(smsSettings) },
        providers: SMS_PROVIDERS.map((p) => ({
          id: p.id, name: p.name, company: p.company, color: p.color, docs: p.docs, fields: p.fields,
        })),
        logs: smsLogs.map((l) => ({
          id: l.id, provider: l.provider, to: l.to, message: l.message,
          template: l.template, status: l.status, response: l.response,
          createdAt: l.createdAt.toISOString(),
        })),
        stats: {
          total: smsLogs.length,
          sent: smsLogs.filter((l) => l.status === "sent").length,
          simulated: smsLogs.filter((l) => l.status === "simulated").length,
          failed: smsLogs.filter((l) => l.status === "failed").length,
        },
      },
      email: {
        settings: { ...emailSettings, password: emailSettings.password ? "••••••" : "" },
        templates,
        logs: emailLogs.map((l) => ({
          id: l.id, to: l.to, toName: l.toName, subject: l.subject,
          status: l.status, template: l.template, response: l.response,
          preview: l.body.slice(0, 300),
          createdAt: l.createdAt.toISOString(),
        })),
        stats: {
          total: emailLogs.length,
          sent: emailLogs.filter((l) => l.status === "sent").length,
          simulated: emailLogs.filter((l) => l.status === "simulated").length,
          failed: emailLogs.filter((l) => l.status === "failed").length,
        },
      },
      users,
    });
  } catch (e) {
    logRouteError("/api/admin/notifications", e);
    return NextResponse.json({ error: "خطا در دریافت تنظیمات اطلاع‌رسانی" }, { status: 500 });
  }
}

/** پوشاندن مقادیر حساس (پسورد‌ها) هنگام ارسال به کلاینت — مقدار واقعی از دیتابیس خوانده می‌شود */
function maskConfigs(s: SmsSettings) {
  const masked: Record<string, Record<string, string>> = {};
  for (const [pid, cfg] of Object.entries(s.configs)) {
    masked[pid] = {};
    for (const [k, v] of Object.entries(cfg)) {
      const provider = SMS_PROVIDERS.find((p) => p.id === pid);
      const isSecret = provider?.fields.find((f) => f.key === k)?.type === "password";
      masked[pid][k] = isSecret && v ? "••••••" : v;
    }
  }
  return masked;
}

/**
 * POST — ارسال آزمایشی/دسته‌ای:
 *  { channel: "sms", action: "test", to, message }
 *  { channel: "sms", action: "bulk", message, audience: "all" }
 *  { channel: "email", action: "test", to, subject?, message }
 *  { channel: "email", action: "template", templateId, to, vars? }
 */
export async function POST(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const { channel, action, ...rest } = await req.json();

    if (channel === "sms") {
      if (action === "test") {
        const to = String(rest.to || "").replace(/\D/g, "");
        const message = String(rest.message || "این یک پیامک آزمایشی از دیجی‌استور است ✅");
        if (!/^09\d{9}$/.test(to)) return NextResponse.json({ error: "شماره موبایل معتبر نیست (۰۹…)" }, { status: 400 });
        const result = await sendSms(to, message, "test");
        return NextResponse.json({ result: result.message, status: result.status }, { status: result.ok ? 200 : 400 });
      }
      if (action === "bulk") {
        const message = String(rest.message || "").trim();
        if (message.length < 5) return NextResponse.json({ error: "متن پیامک حداقل ۵ کاراکتر باشد" }, { status: 400 });
        const users = await db.user.findMany({ where: { role: "user" }, select: { phone: true } });
        const targets = users.slice(0, 50); // محدودیت امنیتی برای جلوگیری از اسپم
        const results = await Promise.allSettled(
          targets.map((u) => sendSms(u.phone, message, "bulk"))
        );
        const okCount = results.filter((r) => r.status === "fulfilled" && r.value.ok).length;
        return NextResponse.json({
          result: `ارسال به ${okCount} از ${targets.length} کاربر انجام شد`,
          status: okCount > 0 ? "sent" : "failed",
        });
      }
    }

    if (channel === "email") {
      if (action === "test") {
        const to = String(rest.to || "").trim();
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return NextResponse.json({ error: "آدرس ایمیل معتبر نیست" }, { status: 400 });
        const subject = String(rest.subject || "ایمیل آزمایشی دیجی‌استور");
        const message = String(rest.message || "<p>این یک <b>ایمیل آزمایشی</b> از سرور ایمیل دیجی‌استور است.</p>");
        const result = await sendEmail(to, subject, wrapEmailHtml(message), { template: "test" });
        return NextResponse.json({ result: result.message, status: result.status }, { status: result.ok ? 200 : 400 });
      }
      if (action === "template") {
        const to = String(rest.to || "").trim();
        const templateId = String(rest.templateId || "");
        const vars = rest.vars && typeof rest.vars === "object" ? rest.vars : {};
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return NextResponse.json({ error: "آدرس ایمیل معتبر نیست" }, { status: 400 });
        const templates = await getTemplates();
        const t = templates.find((x) => x.id === templateId);
        if (!t) return NextResponse.json({ error: "قالب یافت نشد" }, { status: 404 });
        const result = await sendTemplateEmail(templateId, to, {
          name: "مشتری دیجی‌استور",
          orderId: "نمونه-۱۲۳",
          amount: "۱,۰۰۰,۰۰۰",
          balance: "۵,۰۰۰,۰۰۰",
          points: "۲۵۰",
          ...vars,
        });
        return NextResponse.json({ result: result.message, status: result.status }, { status: result.ok ? 200 : 400 });
      }
    }

    return NextResponse.json({ error: "عملیات نامعتبر است" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/notifications", e);
    return NextResponse.json({ error: "خطا در ارسال" }, { status: 500 });
  }
}

/**
 * PUT — ذخیره تنظیمات:
 *  { sms?: SmsSettings } — مقادیر «••••••» حفظ می‌شوند
 *  { email?: EmailSettings }
 *  { templates?: EmailTemplate[] }
 */
export async function PUT(req: NextRequest) {
  if (!(await requireAdmin(req))) return unauthorized();
  try {
    const { sms, email, templates } = await req.json();

    if (sms) {
      const current = await getSmsSettings();
      // بازگرداندن مقادیر مخفی‌شده
      const configs: Record<string, Record<string, string>> = {};
      for (const [pid, cfg] of Object.entries({ ...current.configs, ...(sms.configs || {}) })) {
        const prev = current.configs[pid] || {};
        configs[pid] = {};
        for (const [k, v] of Object.entries(cfg as Record<string, string>)) {
          configs[pid][k] = v === "••••••" ? prev[k] || "" : v;
        }
      }
      await saveSmsSettings({
        provider: sms.provider || current.provider,
        simulation: !!sms.simulation,
        enabled: sms.enabled !== false,
        configs,
      });
    }

    if (email) {
      const current = await getEmailSettings();
      await saveEmailSettings({
        simulation: !!email.simulation,
        enabled: email.enabled !== false,
        host: email.host || current.host,
        port: Number(email.port) || current.port,
        secure: !!email.secure,
        username: email.username || current.username,
        password: email.password === "••••••" || !email.password ? current.password : email.password,
        from: email.from || current.from,
        fromName: email.fromName || current.fromName,
        relayUrl: email.relayUrl !== undefined ? email.relayUrl : current.relayUrl,
      });
    }

    if (Array.isArray(templates)) {
      const clean = templates
        .filter((t: EmailTemplate) => t.id && t.subject && t.body)
        .map((t: EmailTemplate) => ({
          id: String(t.id).trim(),
          title: String(t.title || t.id).trim(),
          subject: String(t.subject).trim(),
          body: String(t.body),
          builtin: DEFAULT_TEMPLATE_IDS.includes(String(t.id)) || !!t.builtin,
        }));
      await saveTemplates(clean);
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    logRouteError("/api/admin/notifications", e);
    return NextResponse.json({ error: "خطا در ذخیره تنظیمات" }, { status: 500 });
  }
}

const DEFAULT_TEMPLATE_IDS = ["welcome", "order-placed", "wallet-topup", "loyalty-earned", "order-shipped"];
