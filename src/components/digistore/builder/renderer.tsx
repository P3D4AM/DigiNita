"use client";

/* ================================================================
   صفحه‌ساز v2 — رندرر مشترک
   • public : رندر تمیز برای سایت واقعی
   • edit   : رندر داخل بوم ادمین — outline، برچسب، کلیک برای انتخاب،
              placeholder ستون خالی و غیرفعال‌شدن تعامل محتوا
   ================================================================ */
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { BuilderCtx, DynamicCtx, PageDoc } from "./types";
import { docCss } from "./style";
import { sanitizeStyleCss } from "@/lib/sanitize";
import { renderWidget } from "./widgets";
import { WIDGET_MAP } from "./library";

export type RenderMode = "public" | "edit";

export interface RendererProps {
  doc: PageDoc;
  ctx: BuilderCtx;
  mode: RenderMode;
  /** هسته‌های پویا — نودهای سرور قالب صفحات سیستمی (محصول/دسته/…) */
  dynamic?: DynamicCtx;
  /** حالت edit: شناسه نود انتخاب‌شده */
  selectedId?: string | null;
  /** حالت edit: کالبک انتخاب نود */
  onSelect?: (id: string) => void;
}

export function PageRenderer({ doc, ctx, mode, dynamic, selectedId, onSelect }: RendererProps) {
  const css = useMemo(() => docCss(doc), [doc]);

  return (
    <>
      {/* CSS تولیدی صفحه‌ساز — پاک‌سازی ضد شکستن تگ style (XSS) */}
      <style dangerouslySetInnerHTML={{ __html: sanitizeStyleCss(css) }} />
      <div className={cn("pb-v2-renderer", mode === "edit" && "pb-v2-edit")}>
        {doc.sections.map((s) => {
          if (s.hidden) return mode === "edit" ? (
            <div key={s.id} className="opacity-40 grayscale relative" onClick={() => onSelect?.(s.id)}>
              {renderSection(s, ctx, mode, dynamic, selectedId, onSelect)}
            </div>
          ) : null;
          return <div key={s.id}>{renderSection(s, ctx, mode, dynamic, selectedId, onSelect)}</div>;
        })}
        {doc.sections.length === 0 && (
          <div className="py-20 text-center text-muted-foreground text-sm">
            هنوز سکشنی اضافه نشده — از پنل ساختار «افزودن سکشن» را بزنید
          </div>
        )}
      </div>
    </>
  );
}

function renderSection(s: PageDoc["sections"][number], ctx: BuilderCtx, mode: RenderMode, dynamic: DynamicCtx | undefined, selectedId?: string | null, onSelect?: (id: string) => void) {
  const boxed = s.width !== "full";
  return (
    <div className={cn(`bw-${s.id}`, mode === "edit" && "group/section relative")} onClick={mode === "edit" ? (e) => { e.stopPropagation(); onSelect?.(s.id); } : undefined}>
      <div className={cn(`bn-${s.id}`, "relative w-full")}>
        <div className={cn("mx-auto w-full", boxed && "px-2.5 sm:px-4")} style={boxed && s.boxedMax ? { maxWidth: s.boxedMax } : undefined}>
          <div className={`bcols-${s.id}`}>
            {s.columns.map((c) => (
              <div
                key={c.id}
                className={cn(`bw-${c.id}`, `bcol-${c.id}`, "min-w-0", mode === "edit" && "relative")}
                onClick={mode === "edit" ? (e) => { e.stopPropagation(); onSelect?.(c.id); } : undefined}
              >
                <div className={cn(`bn-${c.id}`, "min-w-0")}>
                  {c.widgets.map((w) => (
                    <div
                      key={w.id}
                      className={cn(`bw-${w.id}`, "relative", mode === "edit" && "cursor-pointer")}
                      onClick={mode === "edit" ? (e) => { e.stopPropagation(); onSelect?.(w.id); } : undefined}
                    >
                      {mode === "edit" && (
                        <>
                          <div className={cn(
                            "absolute inset-0 z-20 rounded-[inherit] transition-colors",
                            selectedId === w.id ? "outline-2 outline-dashed outline-digi bg-digi/5"
                              : "outline-1 outline-transparent group-hover/section:outline-dashed group-hover/section:outline-border",
                          )} />
                          {selectedId === w.id && (
                            <span className="absolute -top-2.5 right-2 z-30 bg-digi text-white text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                              {WIDGET_MAP[w.type]?.title || w.type}
                            </span>
                          )}
                          {w.hidden && <span className="absolute top-1 left-1 z-30 bg-slate-600 text-white text-[9px] px-1.5 py-0.5 rounded-full">مخفی</span>}
                        </>
                      )}
                      <div className={cn(`bn-${w.id}`, mode === "edit" && "pointer-events-none select-none")}>
                        {renderWidget({ w, ctx, mode, dynamic })}
                      </div>
                    </div>
                  ))}
                  {mode === "edit" && c.widgets.length === 0 && (
                    <div
                      className="min-h-24 rounded-xl border-2 border-dashed border-border/70 flex items-center justify-center text-[11px] text-muted-foreground cursor-pointer hover:border-digi hover:text-digi transition-colors"
                      onClick={(e) => { e.stopPropagation(); onSelect?.(c.id); }}
                    >
                      ستون خالی — از پنل ساختار المان اضافه کنید
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- شمارش نودها برای نمایش در UI ---------- */
export function countNodes(doc: PageDoc) {
  let widgets = 0;
  let columns = 0;
  for (const s of doc.sections) {
    columns += s.columns.length;
    for (const c of s.columns) widgets += c.widgets.length;
  }
  return { sections: doc.sections.length, columns, widgets };
}
