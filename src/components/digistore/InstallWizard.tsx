"use client";

import { useMemo, useState } from "react";
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Clipboard, Container, Copy, Cpu, Download, Globe, HardDrive,
  KeyRound, Laptop, Lightbulb, Loader2, Rocket, Server, ShieldCheck,
  Smartphone, Terminal, Wrench,
} from "lucide-react";
/* Container در راهنمای Docker ویزارد استفاده می‌شود */
import { useApp } from "@/store/useApp";
import { fa } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import {
  buildLinuxScript, buildLocalCommands, buildLocalQuickScript, buildDockerCommands,
  buildSharedHostingScript, buildSharedHostingGuide, buildWindowsScript, type InstallConfig,
} from "@/components/digistore/installScripts";

/* ================================================================
   ویزارد نصب دیجی‌استور CMS
   حالت‌ها: VPS لینوکسی | سرور ویندوزی | هاست اشتراکی (cPanel) | لوکال
   خروجی:  اسکریپت نصب شخصی‌سازی‌شده + راهنمای گام‌به‌گام + عیب‌یابی
   ================================================================ */

type Mode = "linux" | "windows" | "local" | "shared";
type StepId = 0 | 1 | 2 | 3;
type LocalVariant = "quick" | "bun" | "npm" | "docker";

const STEPS: { id: StepId; title: string }[] = [
  { id: 0, title: "انتخاب محیط" },
  { id: 1, title: "تنظیمات" },
  { id: 2, title: "اسکریپت نصب" },
  { id: 3, title: "راهنمای اجرا" },
];

/* ---------- کارت انتخاب حالت ---------- */
function ModeCard({
  icon: Icon, title, desc, active, onClick, delay,
}: {
  icon: React.ComponentType<{ className?: string }>; title: string; desc: string; active: boolean; onClick: () => void; delay?: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "relative rounded-2xl border-2 p-5 text-right transition-all hover:-translate-y-1 hover:shadow-lg flex flex-col gap-2 min-h-[150px]",
        active ? "border-digi bg-digi/5 shadow-md" : "border-border bg-card",
        delay
      )}
    >
      {active && (
        <span className="absolute top-3 left-3 w-6 h-6 rounded-full bg-digi text-white grid place-items-center">
          <Check className="w-3.5 h-3.5" />
        </span>
      )}
      <Icon className={cn("w-8 h-8", active ? "text-digi" : "text-muted-foreground")} />
      <span className="font-extrabold">{title}</span>
      <span className="text-[12px] text-muted-foreground leading-5">{desc}</span>
    </button>
  );
}

/* ---------- بلوک ترمینال با دکمه کپی ---------- */
function TerminalBlock({ code, title, lang = "bash", maxH = "max-h-[480px]" }: { code: string; title: string; lang?: string; maxH?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(code).then(() => {
      setCopied(true);
      toast.success("کپی شد!");
      setTimeout(() => setCopied(false), 1800);
    }).catch(() => toast.error("کپی ناموفق بود"));
  };
  const download = () => {
    const name = lang === "ps1" ? "install.ps1" : lang === "local" ? "local-setup.txt" : "install.sh";
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`فایل ${name} دانلود شد`);
  };
  return (
    <div className="rounded-xl overflow-hidden border border-border" dir="ltr">
      <div className="flex items-center justify-between bg-secondary px-3 py-2" dir="rtl">
        <div className="flex items-center gap-2 text-xs font-bold text-muted-foreground">
          <Terminal className="w-3.5 h-3.5" />
          {title}
        </div>
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={copy}>
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            کپی
          </Button>
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={download}>
            <Download className="w-3.5 h-3.5" />
            دانلود
          </Button>
        </div>
      </div>
      <pre className={cn("bg-zinc-950 text-zinc-100 text-[12px] leading-6 p-4 overflow-auto custom-scroll", maxH)} dir="ltr">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/* ---------- آیتم عیب‌یابی ---------- */
function TroubleItem({ q, a }: { q: string; a: string }) {
  return (
    <AccordionItem value={q}>
      <AccordionTrigger className="text-right text-[13px] font-bold hover:no-underline">
        {q}
      </AccordionTrigger>
      <AccordionContent className="text-[12.5px] leading-7 text-muted-foreground">
        {a}
      </AccordionContent>
    </AccordionItem>
  );
}

export function InstallWizard() {
  const navigate = useApp((s) => s.navigate);
  const [mode, setMode] = useState<Mode>("linux");
  const [step, setStep] = useState<StepId>(0);

  /* فرم تنظیمات */
  const [domain, setDomain] = useState("mystore.ir");
  const [apiSub, setApiSub] = useState("api");
  const [wsSub, setWsSub] = useState("ws");
  const [sslEmail, setSslEmail] = useState("admin@mystore.ir");
  const [adminPhone, setAdminPhone] = useState("09120000000");
  const [adminPassword, setAdminPassword] = useState("Digi@Store1404");
  const [appDir, setAppDir] = useState("/var/www/digistore");
  const [winDir, setWinDir] = useState("C:\\digistore");
  const [dbEngine, setDbEngine] = useState<"sqlite" | "postgres">("sqlite");

  /* حالت لوکال — نوع راه‌اندازی و سیستم‌عامل */
  const [localVariant, setLocalVariant] = useState<LocalVariant>("quick");
  const [localOs, setLocalOs] = useState<"linux" | "windows">("linux");

  const isVps = mode === "linux" || mode === "windows";
  const needsDomain = isVps || mode === "shared";

  const config: InstallConfig = useMemo(
    () => ({
      domain: domain.replace(/^https?:\/\//, "").replace(/\/$/, "").trim() || "mystore.ir",
      apiSub: apiSub.trim(),
      wsSub: wsSub.trim(),
      sslEmail: sslEmail.trim(),
      adminPhone: adminPhone.trim(),
      adminPassword,
      appDir: mode === "windows" ? winDir : appDir,
      dbEngine: mode === "linux" ? dbEngine : "sqlite",
    }),
    [domain, apiSub, wsSub, sslEmail, adminPhone, adminPassword, appDir, winDir, mode, dbEngine]
  );

  const linuxScript = useMemo(() => (mode === "linux" ? buildLinuxScript(config) : ""), [mode, config]);
  const windowsScript = useMemo(() => (mode === "windows" ? buildWindowsScript(config) : ""), [mode, config]);
  const localCommands = useMemo(
    () => buildLocalCommands(config.adminPhone, localVariant === "npm" ? "npm" : "bun"),
    [config.adminPhone, localVariant]
  );
  const localQuickScript = useMemo(
    () => buildLocalQuickScript(localOs),
    [localOs]
  );
  const dockerCommands = useMemo(() => buildDockerCommands(), []);
  const sharedScript = useMemo(() => (mode === "shared" ? buildSharedHostingScript(config) : ""), [mode, config]);
  const sharedGuide = useMemo(() => (mode === "shared" ? buildSharedHostingGuide(config) : ""), [mode, config]);

  const canGoNext =
    step === 0 ||
    step === 1 ||
    step === 2;

  const validDomain = /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/i.test(config.domain);
  const validPhone = /^0\d{10}$/.test(config.adminPhone);
  const validPass = config.adminPassword.length >= 6;

  /* چیزی که اسکریپت نصب می‌کند (نمایشی) */
  const techList = mode === "linux" ? [
    { name: "Node.js 22 LTS", desc: "موتور اجرای CMS" },
    { name: "Bun", desc: "نصب وابستگی‌ها و اجرای سریع" },
    { name: "PM2", desc: "اجرای همیشگی + ری‌استارت خودکار" },
    { name: "Redis", desc: "کش و صف پیام" },
    { name: dbEngine === "postgres" ? "PostgreSQL 16" : "SQLite", desc: dbEngine === "postgres" ? "دیتابیس حرفه‌ای + انتقال داده خودکار" : "دیتابیس فایلی سبک و مطمئن" },
    { name: "Nginx", desc: "درگاه ورودی + WebSocket" },
    { name: "Certbot (SSL رایگان)", desc: "HTTPS با تمدید خودکار" },
    { name: "UFW Firewall", desc: "امن‌سازی پورت‌ها" },
    { name: "سرویس Realtime", desc: "چت و اعلان‌های زنده (port 3003)" },
  ] : mode === "windows" ? [
    { name: "Node.js LTS", desc: "موتور اجرای CMS" },
    { name: "Bun", desc: "نصب وابستگی‌ها و اجرای سریع" },
    { name: "PM2 + Startup", desc: "اجرای همیشگی + بوت خودکار ویندوز" },
    { name: "Memurai (اختیاری)", desc: "سازگار Redis برای ویندوز" },
    { name: "Caddy", desc: "درگاه ورودی + HTTPS خودکار + WebSocket" },
    { name: "فایروال ویندوز", desc: "باز کردن پورت‌های ۸۰/۴۴۳" },
    { name: "سرویس Realtime", desc: "چت و اعلان‌های زنده (port 3003)" },
  ] : mode === "shared" ? [
    { name: "Setup Node.js App", desc: "محیط Node سی‌پنل (CloudLinux)" },
    { name: "SQLite", desc: "دیتابیس فایلی — بدون نیاز به سرویس جانبی" },
    { name: "npm + Prisma", desc: "نصب وابستگی‌ها و ساخت دیتابیس" },
    { name: "بیلد پروداکشن", desc: "خروجی استندالون Next.js" },
    { name: "HTTPS دامنه", desc: "روی SSL خود هاست فعال است" },
  ] : [
    { name: "Bun", desc: "نصب وابستگی‌ها و اجرای dev" },
    { name: "SQLite", desc: "دیتابیس فایلی — بدون نصب جداگانه" },
    { name: "سرویس Realtime", desc: "چت و اعلان‌های زنده (port 3003)" },
    { name: "داده‌های نمونه", desc: "محصولات، بلاگ و کاربران تست" },
    { name: "Docker (اختیاری)", desc: "اجرای کل استک در کانتینر" },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* ===== هدر ===== */}
      <header className="rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black flex items-center gap-2.5">
              <Rocket className="w-7 h-7 text-digi" />
              ویزارد نصب دیجی‌استور CMS
            </h1>
            <p className="text-sm text-muted-foreground mt-2 leading-6 max-w-2xl">
              تمام کارهای تکراری نصب — از نصب فناوری‌های ارتباطی (WebSocket، Redis، Nginx، SSL) تا ساخت دیتابیس و مدیر فروشگاه —
              به‌صورت خودکار انجام می‌شود. فقط محیط را انتخاب کنید، دامنه‌تان را وارد کنید و اسکریپت آماده را روی سرور اجرا کنید.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate({ type: "home" })}>
            <ArrowRight className="w-4 h-4" /> بازگشت به فروشگاه
          </Button>
        </div>

        {/* استپر */}
        <ol className="flex items-center gap-1 sm:gap-2 mt-6 overflow-x-auto pb-1" aria-label="مراحل ویزارد">
          {STEPS.map((s, i) => (
            <li key={s.id} className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                onClick={() => setStep(s.id)}
                className={cn(
                  "flex items-center gap-2 rounded-full px-3 sm:px-4 py-2 text-[12px] font-bold transition-colors",
                  step === s.id ? "bg-digi text-white" : step > s.id ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-secondary text-muted-foreground"
                )}
              >
                <span className={cn(
                  "w-5 h-5 rounded-full grid place-items-center text-[10px] font-black",
                  step === s.id ? "bg-white/25" : step > s.id ? "bg-emerald-500 text-white" : "bg-border"
                )}>
                  {step > s.id ? <Check className="w-3 h-3" /> : fa(s.id + 1)}
                </span>
                {s.title}
              </button>
              {i < STEPS.length - 1 && <span className="w-4 sm:w-8 h-px bg-border" />}
            </li>
          ))}
        </ol>
      </header>

      {/* ===== گام ۰: انتخاب محیط ===== */}
      {step === 0 && (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4" aria-label="انتخاب محیط نصب">
          <ModeCard
            icon={Cpu}
            title="سرور لینوکسی (VPS)"
            desc="Ubuntu / Debian — نصب کامل با Nginx + SSL رایگان + Redis + PM2. مناسب استاندارد صنعت میزبانی."
            active={mode === "linux"}
            onClick={() => setMode("linux")}
          />
          <ModeCard
            icon={Server}
            title="سرور ویندوزی"
            desc="Windows Server — نصب با PowerShell + Caddy (HTTPS خودکار) + PM2. اگر سرور ویندوزی دارید."
            active={mode === "windows"}
            onClick={() => setMode("windows")}
          />
          <ModeCard
            icon={Globe}
            title="هاست اشتراکی (cPanel)"
            desc="بدون دسترسی SSH — از طریق «Setup Node.js App» سی‌پنل + SQLite. ارزان‌ترین راه میزبانی."
            active={mode === "shared"}
            onClick={() => setMode("shared")}
          />
          <ModeCard
            icon={Laptop}
            title="لوکال (توسعه و تست)"
            desc="روی سیستم خودتان بدون سرور — اسکریپت یک‌کلیکی یا Docker؛ حتی با Node خالی."
            active={mode === "local"}
            onClick={() => setMode("local")}
          />
          <div className="lg:col-span-4 md:col-span-2 rounded-xl border border-digi/25 bg-digi/5 p-4 flex items-start gap-3">
            <Lightbulb className="w-5 h-5 text-digi shrink-0 mt-0.5" />
            <p className="text-[13px] leading-7 text-muted-foreground">
              <b className="text-foreground">نکته:</b> هر حالت، فناوری‌های ارتباطی CMS را راه می‌اندازد:
              <b> WebSocket</b> (چت و اعلان زنده)، <b>REST API</b> و <b>OAuth2/JWT</b> (داخل خود CMS)،
              <b> Webhook</b> و <b>صف پیام</b> (پنل ادمین ← بخش «سیستم و پلتفرم»).
              <b className="text-foreground"> انتخاب سریع:</b> تست شخصی → لوکال؛ میزبانی ارزان → هاست اشتراکی؛ تولید جدی → VPS لینوکسی (حداقل ۱ گیگ رم).
            </p>
          </div>
          <div className="lg:col-span-4 md:col-span-2 flex justify-start">
            <Button size="lg" onClick={() => setStep(1)} disabled={!canGoNext}>
              ادامه <ArrowLeft className="w-4 h-4" />
            </Button>
          </div>
        </section>
      )}

      {/* ===== گام ۱: تنظیمات ===== */}
      {step === 1 && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4" aria-label="تنظیمات نصب">
          {/* دامنه */}
          {needsDomain && (
            <>
              <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-4">
                <h3 className="font-extrabold flex items-center gap-2">
                  <Globe className="w-4.5 h-4.5 text-digi" /> دامنه و زیردامنه‌ها
                </h3>
                <p className="text-[12px] text-muted-foreground leading-6">
                  {mode === "shared"
                    ? "دامنه یا زیردامنه‌ای که روی هاست اشتراکی به اپ Node وصل می‌شود."
                    : "دامنه‌ای که می‌خواهید فروشگاه با آن روی اینترنت باز شود. رکورد A آن باید به IP سرور اشاره کند."}
                </p>
                <div>
                  <Label htmlFor="wz-domain">دامنه اصلی *</Label>
                  <Input
                    id="wz-domain"
                    dir="ltr"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="mystore.ir"
                    className="mt-1.5 text-left"
                  />
                  {!validDomain && <p className="text-[11px] text-digi mt-1.5">قالب دامنه معتبر نیست (مثال: mystore.ir)</p>}
                </div>
                {isVps && (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label htmlFor="wz-apisub">زیردامنه API (اختیاری)</Label>
                        <Input id="wz-apisub" dir="ltr" value={apiSub} onChange={(e) => setApiSub(e.target.value)} placeholder="api" className="mt-1.5 text-left" />
                      </div>
                      <div>
                        <Label htmlFor="wz-wssub">زیردامنه WebSocket (اختیاری)</Label>
                        <Input id="wz-wssub" dir="ltr" value={wsSub} onChange={(e) => setWsSub(e.target.value)} placeholder="ws" className="mt-1.5 text-left" />
                      </div>
                    </div>
                    <div>
                      <Label htmlFor="wz-email">ایمیل برای گواهی SSL {mode === "linux" ? "(اجباری — فقط برای Let's Encrypt)" : ""}</Label>
                      <Input id="wz-email" dir="ltr" value={sslEmail} onChange={(e) => setSslEmail(e.target.value)} placeholder="admin@mystore.ir" className="mt-1.5 text-left" />
                    </div>
                  </>
                )}
                {mode === "shared" ? (
                  <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-[11.5px] leading-6">
                    <b className="text-foreground">⚠ پیش‌نیاز حیاتی هاست اشتراکی:</b>
                    <p className="text-muted-foreground mt-1">
                      در cPanel هاستتان باید آیکون <b className="text-foreground">Setup Node.js App</b> وجود داشته باشد.
                      اگر نیست، هاست شما فقط PHP است و این CMS (که Next.js است) روی آن اجرا نمی‌شود —
                      در آن صورت از هاست Node‌دار یا VPS استفاده کنید. دیتابیس روی این حالت SQLite است و SSL هم خود هاست تأمین می‌کند.
                    </p>
                  </div>
                ) : (
                  <div className="rounded-lg bg-secondary p-3 text-[11.5px] leading-6 text-muted-foreground">
                    <b className="text-foreground">رکوردهای DNS که باید تنظیم کنید:</b>
                    <div className="mt-1.5 font-mono text-left" dir="ltr">
                      {config.domain} IN A &lt;IP سرور&gt;
                      {apiSub && <div>{apiSub}.{config.domain} IN A &lt;IP سرور&gt;</div>}
                      {wsSub && <div>{wsSub}.{config.domain} IN A &lt;IP سرور&gt;</div>}
                      www.{config.domain} IN A &lt;IP سرور&gt;
                    </div>
                  </div>
                )}
              </div>

              {/* مدیر */}
              <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-4">
                <h3 className="font-extrabold flex items-center gap-2">
                  <KeyRound className="w-4.5 h-4.5 text-digi" /> حساب مدیر و مسیر پروژه
                </h3>
                <p className="text-[12px] text-muted-foreground leading-6">
                  این مشخصات دقیقاً همان چیزی است که با آن وارد پنل مدیریت می‌شوید. اسکریپت نصب این حساب را خودش می‌سازد.
                </p>
                <div>
                  <Label htmlFor="wz-phone">شماره موبایل مدیر *</Label>
                  <Input id="wz-phone" dir="ltr" value={adminPhone} onChange={(e) => setAdminPhone(e.target.value)} placeholder="09121234567" className="mt-1.5 text-left" />
                  {!validPhone && <p className="text-[11px] text-digi mt-1.5">شماره باید ۱۱ رقم و با ۰ شروع شود</p>}
                </div>
                <div>
                  <Label htmlFor="wz-pass">رمز عبور مدیر *</Label>
                  <Input id="wz-pass" dir="ltr" type="text" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} className="mt-1.5 text-left" />
                  {!validPass && <p className="text-[11px] text-digi mt-1.5">رمز حداقل ۶ نویسه باشد</p>}
                </div>
                {isVps && (
                  <div>
                    <Label htmlFor="wz-dir">{mode === "linux" ? "مسیر پروژه روی سرور" : "مسیر پروژه روی ویندوز"}</Label>
                    <Input
                      id="wz-dir"
                      dir="ltr"
                      value={mode === "linux" ? appDir : winDir}
                      onChange={(e) => (mode === "linux" ? setAppDir(e.target.value) : setWinDir(e.target.value))}
                      className="mt-1.5 text-left"
                    />
                    <p className="text-[11px] text-muted-foreground mt-1.5">
                      فایل‌های CMS را قبل از اجرای اسکریپت در همین مسیر کپی کنید.
                    </p>
                  </div>
                )}

                {/* موتور دیتابیس — فقط لینوکس */}
                {mode === "linux" && (
                  <div className="rounded-lg border border-border p-3.5">
                    <Label className="text-[13px] font-bold">موتور دیتابیس سرور</Label>
                    <div className="grid grid-cols-2 gap-2.5 mt-2.5">
                      <button
                        type="button"
                        onClick={() => setDbEngine("sqlite")}
                        className={`rounded-lg border p-3 text-right transition-colors ${dbEngine === "sqlite" ? "border-digi bg-digi/5" : "border-border hover:bg-secondary/60"}`}
                        aria-pressed={dbEngine === "sqlite"}
                      >
                        <div className="text-[13px] font-bold flex items-center gap-1.5">
                          {dbEngine === "sqlite" && <Check className="w-3.5 h-3.5 text-digi" />}
                          SQLite — پیش‌فرض
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1 leading-5">
                          فایل db/custom.db — سبک، بدون سرویس جانبی، مناسب فروشگاه‌های کوچک و متوسط
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDbEngine("postgres")}
                        className={`rounded-lg border p-3 text-right transition-colors ${dbEngine === "postgres" ? "border-digi bg-digi/5" : "border-border hover:bg-secondary/60"}`}
                        aria-pressed={dbEngine === "postgres"}
                      >
                        <div className="text-[13px] font-bold flex items-center gap-1.5">
                          {dbEngine === "postgres" && <Check className="w-3.5 h-3.5 text-digi" />}
                          PostgreSQL
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1 leading-5">
                          نصب خودکار PostgreSQL 16 + انتقال داده‌ها — مناسب ترافیک بالا و رشد سنگین
                        </div>
                      </button>
                    </div>
                    {dbEngine === "postgres" && (
                      <p className="text-[11px] text-muted-foreground mt-2.5 leading-5">
                        اسکریپت، PostgreSQL را نصب و کاربر/دیتابیس <code dir="ltr">digistore</code> را با رمز تصادفی می‌سازد، اسکیما را اعمال و داده‌های اولیه را منتقل می‌کند. (پیش‌نمایش سندباکس مستقل از این انتخاب، روی SQLite اجرا می‌شود)
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* لوکال */}
          {mode === "local" && (
            <div className="lg:col-span-2 rounded-xl border border-border bg-card p-5 flex flex-col gap-5">
              <h3 className="font-extrabold flex items-center gap-2">
                <Laptop className="w-4.5 h-4.5 text-digi" /> راه‌اندازی لوکال — گزینه‌های شما
              </h3>
              <p className="text-sm text-muted-foreground leading-7">
                در حالت لوکال نیازی به دامنه، SSL و فایروال نیست؛ همه‌چیز روی <code className="bg-secondary px-1.5 py-0.5 rounded text-[12px]" dir="ltr">localhost</code> اجرا می‌شود.
                فقط سیستم‌عامل و روش راه‌اندازی را انتخاب کنید — اسکریپت‌ها در مرحله بعد آماده‌اند.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <Label className="text-[13px] font-bold">سیستم‌عامل شما</Label>
                  <div className="grid grid-cols-2 gap-2.5 mt-2.5">
                    <button
                      type="button"
                      onClick={() => setLocalOs("linux")}
                      className={`rounded-lg border p-3 text-right transition-colors ${localOs === "linux" ? "border-digi bg-digi/5" : "border-border hover:bg-secondary/60"}`}
                      aria-pressed={localOs === "linux"}
                    >
                      <div className="text-[13px] font-bold flex items-center gap-1.5">
                        {localOs === "linux" && <Check className="w-3.5 h-3.5 text-digi" />} Linux / macOS
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-1 leading-5">ترمینال bash — ubuntu، debian، arch، مک…</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocalOs("windows")}
                      className={`rounded-lg border p-3 text-right transition-colors ${localOs === "windows" ? "border-digi bg-digi/5" : "border-border hover:bg-secondary/60"}`}
                      aria-pressed={localOs === "windows"}
                    >
                      <div className="text-[13px] font-bold flex items-center gap-1.5">
                        {localOs === "windows" && <Check className="w-3.5 h-3.5 text-digi" />} Windows
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-1 leading-5">PowerShell — ویندوز ۱۰/۱۱</div>
                    </button>
                  </div>
                </div>
                <div>
                  <Label className="text-[13px] font-bold">روش راه‌اندازی</Label>
                  <div className="grid grid-cols-2 gap-2.5 mt-2.5">
                    {([
                      { id: "quick", title: "⚡ یک‌کلیکی", desc: "اسکریپت آماده — همه‌چیز خودکار" },
                      { id: "bun", title: "دستی با Bun", desc: "گام‌به‌گام، کنترل کامل" },
                      { id: "npm", title: "فقط Node.js", desc: "بدون نصب Bun — با npm" },
                      { id: "docker", title: "Docker", desc: "کل استک در کانتینر" },
                    ] as const).map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setLocalVariant(v.id)}
                        className={`rounded-lg border p-3 text-right transition-colors ${localVariant === v.id ? "border-digi bg-digi/5" : "border-border hover:bg-secondary/60"}`}
                        aria-pressed={localVariant === v.id}
                      >
                        <div className="text-[13px] font-bold flex items-center gap-1.5">
                          {localVariant === v.id && <Check className="w-3.5 h-3.5 text-digi" />} {v.title}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-1 leading-5">{v.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="max-w-xs">
                <Label htmlFor="wz-lphone">شماره موبایل مدیر توسعه</Label>
                <Input id="wz-lphone" dir="ltr" value={adminPhone} onChange={(e) => setAdminPhone(e.target.value)} className="mt-1.5 text-left" />
                <p className="text-[11px] text-muted-foreground mt-1.5">رمز پیش‌فرض مدیر توسعه: <code dir="ltr">admin1234</code> — بعد از اولین ورود عوضش کنید.</p>
              </div>
            </div>
          )}

          <div className="lg:col-span-2 flex items-center justify-between gap-3">
            <Button variant="outline" onClick={() => setStep(0)}>
              <ArrowRight className="w-4 h-4" /> قبلی
            </Button>
            <Button size="lg" onClick={() => setStep(2)} disabled={needsDomain && (!validDomain || !validPhone || !validPass)}>
              تولید اسکریپت نصب <ArrowLeft className="w-4 h-4" />
            </Button>
          </div>
        </section>
      )}

      {/* ===== گام ۲: اسکریپت ===== */}
      {step === 2 && (
        <section className="flex flex-col gap-4" aria-label="اسکریپت نصب">
          {/* فهرست فناوری‌ها */}
          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="font-extrabold flex items-center gap-2 mb-4">
              <ShieldCheck className="w-4.5 h-4.5 text-digi" />
              اسکریپت نصب شما همه این‌ها را خودکار نصب و راه‌اندازی می‌کند
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {techList.map((t) => (
                <div key={t.name} className="flex items-start gap-2.5 rounded-lg bg-secondary/60 p-3">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[13px] font-bold">{t.name}</div>
                    <div className="text-[11px] text-muted-foreground leading-5">{t.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {mode === "local" ? (
            <div className="flex flex-col gap-3">
              <h3 className="font-extrabold text-sm">
                {localVariant === "quick" && "⚡ راه‌اندازی یک‌کلیکی — اسکریپت آماده پروژه"}
                {localVariant === "bun" && "دستورات راه‌اندازی لوکال با Bun — به ترتیب اجرا کنید"}
                {localVariant === "npm" && "دستورات راه‌اندازی لوکال با Node.js (بدون Bun)"}
                {localVariant === "docker" && "اجرای کل استک با Docker Compose — فروشگاه + Realtime"}
              </h3>
              {localVariant === "quick" && (
                <TerminalBlock
                  code={localQuickScript}
                  title={localOs === "windows" ? "setup-local.ps1" : "setup-local.sh"}
                  lang={localOs === "windows" ? "ps1" : "bash"}
                />
              )}
              {localVariant === "docker" && <TerminalBlock code={dockerCommands} title="docker-compose" lang="local" />}
              {(localVariant === "bun" || localVariant === "npm") && (
                <TerminalBlock code={localCommands} title={`local-setup (${localVariant})`} lang="local" />
              )}
              {localVariant === "quick" && (
                <p className="text-[12px] text-muted-foreground leading-6">
                  <b className="text-foreground">نکته:</b> این فایل‌ها واقعاً داخل پروژه موجودند (<code dir="ltr" className="bg-secondary px-1 rounded">scripts/setup-local.sh</code> و <code dir="ltr" className="bg-secondary px-1 rounded">scripts/setup-local.ps1</code>) — لازم نیست دانلودشان کنید؛ فقط در پوشه پروژه اجرایشان کنید. اسکریپت .env، دیتابیس، داده نمونه، مدیر و هر دو سرویس را خودش بالا می‌آورد.
                </p>
              )}
              {localVariant === "docker" && (
                <p className="text-[12px] text-muted-foreground leading-6">
                  <b className="text-foreground">نکته:</b> <code dir="ltr" className="bg-secondary px-1 rounded">Dockerfile</code> و <code dir="ltr" className="bg-secondary px-1 rounded">docker-compose.yml</code> واقعاً داخل پروژه موجودند — دیتابیس روی volume مانا ذخیره می‌شود و با توقف کانتینرها پاک نمی‌شود.
                </p>
              )}
            </div>
          ) : mode === "shared" ? (
            <div className="flex flex-col gap-3">
              <h3 className="font-extrabold text-sm">
                اسکریپت آماده‌سازی هاست اشتراکی
                <span className="text-muted-foreground font-medium text-[12px] mr-2">
                  (داخل ترمینال «Setup Node.js App» سی‌پنل اجرا کنید)
                </span>
              </h3>
              <TerminalBlock code={sharedScript} title="cpanel-setup.sh" lang="bash" />
              <p className="text-[12px] text-muted-foreground leading-6">
                <b className="text-foreground">مهم:</b> اول دکمه «Run NPM Install» را در سی‌پنل بزنید، بعد این اسکریپت را در ترمینال virtualenv اجرا کنید و در پایان اپ را Restart کنید. راهنمای کامل UI سی‌پنل در مرحله بعدی است.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <h3 className="font-extrabold text-sm">
                اسکریپت نصب آماده شد
                <span className="text-muted-foreground font-medium text-[12px] mr-2">
                  (تنظیمات دامنه {config.domain} و مدیر {config.adminPhone} داخلش جاسازی شده)
                </span>
              </h3>
              <TerminalBlock
                code={mode === "linux" ? linuxScript : windowsScript}
                title={mode === "linux" ? "install.sh" : "install.ps1"}
                lang={mode === "linux" ? "bash" : "ps1"}
              />
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <Button variant="outline" onClick={() => setStep(1)}>
              <ArrowRight className="w-4 h-4" /> قبلی
            </Button>
            <Button size="lg" onClick={() => setStep(3)}>
              راهنمای اجرا <ArrowLeft className="w-4 h-4" />
            </Button>
          </div>
        </section>
      )}

      {/* ===== گام ۳: راهنمای اجرا + عیب‌یابی ===== */}
      {step === 3 && (
        <section className="flex flex-col gap-4" aria-label="راهنمای اجرا">
          {mode === "linux" && <LinuxGuide config={config} />}
          {mode === "windows" && <WindowsGuide config={config} />}
          {mode === "shared" && <SharedHostingGuide script={sharedScript} config={config} />}
          {mode === "local" && <LocalGuide commands={localCommands} variant={localVariant} os={localOs} />}

          <div className="rounded-xl border border-border bg-card p-5">
            <h3 className="font-extrabold flex items-center gap-2 mb-2">
              <Wrench className="w-4.5 h-4.5 text-digi" /> اگر جایی گیر کردید — عیب‌یابی خطاهای رایج
            </h3>
            <Accordion type="single" collapsible className="mt-3">
              <TroubleItem
                q="خطای «Permission denied» هنگام اجرای اسکریپت"
                a="اسکریپت را با sudo اجرا کنید:  sudo bash install.sh — اگر باز هم خطا داد، دسترسی اجرا بدهید:  chmod +x install.sh"
              />
              <TroubleItem
                q="صدور SSL ناموفق بود (certbot خطا داد)"
                a="۹۰٪ مواقع علت این است که رکورد DNS دامنه هنوز به IP سرور نرسیده. با دستور dig DOMAIN +short بررسی کنید که خروجی، IP سرور شما باشد. بعد از فعال شدن DNS فقط کافی است:  certbot --nginx -d DOMAIN -d www.DOMAIN --redirect -m EMAIL --agree-tos"
              />
              <TroubleItem
                q="سایت باز نمی‌شود / خطای 502 Bad Gateway"
                a="یعنی Nginx بالا است ولی CMS نه. وضعیت را ببینید:  pm2 status — اگر stopped/errored بود لاگ بگیرید:  pm2 logs digistore-app --lines 50 — معمولاً نبود فایل .env یا خرابی بیلد علت است. با  pm2 restart all دوباره بالا بیاورید."
              />
              <TroubleItem
                q="بیلد با خطای «JavaScript heap out of memory» متوقف شد"
                a="رم سرور کم است. سرور ۱ گیگابایتی باید Swap داشته باشد — اسکریپت خودکار می‌سازد، ولی اگر باز هم خطا دیدید دستی بسازید:  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile — سپس دوباره بیلد کنید."
              />
              <TroubleItem
                q="پورت ۸۰ یا ۴۴۳ اشغال است (Nginx بالا نمی‌آید)"
                a="احتمالاً Apache یا وب‌سرور دیگری فعال است. با  ss -tlnp | grep -E ':80|:443'  ببینید چه پروسه‌ای روی پورت است و آن را خاموش کنید:  systemctl stop apache2 && systemctl disable apache2"
              />
              <TroubleItem
                q="اعلان‌های زنده / چت کار نمی‌کند (WebSocket وصل نمی‌شود)"
                a="سرویس realtime را چک کنید:  pm2 status — باید digistore-realtime با وضعیت online باشد. اگر نبود:  pm2 restart digistore-realtime — همچنین مطمئن شوید HTTPS فعال است (WebSocket روی http ساده با برخی مرورگرها محدودیت دارد)."
              />
              <TroubleItem
                q="پس از ری‌استارت سرور، سایت خاموش بود"
                a="PM2 باید در استارتاپ ثبت شده باشد. دستور:  pm2 startup systemd -u root --hp /root  را بزنید و دستوری که چاپ می‌کند اجرا کنید، سپس  pm2 save — از این به بعد بعد از ری‌استارت همه‌چیز خودکار بالا می‌آید."
              />
              <TroubleItem
                q="«cannot find module» یا خطای وابستگی‌ها هنگام اجرا"
                a="وابستگی‌ها ناقص‌اند. در مسیر پروژه:  bun install  و اگر خطا داد  rm -rf node_modules && bun install — سپس  pm2 restart all"
              />
              <TroubleItem
                q="روی ویندوز، PowerShell اجرای اسکریپت را مسدود کرد (Execution Policy)"
                a="PowerShell را Run as Administrator باز کنید و اول این را بزنید:  Set-ExecutionPolicy -Scope Process Bypass -Force  و بعد  .\\install.ps1"
              />
              <TroubleItem
                q="روی ویندوز، Caddy یا Memurai نصب نشد"
                a="هر دو اختیاری‌اند و CMS بدون آن‌ها هم بالا می‌آید. اگر HTTPS می‌خواهید، Caddy را دستی از caddyserver.com دانلود و در PATH قرار دهید و Caddyfile تولیدشده را در C:\\caddy بگذارید و  caddy run --config C:\\caddy\\Caddyfile  را اجرا کنید."
              />
              <TroubleItem
                q="هاست اشتراکی: آیکون Setup Node.js App در سی‌پنل نیست"
                a="هاست شما Node.js پشتیبانی نمی‌کند — این CMS بر پایه Next.js است و روی هاست PHP خالص (مثل هاست‌های فقط-وردپرس) اجرا نمی‌شود. دو راه دارید: ۱) از پشتیبانی بخواهید هاست Node دار فعال کنند یا به پلن/هاستی که CloudLinux Node Selector دارد انتقال یابید. ۲) یک VPS ارزان لینوکسی بگیرید (تب VPS همین ویزارد) — با قیمت نزدیک به هاست اشتراکی، همه امکانات از جمله چت زنده فعال می‌شود."
              />
              <TroubleItem
                q="هاست اشتراکی: بیلد روی هاست با خطای کمبود رم/منابع شکست خورد"
                a="محدودیت رایج هاست‌های اشتراکی است. راه‌حل: روی سیستم خودتان در پوشه پروژه  bun run build  را اجرا کنید، سپس فقط محتوای  .next/standalone  را آپلود کنید و در سی‌پنل همان را اجرا کنید. یا اسکریپت cpanel-setup.sh را دوباره اجرا کنید — بخش بیلدش خطا را نادیده می‌گیرد تا بقیه مراحل کامل شوند."
              />
              <TroubleItem
                q="Docker: کلید JWT_SECRET لازم است / خطای required"
                a={`قبل از  docker compose up  حتماً فایل .env کنار docker-compose.yml بسازید — سه خط زیر را اجرا کنید:
  printf 'JWT_SECRET=%s\nWS_INTERNAL_SECRET=%s\n' "..." "..." > .env
(به‌جای "..." خروجی openssl rand -hex 32 و openssl rand -hex 24 را بگذارید) — compose این مقادیر را به کانتینرها تزریق می‌کند.`}
              />
              <TroubleItem
                q="Docker: تغییرات کد اعمال نمی‌شود"
                a="ایمیج باید دوباره ساخته شود:  docker compose up -d --build --force-recreate  — دقت کنید داده‌های دیتابیس روی volume جدا است و با بازسازی ایمیج پاک نمی‌شود."
              />
              <TroubleItem
                q="لوکال: سرور بالا می‌آید ولی 502/خطای محیط می‌دهد (JWT_SECRET is required)"
                a="فایل .env ناقص است. در پوشه پروژه:  bun run setup:env  اجرا کنید تا کلیدهای امنیتی ساخته شوند، بعد دوباره  bun run dev  بزنید. (اسکریپت یک‌کلیکی این کار را خودش انجام می‌دهد.)"
              />
              <TroubleItem
                q="لوکال (ویندوز): PowerShell اجرای اسکریپت را مسدود کرد (Execution Policy)"
                a="PowerShell را معمولی باز کنید (نیازی به Administrator نیست) و:  powershell -ExecutionPolicy Bypass -File scripts\setup-local.ps1  — یا مسیر سریع‌تر: در همان پنجره  Set-ExecutionPolicy -Scope Process Bypass -Force  بزنید و بعد اسکریپت را اجرا کنید."
              />
              <TroubleItem
                q="DNS دامنه را چطور تنظیم کنم؟"
                a="در پنل شرکت دامنه شما (ایرنیک، رزیدنت وب و…) بخش DNS Management: یک رکورد از نوع A با نام @ (و یک رکورد با نام www و در صورت تمایل api و ws) با مقدار IP سرور بسازید. تغییرات معمولاً تا چند دقیقه (گاهی تا ۲۴ ساعت) طول می‌کشد. تست:  ping DOMAIN"
              />
              <TroubleItem
                q="می‌خواهم سایت را برای تست فقط با IP بالا بیاورم (بدون دامنه)"
                a="می‌توانید! Nginx با هر host روی پورت ۸۰ جواب می‌دهد. فقط SSL بدون دامنه صادر نمی‌شود؛ برای تست کافی است:  http://IP-سرور — برای SSL رایگان دامنه (حتی رایگان از Freenom یا دامنه .ir) لازم است."
              />
            </Accordion>
          </div>

          {/* چک‌لیست نهایی */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-5">
            <h3 className="font-extrabold flex items-center gap-2 mb-3">
              <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" /> چک‌لیست تست نهایی — بعد از نصب این‌ها را امتحان کنید
            </h3>
            <ul className="flex flex-col gap-2 text-[13px] leading-7">
              {mode === "local" ? (
                <>
                  <li>✔ باز کردن <code dir="ltr" className="bg-secondary px-1.5 rounded">http://localhost:3000</code> و دیدن صفحه فروشگاه</li>
                  <li>✔ ورود مدیر توسعه با شماره <code dir="ltr">09129999999</code> و رمز <code dir="ltr">admin1234</code> (حساب دمو seed) و باز کردن پنل مدیریت</li>
                  <li>✔ افزودن محصول به سبد و ثبت سفارش آزمایشی</li>
                  <li>✔ ارسال پیام در چت فروشنده و دریافت اعلان زنده (به‌شرط اجرای سرویس realtime)</li>
                  <li>✔ تست صفحه‌ساز: پنل ادمین ← صفحه‌ساز ← تغییر چیدمان خانه ← دکمه «انتشار»</li>
                  {localVariant === "docker" && (
                    <li>✔ <Container className="w-3.5 h-3.5 inline text-digi" /> سلامت کانتینرها: <code dir="ltr" className="bg-secondary px-1 rounded">docker compose ps</code> هر دو سرویس باید healthy/running باشند</li>
                  )}
                </>
              ) : mode === "shared" ? (
                <>
                  <li>✔ باز کردن <code dir="ltr" className="bg-secondary px-1.5 rounded">https://{config.domain}</code> و دیدن صفحه فروشگاه</li>
                  <li>✔ ورود مدیر با شماره {config.adminPhone} و باز کردن <code dir="ltr" className="bg-secondary px-1.5 rounded">/admin</code></li>
                  <li>✔ تست API: باز کردن <code dir="ltr" className="bg-secondary px-1.5 rounded">https://{config.domain}/api/products?perPage=1</code></li>
                  <li>✔ ثبت سفارش آزمایشی از موبایل خودتان (سایت باید روی موبایل هم درست دیده شود)</li>
                  <li>✔ دانلود بکاپ اولیه <code dir="ltr">db/custom.db</code> از File Manager (عادت خوب از روز اول!)</li>
                </>
              ) : (
                <>
                  <li>✔ باز کردن <code dir="ltr" className="bg-secondary px-1.5 rounded">https://{config.domain}</code> و دیدن صفحه فروشگاه</li>
                  <li>✔ ورود مدیر با شماره {config.adminPhone} و باز کردن پنل مدیریت</li>
                  <li>✔ تست API: باز کردن <code dir="ltr" className="bg-secondary px-1.5 rounded">https://{config.domain}/api/products?perPage=1</code></li>
                  <li>✔ زنده بودن اعلان‌ها: در پنل ادمین یک سفارش نمونه ببینید — بدون رفرش صفحه باید به‌روز شود</li>
                  <li>✔ ثبت سفارش آزمایشی از موبایل خودتان (سایت باید روی موبایل هم درست دیده شود)</li>
                </>
              )}
            </ul>
          </div>

          <div className="flex items-center justify-between gap-3">
            <Button variant="outline" onClick={() => setStep(2)}>
              <ArrowRight className="w-4 h-4" /> قبلی
            </Button>
            <Button size="lg" variant="outline" onClick={() => setStep(0)}>
              <Clipboard className="w-4 h-4" /> شروع دوباره ویزارد
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}

/* ================================================================
   راهنمای لینوکس — گام‌به‌گام
   ================================================================ */
function LinuxGuide({ config }: { config: InstallConfig }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-5">
      <h3 className="font-extrabold flex items-center gap-2">
        <HardDrive className="w-4.5 h-4.5 text-digi" /> اجرای نصب روی سرور لینوکسی — گام‌به‌گام
      </h3>

      {[
        {
          t: "۱) خرید و ورود به سرور",
          c: `ssh root@SERVER_IP`,
          d: "پس از خرید VPS (Ubuntu 22.04 یا 24.04 پیشنهاد می‌شود)، با این دستور از سیستم خودتان به سرور وصل شوید. رمز را همان‌جا وارد کنید.",
        },
        {
          t: "۲) آپلود فایل‌های CMS روی سرور",
          c: `# از سیستم خودتان (مسیر فایل ZIP پروژه):\nscp digistore-cms.zip root@SERVER_IP:/tmp/\n\n# روی سرور:\napt install -y unzip\nmkdir -p ${config.appDir}\nunzip /tmp/digistore-cms.zip -d ${config.appDir}\ncd ${config.appDir}`,
          d: "بسته ZIP کامل پروژه CMS را از سیستم خودتان روی سرور کپی و در مسیر «مسیر پروژه» که در ویزارد وارد کردید باز کنید.",
        },
        {
          t: "۳) تنظیم DNS دامنه",
          c: `# در پنل دامنه شما — رکورد A بسازید:\n#   @    →  IP سرور\n#   www  →  IP سرور${config.apiSub ? `\n#   ${config.apiSub}  →  IP سرور` : ""}${config.wsSub ? `\n#   ${config.wsSub}   →  IP سرور` : ""}\n\n# تست (از سیستم خودتان):\ndig +short ${config.domain}`,
          d: "تا زمانی که خروجی دستور dig، IP سرور شما را نشان ندهد، بخش SSL اسکریپت موفق نمی‌شود. صبر کنید DNS پخش شود.",
        },
        {
          t: "۴) اجرای ویزارد نصب (اسکریپت مرحله قبل)",
          c: `cd ${config.appDir}\nsudo bash install.sh`,
          d: "همین! اسکریپت تمام ۹ گام — نصب Node و Bun و PM2 و Redis و Nginx و SSL و فایروال، ساخت دیتابیس و مدیر فروشگاه و اجرای CMS — را خودکار انجام می‌دهد. حدوداً ۵ تا ۱۰ دقیقه.",
        },
        {
          t: "۵) لذت ببرید 🎉",
          c: `# سایت شما:\n#   https://${config.domain}\n\n# مدیریت پروسه‌ها:\npm2 status\npm2 logs digistore-app --lines 30\n\n# تمدید SSL خودکار است؛ تست دستی:\ncertbot renew --dry-run`,
          d: "اگر همه مراحل سبز بود، فروشگاه شما روی اینترنت در دسترس است. پنل مدیریت با شماره و رمزی که در ویزارد وارد کردید.",
        },
      ].map((s, i) => (
        <div key={i} className="flex flex-col gap-2">
          <h4 className="font-bold text-[14px]">{s.t}</h4>
          <TerminalBlock code={s.c} title={`terminal — گام ${fa(i + 1)}`} maxH="max-h-[260px]" />
          <p className="text-[12.5px] text-muted-foreground leading-6">{s.d}</p>
        </div>
      ))}
    </div>
  );
}

/* ================================================================
   راهنمای ویندوز — گام‌به‌گام
   ================================================================ */
function WindowsGuide({ config }: { config: InstallConfig }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-5">
      <h3 className="font-extrabold flex items-center gap-2">
        <Server className="w-4.5 h-4.5 text-digi" /> اجرای نصب روی سرور ویندوزی — گام‌به‌گام
      </h3>

      {[
        {
          t: "۱) اتصال به سرور (Remote Desktop)",
          c: `# از ویندوز خودتان: برنامه «Remote Desktop Connection» را باز کنید\n#   Computer:  SERVER_IP\n#   User:      Administrator`,
          d: "با RDP به سرور وصل شوید. PowerShell را «Run as Administrator» باز کنید.",
        },
        {
          t: "۲) کپی فایل‌های CMS",
          c: `# فایل ZIP پروژه را با RDP (Copy/Paste) روی سرور بگذارید و در مسیر زیر باز کنید:\n#   ${config.appDir}\n\nExpand-Archive C:\\Users\\Administrator\\Downloads\\digistore-cms.zip -DestinationPath ${config.appDir}`,
          d: "مسیر باید همان «مسیر پروژه»ای باشد که در ویزارد وارد کردید.",
        },
        {
          t: "۳) تنظیم DNS دامنه",
          c: `# در پنل دامنه، رکورد A بسازید:\n#   @    →  IP سرور\n#   www  →  IP سرور${config.apiSub ? `\n#   ${config.apiSub}  →  IP سرور` : ""}${config.wsSub ? `\n#   ${config.wsSub}   →  IP سرور` : ""}\n\n# تست:\nnslookup ${config.domain}`,
          d: "Caddy برای صدور خودکار HTTPS باید دامنه به IP سرور اشاره کند.",
        },
        {
          t: "۴) اجرای اسکریپت نصب",
          c: `Set-ExecutionPolicy -Scope Process Bypass -Force\ncd ${config.appDir}\n.\\install.ps1`,
          d: "اسکریپت همه‌چیز — Node، Bun، PM2، Memurai، Caddy، فایروال، دیتابیس، مدیر و اجرای CMS — را خودکار انجام می‌دهد.",
        },
        {
          t: "۵) تمام شد 🎉",
          c: `# سایت:  https://${config.domain}\n\n# مدیریت:\npm2 status\npm2 logs digistore-app --lines 30\n\n# Caddy (HTTPS):\nschtasks /run /tn "DigistoreCaddy"`,
          d: "پنل مدیریت با شماره و رمزی که در ویزارد وارد کردید در دسترس است.",
        },
      ].map((s, i) => (
        <div key={i} className="flex flex-col gap-2">
          <h4 className="font-bold text-[14px]">{s.t}</h4>
          <TerminalBlock code={s.c} title={`powershell — گام ${fa(i + 1)}`} maxH="max-h-[260px]" />
          <p className="text-[12.5px] text-muted-foreground leading-6">{s.d}</p>
        </div>
      ))}
    </div>
  );
}

/* ================================================================
   راهنمای لوکال — نسخه‌بندی‌شده (یک‌کلیکی / دستی / Docker)
   ================================================================ */
function LocalGuide({ commands, variant, os }: { commands: string; variant: LocalVariant; os: "linux" | "windows" }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-4">
      <h3 className="font-extrabold flex items-center gap-2">
        <Smartphone className="w-4.5 h-4.5 text-digi" /> راه‌اندازی لوکال — توسعه و تست
      </h3>

      {variant === "quick" ? (
        <>
          <p className="text-[13px] text-muted-foreground leading-7">
            ساده‌ترین راه: اسکریپت یک‌کلیکی خود پروژه. وابستگی‌ها، کلیدهای امنیتی (.env)، دیتابیس SQLite،
            داده نمونه، حساب مدیر و هر دو سرویس (فروشگاه + چت زنده) را یکجا بالا می‌آورد — idempotent است و اجرای مجددش بی‌خطر.
          </p>
          <TerminalBlock
            code={os === "windows" ? `cd C:\\path\\to\\digistore\npowershell -ExecutionPolicy Bypass -File scripts\\setup-local.ps1` : `cd /path/to/digistore\nbash scripts/setup-local.sh`}
            title={os === "windows" ? "PowerShell" : "terminal"}
            lang={os === "windows" ? "ps1" : "bash"}
            maxH="max-h-[160px]"
          />
          <ul className="text-[12px] text-muted-foreground leading-7 flex flex-col">
            <li>• فلگ <code dir="ltr" className="bg-secondary px-1 rounded">--prod</code> / <code dir="ltr" className="bg-secondary px-1 rounded">-Prod</code>: بعد از آماده‌سازی، بیلد پروداکشن واقعی + اجرای start — بهترین شبیه‌سازی دیپلوی</li>
            <li>• فلگ <code dir="ltr" className="bg-secondary px-1 rounded">--no-realtime</code>: بدون سرویس چت/اعلان زنده (سبک‌تر)</li>
            <li>• فلگ <code dir="ltr" className="bg-secondary px-1 rounded">--reset-db</code> / <code dir="ltr" className="bg-secondary px-1 rounded">-ResetDb</code>: ⚠ دیتابیس را از نو می‌سازد</li>
          </ul>
        </>
      ) : variant === "docker" ? (
        <>
          <p className="text-[13px] text-muted-foreground leading-7">
            با Docker کل استک (فروشگاه + سرویس Realtime + دیتابیس مانا) با یک دستور بالا می‌آید — بدون نصب Bun یا Node روی سیستم.
            فایل‌های <code dir="ltr" className="bg-secondary px-1 rounded">Dockerfile</code> و <code dir="ltr" className="bg-secondary px-1 rounded">docker-compose.yml</code> داخل پروژه موجودند.
          </p>
          <TerminalBlock
            code={`printf 'JWT_SECRET=%s\\nWS_INTERNAL_SECRET=%s\\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 24)" > .env\ndocker compose up -d --build\ndocker compose ps`}
            title="terminal"
            maxH="max-h-[200px]"
          />
          <p className="text-[12px] text-muted-foreground leading-6">
            <b className="text-foreground">نکته:</b> دیتابیس روی volume مانای <code dir="ltr" className="bg-secondary px-1 rounded">digistore-data</code> ذخیره می‌شود — با  docker compose down  پاک نمی‌شود، فقط با  docker compose down -v  (⚠ ریست کامل).
          </p>
        </>
      ) : (
        <>
          <p className="text-[13px] text-muted-foreground leading-7">
            {variant === "bun"
              ? "دستورات گام‌به‌گام با Bun — کنترل کامل روی هر مرحله. سرویس Realtime را در ترمینال جدا اجرا کنید تا چت و اعلان زنده فعال باشد."
              : "اگر نمی‌خواهید Bun نصب کنید، همین مسیر با Node.js 20+ و npm هم قابل انجام است."}
          </p>
          <TerminalBlock code={commands} title={`local setup — ${variant}`} lang="local" />
          <p className="text-[12px] text-muted-foreground leading-6">
            <b className="text-foreground">نکته:</b> دیتابیس SQLite فایلی است و در مسیر <code dir="ltr" className="bg-secondary px-1 rounded">db/custom.db</code> ساخته می‌شود. اگر سرور با خطای کلید امنیتی بالا نیامد: <code dir="ltr" className="bg-secondary px-1 rounded">bun run setup:env</code>
          </p>
        </>
      )}
    </div>
  );
}

/* ================================================================
   راهنمای هاست اشتراکی (cPanel) — گام‌به‌گام
   ================================================================ */
function SharedHostingGuide({ script, config }: { script: string; config: InstallConfig }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-5">
      <h3 className="font-extrabold flex items-center gap-2">
        <Globe className="w-4.5 h-4.5 text-digi" /> نصب روی هاست اشتراکی cPanel — گام‌به‌گام
      </h3>

      <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3.5 text-[12px] leading-6">
        <b className="text-foreground">⚠ قبل از هر کاری بررسی کنید:</b>
        <p className="text-muted-foreground mt-1">
          در cPanel هاستتان آیکون <b className="text-foreground">Setup Node.js App</b> (یا Node.js Selector) وجود داشته باشد.
          این CMS Next.js است — روی هاست PHP خالص اجرا نمی‌شود. اگر هاستتان Node ندارد،
          یا از پشتیبانی فعال‌سازی آن را بخواهید یا تب VPS لینوکسی همین ویزارد را انتخاب کنید.
        </p>
      </div>

      {[
        {
          t: "۱) آپلود فایل‌های CMS",
          c: `# در cPanel → File Manager:
#   ۱. پوشه digistore بسازید (داخل home، نه public_html)
#   ۲. فایل ZIP کامل پروژه را آپلود کنید
#   ۳. روی ZIP راست‌کلیک → Extract
#   نتیجه: ~/digistore شامل package.json و src و ...`,
          d: "پوشه پروژه باید شامل package.json باشد. اگر ZIP ندارید، از سیستم خودتان کل پوشه پروژه (بدون node_modules و .next) زیپ کنید.",
        },
        {
          t: "۲) ساخت اپلیکیشن Node.js در سی‌پنل",
          c: `# cPanel → Setup Node.js App → Create Application:
#   Node.js version:  20.x یا 22.x (هرچه بالاتر)
#   Application mode: Production
#   Application root: digistore
#   Application URL:  ${config.domain}   (یا زیردامنه دلخواه)
#   Application startup file: server.js
#
# بعد از ذخیره، دکمه «Run NPM Install» را بزنید.`,
          d: "سی‌پنل یک virtualenv مخصوص Node می‌سازد و وابستگی‌ها را نصب می‌کند. این مرحله ممکن است چند دقیقه طول بکشد.",
        },
        {
          t: "۳) اجرای اسکریپت آماده‌سازی (مهم‌ترین مرحله)",
          c: `# در صفحه Setup Node.js App روی «Enter to the virtual environment»
# کلیک کنید (یا از SSH):
source /home/USERNAME/nodevenv/digistore/20/bin/activate
cd ~/digistore

# حالا اسکریپت تولیدشده ویزارد را paste و اجرا کنید:`,
          d: "این اسکریپت فایل .env با کلیدهای تصادفی می‌سازد، دیتابیس SQLite را می‌سازد، داده نمونه و حساب مدیر را درج می‌کند و بیلد پروداکشن را انجام می‌دهد.",
          extra: true,
        },
        {
          t: "۴) راه‌اندازی و تست",
          c: `# در cPanel → Setup Node.js App → Restart

# تست از مرورگر:
https://${config.domain}
https://${config.domain}/admin   # ورود: ${config.adminPhone}`,
          d: "اگر صفحه فروشگاه باز شد، نصب موفق بوده. SSL دامنه را خود هاست تأمین می‌کند (AutoSSL سی‌پنل).",
        },
      ].map((s, i) => (
        <div key={i} className="flex flex-col gap-2">
          <h4 className="font-bold text-[14px]">{s.t}</h4>
          <TerminalBlock code={s.c} title={`cPanel — گام ${fa(i + 1)}`} maxH="max-h-[260px]" />
          {(s as any).extra && <TerminalBlock code={script} title="cpanel-setup.sh" lang="bash" maxH="max-h-[300px]" />}
          <p className="text-[12.5px] text-muted-foreground leading-6">{s.d}</p>
        </div>
      ))}

      <div className="rounded-lg bg-secondary p-3.5 text-[12px] leading-7 text-muted-foreground">
        <b className="text-foreground">محدودیت‌های این حالت که خوب است بدانید:</b>
        <div>• دیتابیس فقط SQLite است (فایلی — برای فروشگاه‌های کوچک و متوسط کاملاً کافی است).</div>
        <div>• سرویس چت/اعلان زنده (Realtime) پروسه جدا است و روی هاست اشتراکی اجرا نمی‌شود → اعلان‌ها با رفرش صفحه می‌رسند. اگر چت زنده حیاتی است → VPS.</div>
        <div>• هر بار تغییر کد دادید: در سی‌پنل دوباره «Run NPM Install» و سپس Restart کنید.</div>
        <div>• بکاپ دوره‌ای فایل db/custom.db را از File Manager دانلود کنید.</div>
      </div>
    </div>
  );
}
