"use client";

/* ================================================================
   صفحه‌ساز v2 — پنل ساختار (راست)
   درخت سکشن/ستون/ویجت + عملیات + کتابخانه المان + قالب‌های سکشن
   ================================================================ */
import { useMemo, useState } from "react";
import {
  ChevronDown, ChevronLeft, Copy, Eye, EyeOff, GripVertical, Layers, LayoutTemplate,
  Plus, Search, Trash2, ArrowDown, ArrowUp,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { PageDoc, WidgetCategory } from "@/components/digistore/builder/types";
import { WIDGET_LIBRARY, CATEGORY_LABELS } from "@/components/digistore/builder/library";
import { SECTION_TEMPLATES } from "@/components/digistore/builder/templates";
import {
  Type, FileText, Image, MousePointerClick, PlayCircle, LayoutGrid, Code2, Images, Zap, Rows3,
  Grid3x3, CircleDot, LayoutDashboard, LayoutPanelTop, Timer, Award, Gamepad2, Truck, Newspaper,
  Quote, HelpCircle, BarChart3, Mail, MoveVertical, Minus, Crown,
  Boxes, Layers3, MessageSquareText, PackageSearch, SquareStack, Users2, Store,
} from "lucide-react";

/* نقشه نوع ویجت → آیکن */
const WIDGET_GLYPHS: Record<string, React.ComponentType<{ className?: string }>> = {
  heading: Type, "rich-text": FileText, image: Image, button: MousePointerClick, video: PlayCircle,
  "feature-box": LayoutGrid, html: Code2, "hero-slider": Images, "amazing-offers": Zap,
  "product-carousel": Rows3, "product-grid": Grid3x3, "category-circles": CircleDot,
  "category-cards": LayoutDashboard, "banner-duo": LayoutPanelTop,
  "banner-grid": LayoutGrid, "digi-plus": Crown, cta: MousePointerClick,
  countdown: Timer, brands: Award, "game-banner": Gamepad2, "services-bar": Truck,
  "magazine-teaser": Newspaper, testimonials: Quote, faq: HelpCircle, stats: BarChart3,
  newsletter: Mail, spacer: MoveVertical, divider: Minus,
  "core-product-hero": Boxes, "core-product-tabs": SquareStack, "core-product-related": PackageSearch,
  "core-category-listing": Layers3, "core-blog-listing": Newspaper, "core-post-content": FileText,
  "core-post-comments": MessageSquareText, "core-post-related": SquareStack,
  "core-seller-profile": Store, "core-seller-products": Users2,
};

export interface TreePanelProps {
  doc: PageDoc;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onAddSection: (spans: number[]) => void;
  onAddTemplate: (templateId: string) => void;
  onAddWidget: (widgetType: string) => void;
  onMove: (id: string, dir: 1 | -1) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleHidden: (id: string) => void;
}

export function TreePanel(p: TreePanelProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<"tree" | "library" | "templates">("library");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<WidgetCategory | "all">("all");

  const toggle = (id: string) =>
    setExpanded((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const filtered = useMemo(
    () =>
      WIDGET_LIBRARY.filter(
        (w) =>
          (cat === "all" || w.category === cat) &&
          (!q || w.title.includes(q) || w.type.includes(q.toLowerCase())),
      ),
    [q, cat],
  );

  return (
    <aside className="w-full lg:w-[270px] shrink-0 flex flex-col gap-3">
      {/* تب‌ها */}
      <div className="flex rounded-xl bg-muted p-1 gap-1">
        {([
          ["library", "المان‌ها", Layers],
          ["tree", "ساختار", GripVertical],
          ["templates", "قالب‌ها", LayoutTemplate],
        ] as const).map(([k, label, Icon]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold transition-colors",
              tab === k ? "bg-card shadow-sm text-digi" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="w-3.5 h-3.5" />{label}
          </button>
        ))}
      </div>

      {/* ---------- کتابخانه المان ---------- */}
      {tab === "library" && (
        <div className="flex flex-col gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی المان…" className="pr-9 h-9 text-xs" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(["all", "basic", "shop", "content", "layout", "dynamic"] as const).map((c) => (
              <button
                key={c}
                onClick={() => setCat(c)}
                className={cn(
                  "px-2.5 py-1 rounded-full text-[10px] font-bold transition-colors",
                  cat === c ? "digi-gradient text-white" : "bg-muted text-muted-foreground hover:text-foreground",
                )}
              >
                {c === "all" ? "همه" : CATEGORY_LABELS[c]}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1.5 max-h-[420px] overflow-y-auto pl-1">
            {filtered.map((w) => (
              <button
                key={w.type}
                onClick={() => p.onAddWidget(w.type)}
                title={w.description}
                className="group flex flex-col items-start gap-1.5 p-2.5 rounded-xl border border-border/70 bg-card hover:border-digi hover:shadow-sm transition-all text-right"
              >
                <span className={cn("w-7 h-7 rounded-lg flex items-center justify-center", w.accent)}>
                  <WidgetGlyph type={w.type} />
                </span>
                <span className="text-[11px] font-bold leading-4">{w.title}</span>
              </button>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground leading-4 px-1">
            با کلیک، المان به ستون انتخاب‌شده (یا آخرین ستون) اضافه می‌شود
          </p>
        </div>
      )}

      {/* ---------- درخت ساختار ---------- */}
      {tab === "tree" && (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-muted-foreground ml-1">سکشن جدید:</span>
            {[[12], [6, 6], [4, 4, 4]].map((spans) => (
              <Button key={spans.join("-")} size="sm" variant="outline" className="h-7 px-2.5 text-[10px] gap-1"
                onClick={() => p.onAddSection(spans)}>
                <Plus className="w-3 h-3" />{spans.length === 1 ? "۱ ستون" : spans.length === 2 ? "۲ ستون" : "۳ ستون"}
              </Button>
            ))}
          </div>
          <div className="flex flex-col gap-1 max-h-[460px] overflow-y-auto pl-1">
            {p.doc.sections.map((s, si) => {
              const open = expanded.has(s.id);
              return (
                <div key={s.id} className="rounded-xl border border-border/60 overflow-hidden">
                  <div className={cn(
                    "flex items-center gap-1 px-2 py-2 cursor-pointer transition-colors",
                    p.selectedId === s.id ? "bg-digi/10" : "hover:bg-muted/60",
                  )} onClick={() => { p.onSelect(s.id); toggle(s.id); }}>
                    <button onClick={(e) => { e.stopPropagation(); toggle(s.id); }} className="text-muted-foreground">
                      {open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
                    </button>
                    <Layers className="w-3.5 h-3.5 text-digi shrink-0" />
                    <span className={cn("text-[11px] font-bold flex-1 truncate", s.hidden && "line-through opacity-50")}>
                      {s.name || `سکشن ${si + 1}`}
                    </span>
                    <NodeActions
                      id={s.id} hidden={s.hidden} first={si === 0} last={si === p.doc.sections.length - 1}
                      {...p}
                    />
                  </div>
                  {open && (
                    <div className="bg-muted/30 border-t border-border/50 py-1.5 pr-5">
                      {s.columns.map((c, ci) => (
                        <div key={c.id} className="mb-1">
                          <div className={cn(
                            "flex items-center gap-1.5 px-2 py-1.5 rounded-lg cursor-pointer",
                            p.selectedId === c.id ? "bg-digi/10" : "hover:bg-muted",
                          )} onClick={() => p.onSelect(c.id)}>
                            <span className="text-[9px] font-mono text-muted-foreground bg-muted rounded px-1">{12 / Math.max(1, Math.round(12 / c.span)) === 2 ? "½" : c.span >= 12 ? "۱" : "⅓"}</span>
                            <span className="text-[10px] text-muted-foreground flex-1">ستون {ci + 1} — {c.widgets.length} المان</span>
                          </div>
                          {c.widgets.map((w, wi) => (
                            <div
                              key={w.id}
                              className={cn(
                                "flex items-center gap-1.5 pr-4 pl-2 py-1.5 rounded-lg cursor-pointer mr-3 border-r border-border/60",
                                p.selectedId === w.id ? "bg-digi/10" : "hover:bg-muted",
                              )}
                              onClick={() => p.onSelect(w.id)}
                            >
                              <WidgetGlyph type={w.type} className="w-3 h-3 shrink-0" />
                              <span className={cn("text-[10px] font-medium flex-1 truncate", w.hidden && "line-through opacity-50")}>
                                {w.name || WIDGET_LIBRARY.find((x) => x.type === w.type)?.title || w.type}
                              </span>
                              <NodeActions
                                id={w.id} hidden={w.hidden} small
                                first={wi === 0} last={wi === c.widgets.length - 1}
                                {...p}
                              />
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------- قالب‌های سکشن ---------- */}
      {tab === "templates" && (
        <div className="flex flex-col gap-1.5 max-h-[500px] overflow-y-auto pl-1">
          {SECTION_TEMPLATES.map((t) => (
            <button
              key={t.id}
              onClick={() => p.onAddTemplate(t.id)}
              className="text-right p-3 rounded-xl border border-border/70 bg-card hover:border-digi hover:shadow-sm transition-all"
            >
              <div className="text-xs font-bold mb-1">{t.title}</div>
              <div className="text-[10px] text-muted-foreground leading-4">{t.description}</div>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}

/* ---------- عملیات ریز نود ---------- */
function NodeActions(p: TreePanelProps & { id: string; hidden?: boolean; first: boolean; last: boolean; small?: boolean }) {
  const sz = p.small ? "w-3 h-3" : "w-3.5 h-3.5";
  const cls = "text-muted-foreground hover:text-foreground transition-colors";
  return (
    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
      {!p.first && <button title="بالا" className={cls} onClick={() => p.onMove(p.id, -1)}><ArrowUp className={sz} /></button>}
      {!p.last && <button title="پایین" className={cls} onClick={() => p.onMove(p.id, 1)}><ArrowDown className={sz} /></button>}
      {p.hidden !== undefined && (
        <button title={p.hidden ? "نمایش" : "مخفی"} className={cls} onClick={() => p.onToggleHidden(p.id)}>
          {p.hidden ? <EyeOff className={sz} /> : <Eye className={sz} />}
        </button>
      )}
      <button title="تکثیر" className={cls} onClick={() => p.onDuplicate(p.id)}><Copy className={sz} /></button>
      <button title="حذف" className="text-muted-foreground hover:text-rose-500 transition-colors" onClick={() => p.onDelete(p.id)}>
        <Trash2 className={sz} />
      </button>
    </div>
  );
}

/* ---------- گلیف ویجت در کتابخانه/درخت ---------- */
export function WidgetGlyph({ type, className }: { type: string; className?: string }) {
  const Glyph = WIDGET_GLYPHS[type];
  return Glyph ? <Glyph className={className || "w-4 h-4"} /> : <Minus className={className || "w-4 h-4"} />;
}
