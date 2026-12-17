"use client";

import { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, Search, Sparkles, XCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { fa } from "@/lib/persian";
import {
  analyzeContent, extractContentStats, measurePx, SERP_LIMITS,
  type CheckStatus, type SeoCheck,
} from "@/lib/seo-analyzer";

/* ================================================================
   پنل سئو و خوانایی — کامپوننت مشترک سبک Yoast SEO
   در ویرایشگر بلاگ، تب سئوی محصول و ماژول سئو استفاده می‌شود.

   SeoPanelProps:
   • title/description/slug/content — حالت‌های زنده فرم (ادیتور)
   • focusKeyword + onKeywordChange — کلیدواژه کانونی
   • kind — آستانه‌های متفاوت محصول/مقاله/صفحه
   • readOnly — فقط تحلیل (ماژول سئو، بدون ادیت متا)
   ================================================================ */

const STATUS_COLOR: Record<CheckStatus, string> = {
  good: "bg-emerald-500",
  ok: "bg-amber-500",
  bad: "bg-rose-500",
};
const STATUS_TEXT: Record<CheckStatus, string> = {
  good: "text-emerald-600 dark:text-emerald-400",
  ok: "text-amber-600 dark:text-amber-400",
  bad: "text-rose-600 dark:text-rose-400",
};
const STATUS_ICON: Record<CheckStatus, typeof CheckCircle2> = {
  good: CheckCircle2,
  ok: AlertCircle,
  bad: XCircle,
};

/** دایره امتیاز Yoast-گونه — SVG دورانی با رنگ وضعیت */
function ScoreCircle({ score, label, color }: { score: number; label: string; color: CheckStatus }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const filled = (score / 100) * c;
  const stroke = color === "good" ? "#10b981" : color === "ok" ? "#f59e0b" : "#f43f5e";
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative w-16 h-16">
        <svg viewBox="0 0 64 64" className="w-16 h-16 -rotate-90">
          <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeWidth="6" className="text-secondary" />
          <circle
            cx="32" cy="32" r={r} fill="none" stroke={stroke} strokeWidth="6"
            strokeLinecap="round" strokeDasharray={`${filled} ${c - filled}`}
          />
        </svg>
        <span className="absolute inset-0 grid place-items-center text-sm font-extrabold">
          {fa(score)}
        </span>
      </div>
      <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
    </div>
  );
}

/** یک چک با آیکون وضعیت */
function CheckRow({ check }: { check: SeoCheck }) {
  const Icon = STATUS_ICON[check.status];
  return (
    <div className="flex gap-2.5 py-2">
      <Icon className={cn("w-4 h-4 shrink-0 mt-0.5", STATUS_TEXT[check.status])} />
      <div className="min-w-0">
        <p className={cn("text-xs font-bold", STATUS_TEXT[check.status])}>{check.title}</p>
        <p className="text-[11px] text-muted-foreground leading-5 mt-0.5">{check.text}</p>
      </div>
    </div>
  );
}

export interface SeoPanelProps {
  title: string;
  description: string;
  slug?: string;
  content: string;
  focusKeyword: string;
  onKeywordChange?: (kw: string) => void;
  onTitleChange?: (t: string) => void;
  onDescriptionChange?: (d: string) => void;
  kind?: "post" | "product" | "page";
  /** آدرس نمایشی در پیش‌نمایش گوگل */
  siteUrl?: string;
  /** فشرده — برای داخل دیالوگ ویرایشگر */
  compact?: boolean;
  readOnly?: boolean;
}

export function SeoPanel({
  title, description, slug, content, focusKeyword,
  onKeywordChange, onTitleChange, onDescriptionChange,
  kind = "post", siteUrl = "digistore.ir", compact = false, readOnly = false,
}: SeoPanelProps) {
  const [openSection, setOpenSection] = useState<"seo" | "readability">("seo");
  const [desktop, setDesktop] = useState(true);

  const analysis = useMemo(() => {
    const stats = extractContentStats(content);
    return analyzeContent({
      title, description, slug, content, focusKeyword, kind,
      imageAlts: stats.imageAlts,
      internalLinks: stats.internalLinks,
      externalLinks: stats.externalLinks,
    });
  }, [title, description, slug, content, focusKeyword, kind]);

  /* عرض پیکسلی SERP — قلم واقعی گوگل */
  const titlePx = useMemo(
    () => measurePx(title || "عنوان", desktop ? "400 20px Arial, Vazirmatn, sans-serif" : "400 18px Arial, Vazirmatn, sans-serif"),
    [title, desktop]
  );
  const descPx = useMemo(
    () => measurePx(description || "توضیحات متا", "400 14px Arial, Vazirmatn, sans-serif"),
    [description]
  );

  /* برجسته‌سازی کلیدواژه در پیش‌نمایش */
  const highlight = (text: string) => {
    if (!focusKeyword.trim() || !text) return text;
    const idx = text.toLowerCase().indexOf(focusKeyword.trim().toLowerCase());
    if (idx === -1) return text;
    return (
      <>
        {text.slice(0, idx)}
        <b>{text.slice(idx, idx + focusKeyword.trim().length)}</b>
        {text.slice(idx + focusKeyword.trim().length)}
      </>
    );
  };

  const kwEmpty = !focusKeyword.trim();

  return (
    <div className={cn("rounded-xl border border-border bg-card", compact ? "p-3.5" : "p-5", "space-y-4")}>
      {/* ===== هدر: کلیدواژه + دایره‌ها ===== */}
      <div className="flex flex-col sm:flex-row-reverse items-start sm:items-center gap-4 justify-between">
        <div className="flex items-center gap-5">
          <ScoreCircle score={analysis.seo.score} label="سئو" color={analysis.seo.color} />
          <ScoreCircle score={analysis.readability.score} label="خوانایی" color={analysis.readability.color} />
        </div>
        <div className="flex-1 w-full space-y-1.5">
          <Label className="text-xs flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-digi" />
            کلیدواژه کانونی (فوکوس کیورد)
          </Label>
          <div className="flex gap-2">
            <Input
              value={focusKeyword}
              onChange={(e) => onKeywordChange?.(e.target.value)}
              placeholder="مثلاً: خرید گوشی سامسونگ"
              className="h-9 text-sm"
              readOnly={readOnly}
            />
            {focusKeyword && !readOnly && (
              <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" onClick={() => onKeywordChange?.("")} aria-label="پاک کردن">
                <span className="text-xs">×</span>
              </Button>
            )}
          </div>
          {kwEmpty && (
            <p className="text-[11px] text-muted-foreground">
              کلیدواژه‌ای که می‌خواهید در گوگل با آن دیده شوید را وارد کنید — تحلیل زنده آغاز می‌شود.
            </p>
          )}
        </div>
      </div>

      {/* ===== پیش‌نمایش گوگل با نوار پیکسلی ===== */}
      <div className="rounded-xl border border-border bg-white p-4 shadow-sm space-y-2.5" dir="rtl">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold text-muted-foreground">پیش‌نمایش در نتایج گوگل</span>
          <div className="flex rounded-lg border border-border overflow-hidden text-[10px]">
            <button
              onClick={() => setDesktop(true)}
              className={cn("px-2.5 py-1 transition-colors", desktop ? "bg-secondary font-bold" : "text-muted-foreground")}
            >
              دسکتاپ
            </button>
            <button
              onClick={() => setDesktop(false)}
              className={cn("px-2.5 py-1 transition-colors", !desktop ? "bg-secondary font-bold" : "text-muted-foreground")}
            >
              موبایل
            </button>
          </div>
        </div>
        <div className="text-[13px] text-[#1a0dab] font-medium leading-5 line-clamp-1">
          {highlight(title || "عنوان محتوا — هنوز نوشته نشده")}
        </div>
        <div className="text-[12px] text-[#4d5156] flex items-center gap-1.5" dir="ltr">
          <span className="inline-block w-5 h-5 rounded-full bg-[#4d5156] text-white text-[9px] grid place-items-center font-bold">D</span>
          {siteUrl} <span className="text-[#202124]">{slug ? `› ${slug}` : ""}</span>
        </div>
        <div className="text-[12px] text-[#4d5156] leading-5 line-clamp-2">
          {highlight(description || "توضیحات متا — متن فروش شما در نتایج جستجو…")}
        </div>
        {/* نوارهای پیکسلی */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden">
              <div
                className={cn("h-full rounded-full transition-all", titlePx > SERP_LIMITS.titlePx ? "bg-rose-500" : titlePx > SERP_LIMITS.titlePx * 0.9 ? "bg-amber-500" : "bg-emerald-500")}
                style={{ width: `${Math.min(100, (titlePx / SERP_LIMITS.titlePx) * 100)}%` }}
              />
            </div>
            <span className="text-[10px] text-muted-foreground font-mono shrink-0" dir="ltr">
              {titlePx}/{SERP_LIMITS.titlePx}px
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex-1 h-1.5 rounded-full bg-secondary overflow-hidden">
              <div
                className={cn("h-full rounded-full transition-all", descPx > SERP_LIMITS.descPx ? "bg-rose-500" : descPx > SERP_LIMITS.descPx * 0.9 ? "bg-amber-500" : "bg-emerald-500")}
                style={{ width: `${Math.min(100, (descPx / SERP_LIMITS.descPx) * 100)}%` }}
              />
            </div>
            <span className="text-[10px] text-muted-foreground font-mono shrink-0" dir="ltr">
              {descPx}/{SERP_LIMITS.descPx}px
            </span>
          </div>
        </div>
      </div>

      {/* ===== فیلدهای متا (وقتی ادیتور است) ===== */}
      {onTitleChange && (
        <div className="grid grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs">عنوان سئو (Meta Title)</Label>
            <Input value={title} onChange={(e) => onTitleChange(e.target.value)} className="h-9 text-sm" placeholder="عنوان در نتایج گوگل" />
            <p className="text-[10px] text-muted-foreground">{fa(title.length)} کاراکتر — پیشنهاد: ۲۵ تا ۶۰</p>
          </div>
          {onDescriptionChange && (
            <div className="space-y-1.5">
              <Label className="text-xs">توضیح سئو (Meta Description)</Label>
              <Textarea rows={2} value={description} onChange={(e) => onDescriptionChange(e.target.value)} className="text-[13px]" placeholder="توضیحات متا در نتایج جستجو" />
              <p className="text-[10px] text-muted-foreground">{fa(description.length)} کاراکتر — پیشنهاد: ۷۰ تا ۱۶۰</p>
            </div>
          )}
        </div>
      )}

      {/* ===== چک‌لیست‌ها ===== */}
      <div className="space-y-2">
        <button
          onClick={() => setOpenSection(openSection === "seo" ? "readability" : "seo")}
          className="w-full flex items-center justify-between rounded-lg bg-secondary/60 px-3.5 py-2.5 hover:bg-secondary transition-colors"
        >
          <span className="text-xs font-bold flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-digi" />
            چک‌لیست سئو
            <span className={cn("text-[10px] rounded-full px-2 py-0.5 text-white", STATUS_COLOR[analysis.seo.color])}>
              {fa(analysis.seo.checks.filter((c) => c.status === "good").length)}/{fa(analysis.seo.checks.length)} ✓
            </span>
          </span>
          <ChevronDown className={cn("w-4 h-4 transition-transform", openSection === "seo" && "rotate-180")} />
        </button>
        {openSection === "seo" && (
          <div className="divide-y divide-border/50 px-1">
            {analysis.seo.checks.map((c) => <CheckRow key={c.id} check={c} />)}
          </div>
        )}

        <button
          onClick={() => setOpenSection(openSection === "readability" ? "seo" : "readability")}
          className="w-full flex items-center justify-between rounded-lg bg-secondary/60 px-3.5 py-2.5 hover:bg-secondary transition-colors"
        >
          <span className="text-xs font-bold flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-digi" />
            چک‌لیست خوانایی
            <span className={cn("text-[10px] rounded-full px-2 py-0.5 text-white", STATUS_COLOR[analysis.readability.color])}>
              {fa(analysis.readability.checks.filter((c) => c.status === "good").length)}/{fa(analysis.readability.checks.length)} ✓
            </span>
          </span>
          <ChevronDown className={cn("w-4 h-4 transition-transform", openSection === "readability" && "rotate-180")} />
        </button>
        {openSection === "readability" && (
          <div className="divide-y divide-border/50 px-1">
            {analysis.readability.checks.map((c) => <CheckRow key={c.id} check={c} />)}
          </div>
        )}
      </div>
    </div>
  );
}
