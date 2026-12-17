"use client";

/* ================================================================
   صفحه‌ساز v2 — مدیریت صفحات
   فهرست/ساخت/تکثیر/حذف + وضعیت انتشار + سئو (پنل Yoast-گونه) + برون‌ریزی/درون‌ریزی JSON
   ================================================================ */
import { useState } from "react";
import {
  Copy, Download, Eye, FileText, Globe, Home, LayoutTemplate, Plus, Rocket, RotateCcw, Search, Trash2, Upload, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { SeoPanel } from "@/components/admin/SeoPanel";

export interface PageRow {
  id: string;
  slug: string;
  title: string;
  active: boolean;
  status: string;
  seoTitle?: string | null;
  seoDescription?: string | null;
  focusKeyword?: string | null;
  updatedAt: string;
  system?: boolean;
  pathHint?: string | null;
  description?: string | null;
  blocks?: unknown;
}

export interface PageManagerProps {
  pages: PageRow[];
  currentSlug: string;
  onSelect: (slug: string) => void;
  onCreate: (title: string, slug: string, copyOf?: string) => Promise<void>;
  onDelete: (slug: string) => Promise<void>;
  onToggle: (slug: string, patch: { active?: boolean; status?: string }) => Promise<void>;
  onSeoSave: (slug: string, seo: { title: string; seoTitle: string; seoDescription: string; focusKeyword?: string }) => Promise<void>;
  onImport: (slug: string, json: unknown) => Promise<void>;
  getExport: (slug: string) => unknown;
  onReset?: (slug: string) => Promise<void>;
}

export function PageManager(p: PageManagerProps) {
  const [q, setQ] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newSlug, setNewSlug] = useState("");
  const [copyOf, setCopyOf] = useState("");
  const [seoFor, setSeoFor] = useState<PageRow | null>(null);
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDesc, setSeoDesc] = useState("");
  const [seoKw, setSeoKw] = useState("");
  const [busy, setBusy] = useState(false);

  const list = p.pages.filter((x) => !q || x.title.includes(q) || x.slug.includes(q.toLowerCase()));

  const openSeo = (row: PageRow) => {
    setSeoFor(row);
    setSeoTitle(row.seoTitle || "");
    setSeoDesc(row.seoDescription || "");
    setSeoKw(row.focusKeyword || "");
  };

  /** متن سند صفحه برای تحلیل — از ویجت‌های بلوک‌ها استخراج می‌شود */
  const docText = (row: PageRow | null): string => {
    if (!row?.blocks) return "";
    const out: string[] = [];
    const walk = (node: any) => {
      if (!node || typeof node !== "object") return;
      if (node.type === "widget" && node.props) {
        const pr = node.props;
        for (const key of ["text", "title", "subtitle", "content", "description", "body"]) {
          if (typeof pr[key] === "string" && pr[key].trim()) out.push(pr[key]);
        }
        if (Array.isArray(pr.items)) {
          for (const it of pr.items) {
            if (it && typeof it === "object") {
              for (const key of ["title", "text", "subtitle", "description"]) {
                if (typeof it[key] === "string" && it[key].trim()) out.push(it[key]);
              }
            }
          }
        }
      }
      if (Array.isArray(node.children)) node.children.forEach(walk);
      if (node.columns) Object.values(node.columns).forEach((col: any) => Array.isArray(col) && col.forEach(walk));
    };
    try {
      const doc = row.blocks as any;
      if (Array.isArray(doc)) doc.forEach(walk);
      else if (doc && Array.isArray(doc.sections)) doc.sections.forEach(walk);
    } catch { /* سند نامعتبر */ }
    return out.join("\n\n");
  };

  const exportJson = (row: PageRow) => {
    const data = p.getExport(row.slug);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `page-${row.slug}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const importJson = (row: PageRow) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/json";
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      try {
        const json = JSON.parse(await f.text());
        await p.onImport(row.slug, json);
      } catch {
        toast({ title: "فایل JSON معتبر نیست", variant: "destructive" });
      }
    };
    input.click();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-44">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی صفحه…" className="pr-9 h-9 text-xs" />
        </div>
        <Button size="sm" className="h-9 gap-1.5 digi-gradient text-white" onClick={() => { setNewTitle(""); setNewSlug(""); setCopyOf(""); setCreateOpen(true); }}>
          <Plus className="w-4 h-4" />صفحه جدید
        </Button>
      </div>

      <div className="grid gap-2">
        {list.map((row) => (
          <div
            key={row.id}
            className={cn(
              "rounded-xl border p-3 flex flex-wrap items-center gap-2 transition-colors cursor-pointer",
              p.currentSlug === row.slug ? "border-digi bg-digi/5" : "border-border/70 bg-card hover:border-digi/40",
            )}
            onClick={() => p.onSelect(row.slug)}
          >
            <span className={cn(
              "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
              row.slug === "home" ? "bg-amber-500/15 text-amber-500"
                : row.system ? "bg-violet-500/15 text-violet-500"
                : "bg-digi/10 text-digi",
            )}>
              {row.slug === "home" ? <Home className="w-4 h-4" /> : row.system ? <LayoutTemplate className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
            </span>
            <div className="flex-1 min-w-36">
              <div className="text-xs font-bold flex items-center gap-1.5 flex-wrap">
                {row.title}
                {row.system && <span className="text-[9px] bg-violet-500/15 text-violet-500 px-1.5 py-0.5 rounded-full font-bold">قالب سیستمی</span>}
                {row.status === "draft" && <span className="text-[9px] bg-amber-500/15 text-amber-600 px-1.5 py-0.5 rounded-full font-bold">پیش‌نویس</span>}
                {row.slug !== "home" && !row.system && !row.active && <span className="text-[9px] bg-zinc-500/15 text-zinc-500 px-1.5 py-0.5 rounded-full font-bold">غیرفعال</span>}
              </div>
              <div className="text-[10px] text-muted-foreground" dir="ltr">
                {row.system ? (row.pathHint || row.slug) : row.slug === "home" ? "/" : `/p/${row.slug}`}
              </div>
            </div>
            <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              {row.slug !== "home" && !row.system && (row.status === "draft" || !row.active) && (
                <button
                  title="انتشار فوری (منتشرشده + فعال)"
                  className="p-1.5 rounded-lg hover:bg-emerald-500/10 text-emerald-500 font-bold"
                  onClick={() => p.onToggle(row.slug, { status: "published", active: true })}
                >
                  <Rocket className="w-3.5 h-3.5" />
                </button>
              )}
              {row.slug !== "home" && !row.system && (
                <Select value={row.status} onValueChange={(v) => p.onToggle(row.slug, { status: v })}>
                  <SelectTrigger className="h-7 w-24 text-[10px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="published"><Globe className="w-3 h-3 ml-1 inline" />منتشرشده</SelectItem>
                    <SelectItem value="draft">پیش‌نویس</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Switch checked={row.active} onCheckedChange={(v) => p.onToggle(row.slug, { active: v })} title={row.system ? "فعال = قالب صفحه‌ساز، غیرفعال = چیدمان پیش‌فرض" : "فعال"} />
              <button title="پیش‌نمایش" className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
                onClick={() => window.open(row.slug === "home" ? "/" : row.system ? (row.pathHint || "/") : `/p/${row.slug}`, "_blank")}>
                <Eye className="w-3.5 h-3.5" />
              </button>
              <button title="سئو" className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground" onClick={() => openSeo(row)}>
                <Search className="w-3.5 h-3.5" />
              </button>
              <button title="برون‌ریزی JSON" className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground" onClick={() => exportJson(row)}>
                <Download className="w-3.5 h-3.5" />
              </button>
              <button title="درون‌ریزی JSON" className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground" onClick={() => importJson(row)}>
                <Upload className="w-3.5 h-3.5" />
              </button>
              {(row.slug === "home" || row.system) && p.onReset ? (
                <button title={row.system ? "بازنشانی قالب به پیش‌فرض" : "بازگشت خانه به پیش‌فرض"} className="p-1.5 rounded-lg hover:bg-amber-500/10 text-amber-500"
                  onClick={() => {
                    if (confirm(row.system ? `قالب «${row.title}» به چیدمان پیش‌فرض بازگردد؟` : "چیدمان خانه به حالت پیش‌فرض بازگردد؟")) p.onReset!(row.slug);
                  }}>
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              ) : (
                <button title="تکثیر" className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground"
                  onClick={() => p.onCreate(`${row.title} (کپی)`, `${row.slug}-copy`, row.slug)}>
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
              {row.slug !== "home" && !row.system && (
                <button title="حذف" className="p-1.5 rounded-lg hover:bg-rose-500/10 text-rose-500"
                  onClick={() => {
                    if (confirm(`صفحه «${row.title}» حذف شود؟`)) p.onDelete(row.slug);
                  }}>
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
        {!list.length && (
          <div className="py-10 text-center text-xs text-muted-foreground">صفحه‌ای پیدا نشد</div>
        )}
      </div>

      {/* دیالوگ ساخت صفحه */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader className="text-right">
            <DialogTitle className="text-sm">ساخت صفحه جدید</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3">
            <label className="text-xs font-bold">عنوان صفحه</label>
            <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="مثلاً: درباره ما" className="h-9 text-xs" />
            <label className="text-xs font-bold">نامک (slug)</label>
            <Input dir="ltr" value={newSlug} onChange={(e) => setNewSlug(e.target.value)} placeholder="about-us" className="h-9 text-xs" />
            <p className="text-[10px] text-muted-foreground">آدرس نهایی: /p/&lt;نامک&gt; — خالی بگذارید تا از عنوان ساخته شود</p>
            <label className="text-xs font-bold">کپی از صفحه (اختیاری)</label>
            <Select value={copyOf} onValueChange={setCopyOf}>
              <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="— بدون کپی —" /></SelectTrigger>
              <SelectContent>
                {p.pages.map((x) => <SelectItem key={x.slug} value={x.slug}>{x.title}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button
              disabled={busy || !newTitle.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  await p.onCreate(newTitle, newSlug, copyOf || undefined);
                  setCreateOpen(false);
                } finally {
                  setBusy(false);
                }
              }}
              className="digi-gradient text-white font-bold"
            >
              ساخت صفحه
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* دیالوگ سئو — پنل Yoast-گونه */}
      <Dialog open={!!seoFor} onOpenChange={(v) => !v && setSeoFor(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto custom-scroll">
          <DialogHeader className="text-right">
            <DialogTitle className="text-sm">سئوی صفحه «{seoFor?.title}»</DialogTitle>
          </DialogHeader>
          {seoFor && (
            <div className="flex flex-col gap-3">
              <SeoPanel
                title={seoTitle || seoFor.title}
                description={seoDesc || `${seoFor.title} — صفحه رسمی فروشگاه اینترنتی دیجی‌استور`}
                slug={seoFor.slug === "home" ? undefined : seoFor.system ? undefined : seoFor.slug}
                content={docText(seoFor)}
                focusKeyword={seoKw}
                onKeywordChange={setSeoKw}
                onTitleChange={setSeoTitle}
                onDescriptionChange={setSeoDesc}
                kind="page"
                siteUrl="digistore.ir"
                compact
              />
              <div className="flex gap-2">
                <Button
                  className="flex-1 digi-gradient text-white font-bold"
                  onClick={async () => {
                    await p.onSeoSave(seoFor.slug, { title: seoFor.title, seoTitle, seoDescription: seoDesc, focusKeyword: seoKw });
                    setSeoFor(null);
                  }}
                >
                  ذخیره سئو
                </Button>
                <Button variant="outline" onClick={() => setSeoFor(null)}><X className="w-4 h-4" /></Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
