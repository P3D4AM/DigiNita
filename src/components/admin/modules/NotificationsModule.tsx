"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2, FlaskConical, Loader2, Mail, MessageSquare, Power, Save, Send,
  Sparkles, Users, XCircle,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, timeAgo } from "@/lib/persian";
import { sanitizeHtml } from "@/lib/sanitize";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  EmptyState, KpiCard, ModuleHeader, SectionCard, TableSkeleton, Th, Td,
} from "@/components/admin/shared";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ---------- types ---------- */
interface SmsProviderField {
  key: string;
  label: string;
  placeholder: string;
  hint?: string;
  type?: "text" | "password";
}
interface SmsProviderRef {
  id: string;
  name: string;
  company: string;
  color: string;
  docs: string;
  fields: SmsProviderField[];
}
interface SmsSettingsRef {
  provider: string;
  simulation: boolean;
  enabled: boolean;
  configs: Record<string, Record<string, string>>;
}
interface SmsLogRow {
  id: string;
  provider: string;
  to: string;
  message: string;
  template: string | null;
  status: string;
  response: string | null;
  createdAt: string;
}
interface EmailSettingsRef {
  simulation: boolean;
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  from: string;
  fromName: string;
  relayUrl: string;
}
interface EmailTemplateRef {
  id: string;
  title: string;
  subject: string;
  body: string;
  builtin: boolean;
}
interface EmailLogRow {
  id: string;
  to: string;
  toName: string | null;
  subject: string;
  status: string;
  template: string | null;
  response: string | null;
  preview: string;
  createdAt: string;
}

type Tab = "sms" | "email" | "logs";

function StatusPill({ status }: { status: string }) {
  const map: Record<string, { label: string; cls: string; icon: React.ComponentType<{ className?: string }> }> = {
    sent: { label: "ارسال شد", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20", icon: CheckCircle2 },
    simulated: { label: "آزمایشی", cls: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20", icon: FlaskConical },
    failed: { label: "ناموفق", cls: "bg-digi/10 text-digi border-digi/20", icon: XCircle },
  };
  const s = map[status] || { label: status, cls: "bg-secondary text-muted-foreground border-border", icon: XCircle };
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap", s.cls)}>
      <s.icon className="w-3 h-3" />
      {s.label}
    </span>
  );
}

/** Notification system module — SMS panel + email server + delivery logs */
export function NotificationsModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [tab, setTab] = useState<Tab>("sms");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const [smsSettings, setSmsSettings] = useState<SmsSettingsRef | null>(null);
  const [smsProviders, setSmsProviders] = useState<SmsProviderRef[]>([]);
  const [smsLogs, setSmsLogs] = useState<SmsLogRow[]>([]);
  const [emailSettings, setEmailSettings] = useState<EmailSettingsRef | null>(null);
  const [emailTemplates, setEmailTemplates] = useState<EmailTemplateRef[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailLogRow[]>([]);

  // send forms
  const [smsTo, setSmsTo] = useState("09121234567");
  const [smsText, setSmsText] = useState("فروش ویژه دیجی‌استور شروع شد! تا ۵۰٪ تخفیف ✅");
  const [bulkText, setBulkText] = useState("");
  const [mailTo, setMailTo] = useState("customer@example.com");
  const [mailSubject, setMailSubject] = useState("ایمیل آزمایشی دیجی‌استور");
  const [mailBody, setMailBody] = useState("<p>این یک <b>ایمیل آزمایشی</b> است.</p>");
  const [tplTo, setTplTo] = useState("customer@example.com");
  const [tplId, setTplId] = useState("welcome");
  const [sending, setSending] = useState(false);
  const [openTpl, setOpenTpl] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/notifications`);
      setSmsSettings(d.sms.settings);
      setSmsProviders(d.sms.providers);
      setSmsLogs(d.sms.logs);
      setEmailSettings(d.email.settings);
      setEmailTemplates(d.email.templates);
      setEmailLogs(d.email.logs);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  /* ---------- actions ---------- */
  async function saveSms() {
    if (!user || !smsSettings) return;
    setSaving("sms");
    try {
      await adminFetch(user)(`/api/admin/notifications`, {
        method: "PUT",
        body: JSON.stringify({ sms: smsSettings }),
      });
      toast.success("تنظیمات پیامک ذخیره شد");
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  }

  async function saveEmail() {
    if (!user || !emailSettings) return;
    setSaving("email");
    try {
      await adminFetch(user)(`/api/admin/notifications`, {
        method: "PUT",
        body: JSON.stringify({ email: emailSettings }),
      });
      toast.success("تنظیمات ایمیل ذخیره شد");
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  }

  async function saveTemplates() {
    if (!user) return;
    setSaving("templates");
    try {
      await adminFetch(user)(`/api/admin/notifications`, {
        method: "PUT",
        body: JSON.stringify({ templates: emailTemplates }),
      });
      toast.success("قالب‌های ایمیل ذخیره شدند");
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(null);
    }
  }

  async function post(body: Record<string, unknown>, successMsg: string) {
    if (!user) return false;
    setSending(true);
    try {
      const d = await adminFetch(user)(`/api/admin/notifications`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      toast.success(successMsg, { description: d.result });
      refreshAll();
      load();
      return true;
    } catch (e: any) {
      toast.error(e.message, { description: "جزئیات در تاریخچه ارسال ثبت شد" });
      load();
      return false;
    } finally {
      setSending(false);
    }
  }

  const smsStats = {
    total: smsLogs.length,
    sent: smsLogs.filter((l) => l.status === "sent").length,
    simulated: smsLogs.filter((l) => l.status === "simulated").length,
    failed: smsLogs.filter((l) => l.status === "failed").length,
  };
  const emailStats = {
    total: emailLogs.length,
    sent: emailLogs.filter((l) => l.status === "sent").length,
    simulated: emailLogs.filter((l) => l.status === "simulated").length,
    failed: emailLogs.filter((l) => l.status === "failed").length,
  };

  const TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: "sms", label: "پنل پیامک", icon: MessageSquare },
    { id: "email", label: "سرور ایمیل", icon: Mail },
    { id: "logs", label: "تاریخچه ارسال", icon: Send },
  ];

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="سامانه اطلاع‌رسانی"
        description="پنل‌های پیامکی ایرانی، سرور ایمیل با قالب‌های آماده و تاریخچه تحویل"
      />

      {/* tabs */}
      <div className="flex gap-1.5 border-b border-border pb-px overflow-x-auto custom-scroll">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex items-center gap-1.5 px-4 h-10 text-sm font-bold border-b-2 -mb-px transition-colors whitespace-nowrap",
              tab === t.id ? "border-digi text-digi" : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {loading && !smsSettings ? (
        <TableSkeleton rows={3} cols={3} />
      ) : (
        <>
          {/* ================= SMS TAB ================= */}
          {tab === "sms" && smsSettings && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <KpiCard title="کل پیامک‌ها" value={fa(smsStats.total)} icon={MessageSquare} tone="digi" />
                <KpiCard title="ارسال موفق" value={fa(smsStats.sent)} icon={CheckCircle2} tone="green" />
                <KpiCard title="حالت آزمایشی" value={fa(smsStats.simulated)} icon={FlaskConical} tone="violet" hint="ثبت در لاگ بدون ارسال" />
                <KpiCard title="ناموفق" value={fa(smsStats.failed)} icon={XCircle} tone="amber" />
              </div>

              {/* provider cards */}
              <SectionCard title="انتخاب پنل پیامکی">
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
                  {smsProviders.map((p) => (
                    <button
                      key={p.id}
                      onClick={() => setSmsSettings({ ...smsSettings, provider: p.id })}
                      className={cn(
                        "rounded-xl border p-3 text-right transition-all",
                        smsSettings.provider === p.id
                          ? "border-digi bg-digi/5 shadow-sm"
                          : "border-border hover:border-digi/40"
                      )}
                    >
                      <div className="flex items-center gap-2 mb-1.5">
                        <span className="w-8 h-8 rounded-lg grid place-items-center text-white shrink-0" style={{ background: p.color }}>
                          <MessageSquare className="w-4 h-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold truncate">{p.name}</span>
                          <span className="block text-[10px] text-muted-foreground" dir="ltr">{p.company}</span>
                        </span>
                      </div>
                      <p className="text-[10px] text-muted-foreground leading-4" dir="ltr">{p.docs}</p>
                      {smsSettings.provider === p.id && (
                        <span className="mt-2 inline-block text-[10px] font-bold text-digi">✓ پنل فعال</span>
                      )}
                    </button>
                  ))}
                </div>
              </SectionCard>

              <div className="grid lg:grid-cols-2 gap-5 items-start">
                {/* config of active provider */}
                <SectionCard
                  title={`پیکربندی ${smsProviders.find((p) => p.id === smsSettings.provider)?.name || ""}`}
                  action={
                    <div className="flex items-center gap-3">
                      <ToggleChip
                        label="حالت آزمایشی"
                        hint="پیامک فقط ثبت می‌شود، ارسال واقعی انجام نمی‌شود"
                        on={smsSettings.simulation}
                        onChange={(v) => setSmsSettings({ ...smsSettings, simulation: v })}
                      />
                      <ToggleChip
                        label="فعال"
                        on={smsSettings.enabled}
                        onChange={(v) => setSmsSettings({ ...smsSettings, enabled: v })}
                      />
                    </div>
                  }
                >
                  <div className="space-y-3">
                    {smsProviders.find((p) => p.id === smsSettings.provider)?.fields.map((f) => (
                      <div key={f.key}>
                        <Label className="text-xs mb-1.5 flex items-center gap-1.5">
                          {f.label}
                          {f.hint && <span className="font-normal text-[10px] text-muted-foreground">— {f.hint}</span>}
                        </Label>
                        <Input
                          dir="ltr"
                          type={f.type === "password" ? "text" : "text"}
                          value={smsSettings.configs[smsSettings.provider]?.[f.key] || ""}
                          onChange={(e) =>
                            setSmsSettings({
                              ...smsSettings,
                              configs: {
                                ...smsSettings.configs,
                                [smsSettings.provider]: {
                                  ...(smsSettings.configs[smsSettings.provider] || {}),
                                  [f.key]: e.target.value,
                                },
                              },
                            })
                          }
                          className="h-9 text-left text-xs"
                          placeholder={f.placeholder}
                        />
                      </div>
                    ))}
                    <p className="text-[10px] text-muted-foreground leading-5 rounded-lg bg-amber-500/10 text-amber-700 dark:text-amber-400 px-3 py-2">
                      کلیدهای API فقط برای ارسال واقعی لازم‌اند؛ در حالت آزمایشی می‌توانید همین‌طور بگذارید.
                      مقادیر ذخیره‌شده هنگام نمایش با •••••• پوشانده می‌شوند.
                    </p>
                    <Button className="w-full digi-gradient text-white hover:opacity-90" disabled={saving === "sms"} onClick={saveSms}>
                      {saving === "sms" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      ذخیره تنظیمات پیامک
                    </Button>
                  </div>
                </SectionCard>

                {/* send forms */}
                <div className="space-y-5">
                  <SectionCard title="ارسال آزمایشی">
                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs mb-1.5">شماره گیرنده</Label>
                        <Input
                          dir="ltr"
                          value={smsTo}
                          onChange={(e) => setSmsTo(e.target.value.replace(/\D/g, "").slice(0, 11))}
                          className="h-9 text-left tnum"
                          placeholder="09xxxxxxxxx"
                        />
                      </div>
                      <div>
                        <Label className="text-xs mb-1.5">متن پیامک</Label>
                        <Textarea
                          value={smsText}
                          onChange={(e) => setSmsText(e.target.value.slice(0, 400))}
                          className="text-xs min-h-20"
                        />
                      </div>
                      <Button
                        className="w-full"
                        disabled={sending || !/^09\d{9}$/.test(smsTo)}
                        onClick={() => post({ channel: "sms", action: "test", to: smsTo, message: smsText }, "نتیجه ارسال پیامک")}
                      >
                        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        ارسال پیامک آزمایشی
                      </Button>
                    </div>
                  </SectionCard>

                  <SectionCard title="ارسال گروهی به همه کاربران">
                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs mb-1.5">متن اطلاع‌رسانی (حداکثر ۵۰ کاربر اول)</Label>
                        <Textarea
                          value={bulkText}
                          onChange={(e) => setBulkText(e.target.value.slice(0, 400))}
                          className="text-xs min-h-20"
                          placeholder="مثلاً: کد تخفیف NOROOZ25 تا پایان هفته فعال است 🎉"
                        />
                      </div>
                      <Button
                        variant="outline"
                        className="w-full border-digi text-digi hover:bg-digi/5"
                        disabled={sending || bulkText.trim().length < 5}
                        onClick={() => post({ channel: "sms", action: "bulk", message: bulkText }, "ارسال گروهی انجام شد")}
                      >
                        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Users className="w-4 h-4" />}
                        ارسال به همه کاربران
                      </Button>
                    </div>
                  </SectionCard>
                </div>
              </div>
            </div>
          )}

          {/* ================= EMAIL TAB ================= */}
          {tab === "email" && emailSettings && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <KpiCard title="کل ایمیل‌ها" value={fa(emailStats.total)} icon={Mail} tone="digi" />
                <KpiCard title="ارسال موفق" value={fa(emailStats.sent)} icon={CheckCircle2} tone="green" />
                <KpiCard title="صندوق خروجی" value={fa(emailStats.simulated)} icon={FlaskConical} tone="violet" />
                <KpiCard title="ناموفق" value={fa(emailStats.failed)} icon={XCircle} tone="amber" />
              </div>

              <div className="grid lg:grid-cols-2 gap-5 items-start">
                {/* SMTP / relay settings */}
                <SectionCard
                  title="تنظیمات سرور ایمیل"
                  action={
                    <div className="flex items-center gap-3">
                      <ToggleChip
                        label="حالت آزمایشی"
                        hint="ایمیل در صندوق خروجی ثبت می‌شود"
                        on={emailSettings.simulation}
                        onChange={(v) => setEmailSettings({ ...emailSettings, simulation: v })}
                      />
                      <ToggleChip
                        label="فعال"
                        on={emailSettings.enabled}
                        onChange={(v) => setEmailSettings({ ...emailSettings, enabled: v })}
                      />
                    </div>
                  }
                >
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs mb-1.5">SMTP هاست</Label>
                        <Input dir="ltr" value={emailSettings.host} onChange={(e) => setEmailSettings({ ...emailSettings, host: e.target.value })} className="h-9 text-left text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs mb-1.5">پورت</Label>
                        <Input dir="ltr" inputMode="numeric" value={emailSettings.port} onChange={(e) => setEmailSettings({ ...emailSettings, port: Number(e.target.value.replace(/\D/g, "")) || 0 })} className="h-9 text-left tnum text-xs" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs mb-1.5">نام کاربری</Label>
                        <Input dir="ltr" value={emailSettings.username} onChange={(e) => setEmailSettings({ ...emailSettings, username: e.target.value })} className="h-9 text-left text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs mb-1.5">رمز عبور</Label>
                        <Input dir="ltr" value={emailSettings.password} onChange={(e) => setEmailSettings({ ...emailSettings, password: e.target.value })} className="h-9 text-left text-xs" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs mb-1.5">آدرس فرستنده</Label>
                        <Input dir="ltr" value={emailSettings.from} onChange={(e) => setEmailSettings({ ...emailSettings, from: e.target.value })} className="h-9 text-left text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs mb-1.5">نام فرستنده</Label>
                        <Input value={emailSettings.fromName} onChange={(e) => setEmailSettings({ ...emailSettings, fromName: e.target.value })} className="h-9 text-xs" />
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs mb-1.5">آدرس Relay برای ارسال واقعی (Resend / Mailgun / SMTP-Relay)</Label>
                      <Input dir="ltr" value={emailSettings.relayUrl} onChange={(e) => setEmailSettings({ ...emailSettings, relayUrl: e.target.value })} className="h-9 text-left text-xs" placeholder="https://api.resend.com/emails" />
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-5 rounded-lg bg-secondary/50 px-3 py-2">
                      در حالت آزمایشی ایمیل‌ها فقط در صندوق خروجی ثبت می‌شوند. برای ارسال واقعی، آدرس Relay را وارد و حالت آزمایشی را خاموش کنید.
                    </p>
                    <Button className="w-full digi-gradient text-white hover:opacity-90" disabled={saving === "email"} onClick={saveEmail}>
                      {saving === "email" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                      ذخیره تنظیمات ایمیل
                    </Button>
                  </div>
                </SectionCard>

                {/* send forms */}
                <div className="space-y-5">
                  <SectionCard title="ارسال ایمیل آزاد">
                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs mb-1.5">گیرنده</Label>
                        <Input dir="ltr" value={mailTo} onChange={(e) => setMailTo(e.target.value)} className="h-9 text-left text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs mb-1.5">موضوع</Label>
                        <Input value={mailSubject} onChange={(e) => setMailSubject(e.target.value)} className="h-9 text-xs" />
                      </div>
                      <div>
                        <Label className="text-xs mb-1.5">متن (HTML ساده)</Label>
                        <Textarea dir="ltr" value={mailBody} onChange={(e) => setMailBody(e.target.value)} className="text-xs min-h-20 text-left" />
                      </div>
                      <Button
                        className="w-full"
                        disabled={sending || !mailTo.includes("@")}
                        onClick={() => post({ channel: "email", action: "test", to: mailTo, subject: mailSubject, message: mailBody }, "نتیجه ارسال ایمیل")}
                      >
                        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                        ارسال ایمیل
                      </Button>
                    </div>
                  </SectionCard>

                  <SectionCard title="ارسال با قالب آماده">
                    <div className="space-y-3">
                      <div>
                        <Label className="text-xs mb-1.5">قالب</Label>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {emailTemplates.map((t) => (
                            <button
                              key={t.id}
                              onClick={() => setTplId(t.id)}
                              className={cn(
                                "rounded-lg border px-2.5 py-2 text-[11px] font-bold transition-colors",
                                tplId === t.id ? "border-digi bg-digi/5 text-digi" : "border-border hover:border-digi/40"
                              )}
                            >
                              {t.title}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <Label className="text-xs mb-1.5">گیرنده</Label>
                        <Input dir="ltr" value={tplTo} onChange={(e) => setTplTo(e.target.value)} className="h-9 text-left text-xs" />
                      </div>
                      <Button
                        variant="outline"
                        className="w-full border-digi text-digi hover:bg-digi/5"
                        disabled={sending || !tplTo.includes("@")}
                        onClick={() => post({ channel: "email", action: "template", templateId: tplId, to: tplTo }, "نتیجه ارسال قالب")}
                      >
                        {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                        ارسال با قالب «{emailTemplates.find((t) => t.id === tplId)?.title}»
                      </Button>
                    </div>
                  </SectionCard>
                </div>
              </div>

              {/* templates editor */}
              <SectionCard
                title="قالب‌های ایمیل"
                action={
                  <Button size="sm" className="h-8" disabled={saving === "templates"} onClick={saveTemplates}>
                    {saving === "templates" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    ذخیره همه قالب‌ها
                  </Button>
                }
              >
                <div className="space-y-2.5">
                  {emailTemplates.map((t, i) => (
                    <div key={t.id} className="rounded-xl border border-border/60 overflow-hidden">
                      <button
                        onClick={() => setOpenTpl(openTpl === t.id ? null : t.id)}
                        className="w-full flex items-center justify-between gap-2 px-3.5 py-3 hover:bg-secondary/30 transition-colors text-right"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Mail className="w-4 h-4 text-digi shrink-0" />
                          <span className="text-xs font-bold truncate">{t.title}</span>
                          {t.builtin && <span className="text-[9px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground shrink-0">توکار</span>}
                          <span className="text-[10px] text-muted-foreground tnum shrink-0" dir="ltr">{`{{${t.id}}}`}</span>
                        </span>
                        <span className="text-[10px] text-muted-foreground truncate max-w-40 hidden sm:block">{t.subject}</span>
                      </button>
                      {openTpl === t.id && (
                        <div className="border-t border-border/60 p-3.5 space-y-2.5 bg-secondary/10">
                          <div>
                            <Label className="text-xs mb-1.5">موضوع</Label>
                            <Input
                              value={t.subject}
                              onChange={(e) => setEmailTemplates(emailTemplates.map((x, j) => (j === i ? { ...x, subject: e.target.value } : x)))}
                              className="h-9 text-xs"
                            />
                          </div>
                          <div>
                            <Label className="text-xs mb-1.5">متن HTML — متغیرها: {"{{name}} {{orderId}} {{amount}} {{balance}} {{points}}"}</Label>
                            <Textarea
                              dir="ltr"
                              value={t.body}
                              onChange={(e) => setEmailTemplates(emailTemplates.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))}
                              className="text-xs min-h-28 text-left"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </SectionCard>
            </div>
          )}

          {/* ================= LOGS TAB ================= */}
          {tab === "logs" && (
            <div className="grid lg:grid-cols-2 gap-5 items-start">
              <SectionCard title="آخرین پیامک‌ها" bodyClassName="p-0">
                <div className="max-h-[560px] overflow-y-auto custom-scroll">
                  {smsLogs.length === 0 ? (
                    <EmptyState text="پیامکی ارسال نشده است" />
                  ) : (
                    <ul className="divide-y divide-border/60">
                      {smsLogs.map((l) => (
                        <li key={l.id} className="px-4 py-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-bold tnum" dir="ltr">{fa(l.to)}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-muted-foreground">
                                {smsProviders.find((p) => p.id === l.provider)?.name || l.provider}
                              </span>
                              {l.template && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400">{l.template}</span>
                              )}
                            </span>
                            <StatusPill status={l.status} />
                          </div>
                          <p className="text-[11px] text-foreground leading-5 line-clamp-2">{l.message}</p>
                          {l.response && <p className="text-[10px] text-muted-foreground leading-4 line-clamp-1" dir="ltr">{l.response}</p>}
                          <p className="text-[10px] text-muted-foreground">{timeAgo(l.createdAt)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </SectionCard>

              <SectionCard title="آخرین ایمیل‌ها" bodyClassName="p-0">
                <div className="max-h-[560px] overflow-y-auto custom-scroll">
                  {emailLogs.length === 0 ? (
                    <EmptyState text="ایمیلی ارسال نشده است" />
                  ) : (
                    <ul className="divide-y divide-border/60">
                      {emailLogs.map((l) => (
                        <li key={l.id} className="px-4 py-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2 min-w-0">
                              <span className="text-xs font-bold truncate" dir="ltr">{l.to}</span>
                              {l.template && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/10 text-violet-600 dark:text-violet-400 shrink-0">{l.template}</span>
                              )}
                            </span>
                            <StatusPill status={l.status} />
                          </div>
                          <p className="text-[11px] text-foreground font-bold leading-5 truncate">{l.subject}</p>
                          <p className="text-[10px] text-muted-foreground leading-4 line-clamp-2" dir="ltr" dangerouslySetInnerHTML={{ __html: sanitizeHtml(l.preview) }} />
                          <p className="text-[10px] text-muted-foreground">{timeAgo(l.createdAt)}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </SectionCard>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ---------- small toggle chip ---------- */
function ToggleChip({
  label, on, onChange, hint,
}: {
  label: string;
  on: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <button
      onClick={() => onChange(!on)}
      title={hint || label}
      className={cn(
        "flex items-center gap-1.5 px-2.5 h-8 rounded-full border text-[11px] font-bold transition-colors",
        on ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "border-border text-muted-foreground"
      )}
    >
      <Power className="w-3 h-3" />
      {label}
      <span className={cn("w-4 h-2 rounded-full transition-colors", on ? "bg-emerald-500" : "bg-muted-foreground/30")} />
    </button>
  );
}
