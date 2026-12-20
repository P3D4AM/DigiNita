"use client";

/* ================================================================
   ماژول صفحه‌ساز v2 — ارکستراتور
   مدیریت صفحات (CRUD + سئو + Import/Export) + ویرایشگر بصری
   (درخت ساختار + بوم سه‌حالته + بازرس) + Undo/Redo + میانبرها
   ================================================================ */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ExternalLink, FileStack, Loader2, Maximize2, MonitorSmartphone, Rocket, RotateCcw, Save, Sparkles, Minimize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ModuleHeader } from "@/components/admin/shared";
import { adminFetch } from "@/store/useAdmin";
import { useAuth } from "@/store/useApp";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import type { NodeStyle, PageDoc, SectionNode, WidgetNode } from "@/components/digistore/builder/types";
import { makeColumn, makeSection, makeWidget } from "@/components/digistore/builder/types";
import { toV2Doc, migrateV1 } from "@/components/digistore/builder/migrate";
import { DEFAULT_HOME_BLOCKS } from "@/components/digistore/page-blocks";
import { useBuilderData } from "@/components/digistore/builder/data";
import { SECTION_TEMPLATES } from "@/components/digistore/builder/templates";
import { WIDGET_MAP } from "@/components/digistore/builder/library";
import { TreePanel } from "@/components/admin/builder/TreePanel";
import { BuilderCanvas, type Device } from "@/components/admin/builder/Canvas";
import { Inspector, type SelNode } from "@/components/admin/builder/Inspector";
import { PageManager, type PageRow } from "@/components/admin/builder/PageManager";

interface PageFull extends PageRow {
  blocks: unknown;
}

const EMPTY_DOC: PageDoc = { version: 2, sections: [] };

export function PageBuilderModule({
  fullscreen = false, initialSlug,
}: { fullscreen?: boolean; initialSlug?: string } = {}) {
  const router = useRouter();
  const user = useAuth((s) => s.user);
  const api = useCallback((url: string, init?: RequestInit) => adminFetch(user)(url, init), [user?.id]);

  /* ---------- وضعیت ---------- */
  const [pages, setPages] = useState<PageRow[]>([]);
  const [pageMap, setPageMap] = useState<Record<string, PageFull>>({});
  const [slug, setSlug] = useState("home");
  const [doc, setDoc] = useState<PageDoc>(EMPTY_DOC);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [device, setDevice] = useState<Device>("desktop");
  const [view, setView] = useState<"builder" | "pages">("builder");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [dirty, setDirty] = useState(false);

  /* ---------- تاریخچه Undo/Redo ---------- */
  const hist = useRef<{ stack: PageDoc[]; idx: number }>({ stack: [EMPTY_DOC], idx: 0 });
  const setDocCommit = useCallback((next: PageDoc | ((d: PageDoc) => PageDoc)) => {
    setDoc((cur) => {
      const value = typeof next === "function" ? (next as (d: PageDoc) => PageDoc)(cur) : next;
      const h = hist.current;
      const trimmed = h.stack.slice(0, h.idx + 1);
      trimmed.push(value);
      if (trimmed.length > 50) trimmed.shift();
      hist.current = { stack: trimmed, idx: trimmed.length - 1 };
      setDirty(true);
      return value;
    });
  }, []);
  const undo = useCallback(() => {
    const h = hist.current;
    if (h.idx > 0) {
      h.idx -= 1;
      setDoc(h.stack[h.idx]);
      setDirty(true);
    }
  }, []);
  const redo = useCallback(() => {
    const h = hist.current;
    if (h.idx < h.stack.length - 1) {
      h.idx += 1;
      setDoc(h.stack[h.idx]);
      setDirty(true);
    }
  }, []);

  /* ---------- بافت داده بوم ---------- */
  const ctx = useBuilderData(true);

  /* ---------- بارگذاری صفحات ---------- */
  const reloadPages = useCallback(async (selectSlug?: string) => {
    try {
      const d = await api("/api/admin/pages");
      const rows: PageRow[] = d.pages || [];
      setPages(rows);
      const map: Record<string, PageFull> = {};
      for (const r of rows) map[r.slug] = { ...r, blocks: EMPTY_DOC };
      setPageMap(map);
      return rows;
    } catch (e: any) {
      toast({ title: e.message || "خطا در دریافت صفحات", variant: "destructive" });
      return [];
    }
  }, [api]);

  const loadPageDoc = useCallback(async (targetSlug: string) => {
    setLoading(true);
    setSelectedId(null);
    try {
      const d = await api(`/api/admin/pages?slug=${encodeURIComponent(targetSlug)}`);
      const pg = d.page as PageFull | null;
      const parsed = pg ? toV2Doc(pg.blocks) : null;
      const next = parsed ?? (targetSlug === "home" ? toV2DocFromDefault() : EMPTY_DOC);
      hist.current = { stack: [next], idx: 0 };
      setDoc(next);
      setDirty(false);
    } catch {
      setDoc(EMPTY_DOC);
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    if (!user) return;
    reloadPages().then((rows) => {
      const wanted = initialSlug && rows.find((r) => r.slug === initialSlug) ? initialSlug : null;
      const first = rows.find((r) => r.slug === (wanted || "home")) || rows[0];
      if (first) {
        setSlug(first.slug);
        loadPageDoc(first.slug);
      } else setLoading(false);
    });
  }, [user?.id, initialSlug]);

  /* ---------- عملیات ساختاری روی سند ---------- */
  const cloneDoc = () => JSON.parse(JSON.stringify(doc)) as PageDoc;

  const addSection = (spans: number[]) => {
    setDocCommit((d) => ({
      ...d,
      sections: [...d.sections, makeSection(spans.map((sp) => makeColumn(sp)))],
    }));
  };

  const addTemplate = (templateId: string) => {
    const t = SECTION_TEMPLATES.find((x) => x.id === templateId);
    if (!t) return;
    setDocCommit((d) => ({ ...d, sections: [...d.sections, t.build()] }));
    toast({ title: `قالب «${t.title}» اضافه شد` });
  };

  /** المان جدید: به ستون انتخاب‌شده (اگر ستون است) وگرنه آخرین ستونِ سکشن انتخاب‌شده/آخرین */
  const addWidget = (type: string) => {
    const meta = WIDGET_MAP[type];
    if (!meta) return;
    const w = makeWidget(type, JSON.parse(JSON.stringify(meta.defaults.props)), JSON.parse(JSON.stringify(meta.defaults.style)));
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      /* ستون هدف */
      let target: { s: number; c: number } | null = null;
      outer: for (let s = 0; s < next.sections.length; s++) {
        for (let c = 0; c < next.sections[s].columns.length; c++) {
          const col = next.sections[s].columns[c];
          if (col.id === selectedId) {
            target = { s, c };
            break outer;
          }
        }
      }
      if (!target) {
        outer2: for (let s = 0; s < next.sections.length; s++) {
          for (let c = 0; c < next.sections[s].columns.length; c++) {
            const wids = next.sections[s].columns[c].widgets;
            if (wids.some((x) => x.id === selectedId)) {
              target = { s, c };
              break outer2;
            }
          }
        }
      }
      if (!target && next.sections.length) {
        const s = next.sections.length - 1;
        target = { s, c: next.sections[s].columns.length - 1 };
      }
      if (!target) {
        /* هیچ سکشنی نیست — اول یک سکشن بساز */
        next.sections.push(makeSection([makeColumn(12, [w])]));
        return next;
      }
      next.sections[target.s].columns[target.c].widgets.push(w);
      return next;
    });
    setSelectedId(w.id);
  };

  /* ---------- ابزارهای جستجوی نود ---------- */
  const sel: SelNode | null = useMemo(() => {
    for (let s = 0; s < doc.sections.length; s++) {
      const sec = doc.sections[s];
      if (sec.id === selectedId) return { kind: "section", node: sec, path: { s } };
      for (let c = 0; c < sec.columns.length; c++) {
        const col = sec.columns[c];
        if (col.id === selectedId) return { kind: "column", node: col, path: { s, c } };
        for (let w = 0; w < col.widgets.length; w++) {
          if (col.widgets[w].id === selectedId) {
            return { kind: "widget", node: col.widgets[w], path: { s, c, w } };
          }
        }
      }
    }
    return null;
  }, [doc, selectedId]);

  const moveNode = (id: string, dir: 1 | -1) => {
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      for (const sec of next.sections) {
        /* ویجت داخل ستون */
        for (const col of sec.columns) {
          const i = col.widgets.findIndex((w) => w.id === id);
          if (i >= 0) {
            const j = i + dir;
            if (j < 0 || j >= col.widgets.length) return d;
            [col.widgets[i], col.widgets[j]] = [col.widgets[j], col.widgets[i]];
            return next;
          }
        }
        /* ستون داخل سکشن */
        const ci = sec.columns.findIndex((c) => c.id === id);
        if (ci >= 0) {
          const j = ci + dir;
          if (j < 0 || j >= sec.columns.length) return d;
          [sec.columns[ci], sec.columns[j]] = [sec.columns[j], sec.columns[ci]];
          return next;
        }
      }
      const si = next.sections.findIndex((x) => x.id === id);
      if (si >= 0) {
        const j = si + dir;
        if (j < 0 || j >= next.sections.length) return d;
        [next.sections[si], next.sections[j]] = [next.sections[j], next.sections[si]];
        return next;
      }
      return d;
    });
  };

  const duplicateNode = (id: string) => {
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      const reid = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const si = next.sections.findIndex((x) => x.id === id);
      if (si >= 0) {
        const cp = JSON.parse(JSON.stringify(next.sections[si])) as typeof next.sections[number];
        cp.id = reid("s");
        cp.columns = cp.columns.map((c) => ({
          ...c, id: reid("c"), widgets: c.widgets.map((w) => ({ ...w, id: reid("w") })),
        }));
        next.sections.splice(si + 1, 0, cp);
        return next;
      }
      for (const sec of next.sections) {
        for (const col of sec.columns) {
          const wi = col.widgets.findIndex((w) => w.id === id);
          if (wi >= 0) {
            const cp = JSON.parse(JSON.stringify(col.widgets[wi]));
            cp.id = reid("w");
            col.widgets.splice(wi + 1, 0, cp);
            return next;
          }
        }
      }
      return d;
    });
  };

  const deleteNode = (id: string) => {
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      const si = next.sections.findIndex((x) => x.id === id);
      if (si >= 0) {
        next.sections.splice(si, 1);
        return next;
      }
      for (const sec of next.sections) {
        const ci = sec.columns.findIndex((c) => c.id === id);
        if (ci >= 0) {
          /* جلوگیری از سکشن بدون ستون */
          if (sec.columns.length <= 1) return d;
          sec.columns.splice(ci, 1);
          return next;
        }
        for (const col of sec.columns) {
          const wi = col.widgets.findIndex((w) => w.id === id);
          if (wi >= 0) {
            col.widgets.splice(wi, 1);
            return next;
          }
        }
      }
      return d;
    });
    setSelectedId(null);
  };

  const toggleHidden = (id: string) => {
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      for (const sec of next.sections) {
        if (sec.id === id) {
          sec.hidden = !sec.hidden;
          return next;
        }
        for (const col of sec.columns) {
          for (const w of col.widgets) {
            if (w.id === id) {
              w.hidden = !w.hidden;
              return next;
            }
          }
        }
      }
      return d;
    });
  };

  /* ---------- وصله‌های بازرس ---------- */
  const onProps = (patch: Record<string, any>) => {
    if (sel?.kind !== "widget") return;
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      Object.assign(next.sections[sel.path.s].columns[sel.path.c].widgets[sel.path.w].props, patch);
      return next;
    });
  };

  const onStyle = (patch: Partial<NodeStyle>, bp: "base" | "tablet" | "mobile") => {
    if (!sel) return;
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      const sec = next.sections[sel.path.s];
      const node =
        sel.kind === "section"
          ? sec
          : sel.kind === "column"
            ? sec.columns[sel.path.c]
            : sec.columns[sel.path.c].widgets[sel.path.w];
      if (bp === "base") {
        node.style = { ...(node.style || {}), ...patch };
        /* پاک‌سازی فیلدهای خالی */
        for (const k of Object.keys(node.style) as (keyof NodeStyle)[]) {
          if (node.style[k] === "" || node.style[k] === undefined) delete node.style[k];
        }
      } else {
        node.overrides = { ...(node.overrides || {}) };
        node.overrides[bp] = { ...(node.overrides[bp] || {}), ...patch };
        for (const k of Object.keys(node.overrides[bp]) as (keyof NodeStyle)[]) {
          if (node.overrides[bp][k] === "" || node.overrides[bp][k] === undefined) delete node.overrides[bp][k];
        }
        if (!Object.keys(node.overrides[bp]).length) delete node.overrides[bp];
      }
      return next;
    });
  };

  const onMeta = (patch: any) => {
    if (!sel) return;
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      const sec = next.sections[sel.path.s];
      const node =
        sel.kind === "section"
          ? sec
          : sel.kind === "column"
            ? sec.columns[sel.path.c]
            : sec.columns[sel.path.c].widgets[sel.path.w];
      Object.assign(node, patch);
      return next;
    });
  };

  const onColumnSpan = (span: number) => {
    if (sel?.kind !== "column") return;
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      next.sections[sel.path.s].columns[sel.path.c].span = span;
      return next;
    });
  };

  const onSectionWidth = (width: "full" | "boxed", boxedMax: string) => {
    if (sel?.kind !== "section") return;
    setDocCommit((d) => {
      const next = JSON.parse(JSON.stringify(d)) as PageDoc;
      const sec = next.sections[sel.path.s];
      sec.width = width;
      sec.boxedMax = boxedMax;
      return next;
    });
  };

  /* ---------- ذخیره ---------- */
  const save = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      const row = pages.find((x) => x.slug === slug);
      await api("/api/admin/pages", {
        method: "PUT",
        body: JSON.stringify({ slug, title: row?.title, blocks: doc }),
      });
      setDirty(false);
      toast({
        title: "ذخیره شد",
        description: row?.system
          ? `قالب «${row.title}» روی ${row.pathHint || ""} اعمال شد`
          : slug === "home" ? "صفحه خانه به‌روزرسانی شد" : `/p/${slug}`,
      });
    } catch (e: any) {
      toast({ title: e.message || "خطا در ذخیره", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }, [api, doc, slug, pages, saving]);

  /* ---------- انتشار (Publish) — ذخیره + منتشرشده + فعال در یک کلیک ---------- */
  const publish = useCallback(async () => {
    if (publishing) return;
    setPublishing(true);
    try {
      const row = pages.find((x) => x.slug === slug);
      await api("/api/admin/pages", {
        method: "PUT",
        body: JSON.stringify({
          slug,
          title: row?.title,
          blocks: doc,
          status: "published",
          active: true,
        }),
      });
      setDirty(false);
      await reloadPages();
      toast({
        title: "🎉 منتشر شد",
        description:
          slug === "home"
            ? "تغییرات صفحه اصلی همین حالا برای همه بازدیدکنندگان فعال است"
            : `صفحه «${row?.title || slug}» حالا در /p/${slug} در دسترس است`,
      });
    } catch (e: any) {
      toast({ title: e.message || "خطا در انتشار", variant: "destructive" });
    } finally {
      setPublishing(false);
    }
  }, [api, doc, slug, pages, publishing, reloadPages]);

  /* ---------- میانبرهای کیبورد ---------- */
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA" || (e.target as HTMLElement)?.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if (mod && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      } else if ((e.key === "Delete" || e.key === "Backspace") && !inInput && selectedId) {
        e.preventDefault();
        deleteNode(selectedId);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [undo, redo, save, selectedId]);

  /* ---------- breadcrumb ---------- */
  const breadcrumb = useMemo(() => {
    if (!sel) return [];
    const sec = doc.sections[sel.path.s];
    const items: { id: string; label: string; kind: "section" | "column" | "widget" }[] = [
      { id: sec.id, label: sec.name || `سکشن ${sel.path.s + 1}`, kind: "section" },
    ];
    if (sel.kind !== "section") {
      const col = sec.columns[sel.path.c];
      items.push({ id: col.id, label: `ستون ${sel.path.c + 1}`, kind: "column" as const });
      if (sel.kind === "widget") {
        const w = col.widgets[sel.path.w];
        items.push({ id: w.id, label: w.name || WIDGET_MAP[w.type]?.title || w.type, kind: "widget" as const });
      }
    }
    return items;
  }, [sel, doc]);

  const canMove = useMemo(() => {
    if (!sel) return { up: false, down: false };
    if (sel.kind === "section") {
      return { up: sel.path.s > 0, down: sel.path.s < doc.sections.length - 1 };
    }
    if (sel.kind === "column") {
      const cols = doc.sections[sel.path.s].columns;
      return { up: sel.path.c > 0, down: sel.path.c < cols.length - 1 };
    }
    const ws = doc.sections[sel.path.s].columns[sel.path.c].widgets;
    return { up: sel.path.w > 0, down: sel.path.w < ws.length - 1 };
  }, [sel, doc]);

  /* ---------- بازنشانی به پیش‌فرض (خانه یا قالب سیستمی) ---------- */
  const resetPage = useCallback(async (target: string) => {
    try {
      await api(`/api/admin/pages?slug=${encodeURIComponent(target)}`, { method: "DELETE" });
      await reloadPages();
      await loadPageDoc(target);
      toast({ title: "به پیش‌فرض بازگشت" });
    } catch (e: any) {
      toast({ title: e.message, variant: "destructive" });
    }
  }, [api, reloadPages, loadPageDoc]);

  /* ---------- رندر ---------- */
  if (!user) return null;
  const currentRow = pages.find((x) => x.slug === slug);
  const isSys = Boolean(currentRow?.system);
  const pathHint = currentRow?.pathHint;
  const isCustom = Boolean(currentRow) && !isSys && slug !== "home";
  /* «منتشرنشده» = صفحه سفارشی که پیش‌نویس است یا غیرفعال شده — دکمه انتشار برجسته می‌گیرد */
  const isUnpublished = isCustom && (currentRow?.status === "draft" || currentRow?.active === false);

  return (
    <div className={cn("space-y-4", fullscreen && "flex flex-col gap-2 flex-1 min-h-0")}>
      <ModuleHeader
        title="صفحه‌ساز حرفه‌ای"
        description={fullscreen ? undefined : "ساخت و ویرایش همه صفحات سایت با المان‌های آماده — سکشن، ستون و ویجت با استایل مستقل و ریسپانسیو واقعی"}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={slug} onValueChange={(v) => { setSlug(v); loadPageDoc(v); }}>
              <SelectTrigger className="h-9 w-44 text-xs font-bold"><SelectValue /></SelectTrigger>
              <SelectContent>
                {pages.map((x) => (
                  <SelectItem key={x.slug} value={x.slug}>
                    {x.title}{x.system ? " ⚙" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fullscreen ? (
              <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => router.push("/admin")}>
                <Minimize2 className="w-4 h-4" />
                بازگشت به پنل
              </Button>
            ) : (
              <Button size="sm" variant="outline" className="h-9 gap-1.5"
                title="باز کردن ویرایشگر در تب جدید تمام‌صفحه"
                onClick={() => window.open(`/admin/full/builder?page=${encodeURIComponent(slug)}`, "_blank")}>
                <Maximize2 className="w-4 h-4" />
                تمام‌صفحه
              </Button>
            )}
            <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => setView(view === "builder" ? "pages" : "builder")}>
              <FileStack className="w-4 h-4" />
              {view === "builder" ? "مدیریت صفحات" : "بازگشت به ویرایشگر"}
            </Button>
            {(slug === "home" || isSys) && (
              <Button size="sm" variant="outline" className="h-9 gap-1.5" onClick={() => resetPage(slug)}>
                <RotateCcw className="w-4 h-4" />پیش‌فرض
              </Button>
            )}
            {/* ---- جریان انتشار (سبک وردپرس) ---- */}
            {isUnpublished ? (
              <>
                <Button size="sm" variant="outline" className="h-9 gap-1.5 font-bold" disabled={saving || !dirty} onClick={save}>
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  {currentRow?.status === "draft" ? "ذخیره پیش‌نویس" : "ذخیره"}
                </Button>
                <Button size="sm" className="h-9 gap-1.5 digi-gradient text-white font-bold shadow-lg shadow-emerald-500/20" disabled={publishing} onClick={publish}>
                  {publishing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Rocket className="w-4 h-4" />}
                  انتشار
                </Button>
              </>
            ) : (
              <Button size="sm" className="h-9 gap-1.5 digi-gradient text-white font-bold" disabled={saving || !dirty} onClick={save}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {isSys ? "ذخیره" : "انتشار تغییرات"}
                {dirty && <span className="text-amber-200">(ذخیره نشده)</span>}
              </Button>
            )}
          </div>
        }
      />

      {/* ---------- نمای مدیریت صفحات ---------- */}
      {view === "pages" && (
        <PageManager
          pages={pages}
          currentSlug={slug}
          onSelect={async (s) => { setSlug(s); await loadPageDoc(s); setView("builder"); }}
          onCreate={async (title, s, copyOf) => {
            try {
              let blocks: unknown = { version: 2, sections: [] };
              if (copyOf) {
                const d = await api(`/api/admin/pages?slug=${encodeURIComponent(copyOf)}`);
                blocks = d.page?.blocks ?? blocks;
              }
              const r = await api("/api/admin/pages", { method: "POST", body: JSON.stringify({ title, slug: s, blocks }) });
              await reloadPages();
              setSlug(r.page.slug);
              await loadPageDoc(r.page.slug);
              setView("builder");
              toast({ title: `صفحه «${title}» ساخته شد`, description: `/p/${r.page.slug}` });
            } catch (e: any) {
              toast({ title: e.message || "خطا در ساخت صفحه", variant: "destructive" });
            }
          }}
          onDelete={async (s) => {
            try {
              await api(`/api/admin/pages?slug=${encodeURIComponent(s)}`, { method: "DELETE" });
              const rows = await reloadPages();
              if (slug === s) {
                const first = rows.find((x) => x.slug === "home") || rows[0];
                if (first) { setSlug(first.slug); await loadPageDoc(first.slug); }
              }
              toast({ title: "صفحه حذف شد" });
            } catch (e: any) {
              toast({ title: e.message, variant: "destructive" });
            }
          }}
          onToggle={async (s, patch) => {
            try {
              await api("/api/admin/pages", { method: "PUT", body: JSON.stringify({ slug: s, ...patch }) });
              await reloadPages();
            } catch (e: any) {
              toast({ title: e.message, variant: "destructive" });
            }
          }}
          onSeoSave={async (s, seo) => {
            try {
              await api("/api/admin/pages", { method: "PUT", body: JSON.stringify({ slug: s, ...seo }) });
              await reloadPages();
              toast({ title: "سئو ذخیره شد" });
            } catch (e: any) {
              toast({ title: e.message, variant: "destructive" });
            }
          }}
          onImport={async (s, json) => {
            const docIn = toV2Doc((json as any)?.blocks ?? json);
            if (!docIn) {
              toast({ title: "ساختار فایل معتبر نیست", variant: "destructive" });
              return;
            }
            await api("/api/admin/pages", { method: "PUT", body: JSON.stringify({ slug: s, blocks: docIn }) });
            if (s === slug) await loadPageDoc(s);
            toast({ title: "چیدمان درون‌ریزی شد" });
          }}
          getExport={(s) => ({ version: 2, exportedAt: new Date().toISOString(), slug: s, blocks: s === slug ? doc : pageMap[s]?.blocks })}
          onReset={resetPage}
        />
      )}

      {/* ---------- نمای ویرایشگر ---------- */}
      {view === "builder" && (
        <div className={cn("flex flex-col gap-3", fullscreen && "flex-1 min-h-0 gap-2")}>
          {/* نوار وضعیت */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/70 bg-card px-3 py-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1.5 font-bold text-foreground">
              <Sparkles className="w-3.5 h-3.5 text-digi" />
              {currentRow?.title || slug}
              {isSys && <span className="text-[9px] bg-violet-500/15 text-violet-500 px-1.5 py-0.5 rounded-full font-bold">سیستمی</span>}
              {isCustom && (
                <span
                  className={cn(
                    "text-[9px] px-1.5 py-0.5 rounded-full font-bold",
                    currentRow?.status === "draft"
                      ? "bg-amber-500/15 text-amber-600"
                      : currentRow?.active === false
                        ? "bg-zinc-500/15 text-zinc-500"
                        : "bg-emerald-500/15 text-emerald-600",
                  )}
                >
                  {currentRow?.status === "draft" ? "پیش‌نویس" : currentRow?.active === false ? "غیرفعال" : "منتشرشده"}
                </span>
              )}
            </span>
            <span className="hidden sm:inline">/</span>
            <span dir="ltr" className="font-mono text-[10px]">
              {isSys ? (pathHint || slug) : slug === "home" ? "/" : `/p/${slug}`}
            </span>
            {isSys && <span className="text-[10px] text-muted-foreground hidden md:inline">— المان‌های «هسته» محتوای واقعی صفحه را نشان می‌دهند</span>}
            <div className="mr-auto flex items-center gap-3">
              {currentRow && (isSys ? (
                <a href={pathHint || "/"} target="_blank" rel="noreferrer" className="text-digi font-bold hover:underline inline-flex items-center gap-1">
                  <ExternalLink className="w-3 h-3" />مشاهده نمونه زنده
                </a>
              ) : slug !== "home" && (
                <a href={`/p/${slug}`} target="_blank" rel="noreferrer" className="text-digi font-bold hover:underline">پیش‌نمایش سایت ↗</a>
              ))}
              <label className="flex items-center gap-1.5">
                <MonitorSmartphone className="w-3.5 h-3.5" />
                {device === "desktop" ? "دسکتاپ" : device === "tablet" ? "تبلت" : "موبایل"}
              </label>
              <label className="flex items-center gap-1.5" title={isSys ? "فعال = قالب صفحه‌ساز / غیرفعال = چیدمان پیش‌فرض سایت" : undefined}>
                {isSys ? "قالب فعال" : "فعال در سایت"}
                <Switch
                  checked={currentRow?.active !== false}
                  onCheckedChange={async (v) => {
                    await api("/api/admin/pages", { method: "PUT", body: JSON.stringify({ slug, active: v }) });
                    await reloadPages();
                  }}
                />
              </label>
              {currentRow && !isSys && slug !== "home" && (
                <label className="flex items-center gap-1.5">
                  وضعیت:
                  <Select
                    value={currentRow.status}
                    onValueChange={async (v) => {
                      await api("/api/admin/pages", { method: "PUT", body: JSON.stringify({ slug, status: v }) });
                      await reloadPages();
                    }}
                  >
                    <SelectTrigger className="h-7 w-28 text-[10px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="published">منتشرشده</SelectItem>
                      <SelectItem value="draft">پیش‌نویس</SelectItem>
                    </SelectContent>
                  </Select>
                </label>
              )}
            </div>
          </div>

          {loading ? (
            <div className="py-32 flex items-center justify-center">
              <Loader2 className="w-8 h-8 animate-spin text-digi" />
            </div>
          ) : (
            <div className={cn("flex flex-col lg:flex-row gap-4 items-start", fullscreen && "flex-1 min-h-0")}>
              <TreePanel
                doc={doc}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onAddSection={addSection}
                onAddTemplate={addTemplate}
                onAddWidget={addWidget}
                onMove={moveNode}
                onDuplicate={duplicateNode}
                onDelete={deleteNode}
                onToggleHidden={toggleHidden}
              />
              <div className={cn("flex-1 min-w-0 w-full", fullscreen ? "flex-1 min-h-0" : "lg:h-[calc(100vh-260px)]")}>
                <div className="h-full flex flex-col">
                  <BuilderCanvas
                    doc={doc}
                    ctx={ctx}
                    device={device}
                    setDevice={setDevice}
                    selectedId={selectedId}
                    onSelect={(id) => setSelectedId(id || null)}
                    breadcrumb={breadcrumb}
                    canUndo={hist.current.idx > 0}
                    canRedo={hist.current.idx < hist.current.stack.length - 1}
                    onUndo={undo}
                    onRedo={redo}
                    onDuplicate={duplicateNode}
                    onDelete={deleteNode}
                    onToggleHidden={toggleHidden}
                    onMove={moveNode}
                    canMove={canMove}
                    pageTitle={currentRow?.title || slug}
                    dirty={dirty}
                  />
                </div>
              </div>
              <Inspector
                key={sel?.kind || "none"}
                sel={sel}
                ctx={ctx}
                onProps={onProps}
                onStyle={onStyle}
                onMeta={onMeta}
                onColumnSpan={onColumnSpan}
                onSectionWidth={onSectionWidth}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* خانه بدون رکورد → سند پیش‌فرض v1 مهاجرت‌شده */
function toV2DocFromDefault(): PageDoc {
  try {
    return migrateV1(DEFAULT_HOME_BLOCKS);
  } catch {
    return EMPTY_DOC;
  }
}
