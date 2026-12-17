"use client";

/* ================================================================
   صفحه‌ساز v2 — بوم ویرایش (وسط)
   شبیه‌سازی دستگاه (دسکتاپ/تبلت/موبایل) + breadcrumb + نوار عملیات
   المان انتخابی + Undo/Redo
   ================================================================ */
import { Monitor, Smartphone, Tablet, Undo2, Redo2, Copy, Trash2, Eye, ArrowUp, ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PageDoc, BuilderCtx } from "@/components/digistore/builder/types";
import { PageRenderer } from "@/components/digistore/builder/renderer";
import { WIDGET_LIBRARY } from "@/components/digistore/builder/library";

export type Device = "desktop" | "tablet" | "mobile";

const DEVICE_W: Record<Device, string> = { desktop: "1200px", tablet: "834px", mobile: "390px" };

/* حداکثر عرض واقعی بوم — در دسکتاپ عرض ثابت (مثل Elementor) تا شبیه‌سازی
   دستگاه دقیق باشد حتی وقتی پنل‌ها فضای صفحه را گرفته‌اند */

export interface BreadcrumbItem {
  id: string;
  label: string;
  kind: "section" | "column" | "widget";
}

export interface CanvasProps {
  doc: PageDoc;
  ctx: BuilderCtx;
  device: Device;
  setDevice: (d: Device) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  breadcrumb: BreadcrumbItem[];
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onToggleHidden: (id: string) => void;
  onMove: (id: string, dir: 1 | -1) => void;
  canMove: { up: boolean; down: boolean };
  /** عنوان صفحه برای هدر بوم */
  pageTitle: string;
  dirty?: boolean;
}

export function BuilderCanvas(p: CanvasProps) {
  return (
    <div className="flex-1 min-w-0 flex flex-col gap-3">
      {/* نوار ابزار بوم */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-muted p-1 gap-1">
          {([
            ["desktop", Monitor, "دسکتاپ"],
            ["tablet", Tablet, "تبلت"],
            ["mobile", Smartphone, "موبایل"],
          ] as const).map(([d, Icon, label]) => (
            <button
              key={d}
              onClick={() => p.setDevice(d)}
              title={label}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors",
                p.device === d ? "bg-card shadow-sm text-digi" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={p.onUndo} disabled={!p.canUndo} title="واگرد (Ctrl+Z)"
            className="p-2 rounded-lg bg-muted hover:bg-muted/70 disabled:opacity-30 transition-colors"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            onClick={p.onRedo} disabled={!p.canRedo} title="ازنو (Ctrl+Shift+Z)"
            className="p-2 rounded-lg bg-muted hover:bg-muted/70 disabled:opacity-30 transition-colors"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        {/* breadcrumb مسیر انتخاب */}
        {p.breadcrumb.length > 0 && (
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground flex-wrap min-w-0">
            {p.breadcrumb.map((b, i) => (
              <span key={b.id} className="flex items-center gap-1">
                {i > 0 && <span className="opacity-50">/</span>}
                <button
                  onClick={() => p.onSelect(b.id)}
                  className={cn(
                    "px-1.5 py-0.5 rounded font-bold transition-colors truncate max-w-28",
                    p.selectedId === b.id ? "bg-digi/10 text-digi" : "hover:text-foreground",
                  )}
                >
                  {b.label}
                </button>
              </span>
            ))}
          </div>
        )}

        <span className="mr-auto text-[10px] text-muted-foreground truncate max-w-40">
          {p.pageTitle}
          {p.dirty && <span className="text-amber-500 font-bold"> •</span>}
        </span>
      </div>

      {/* نوار عملیات المان انتخابی */}
      {p.breadcrumb.length > 0 && (
        <div className="flex items-center gap-1.5 rounded-xl border border-digi/30 bg-digi/5 px-2.5 py-1.5">
          <span className="text-[11px] font-bold text-digi ml-1 truncate">
            {p.breadcrumb[p.breadcrumb.length - 1]?.label}
          </span>
          <div className="flex items-center gap-0.5 mr-auto">
            <CanvasBtn title="بالا" disabled={!p.canMove.up} onClick={() => p.onMove(p.selectedId!, -1)}><ArrowUp className="w-3.5 h-3.5" /></CanvasBtn>
            <CanvasBtn title="پایین" disabled={!p.canMove.down} onClick={() => p.onMove(p.selectedId!, 1)}><ArrowDown className="w-3.5 h-3.5" /></CanvasBtn>
            <CanvasBtn title="تکثیر" onClick={() => p.onDuplicate(p.selectedId!)}><Copy className="w-3.5 h-3.5" /></CanvasBtn>
            <CanvasBtn title="نمایش/مخفی" onClick={() => p.onToggleHidden(p.selectedId!)}><Eye className="w-3.5 h-3.5" /></CanvasBtn>
            <CanvasBtn title="حذف (Delete)" danger onClick={() => p.onDelete(p.selectedId!)}><Trash2 className="w-3.5 h-3.5" /></CanvasBtn>
          </div>
        </div>
      )}

      {/* بوم */}
      <div className="flex-1 rounded-2xl border border-border bg-[repeating-conic-gradient(hsl(var(--muted)/.35)_0%_25%,transparent_0%_50%)] bg-[length:22px_22px] overflow-hidden">
        <div className="h-full overflow-x-auto overflow-y-hidden">
          <div
            className="mx-auto h-full transition-[width] duration-300 bg-background overflow-y-auto"
            style={{
              width: DEVICE_W[p.device],
              /* دسکتاپ: حداقل ۱۰۰٪ ولی می‌تواند تا ۱۲۰۰px با اسکرول افقی باز شود
                 (شبیه‌سازی دقیق دستگاه مستقل از عرض پنل‌ها) */
              minWidth: "100%",
              maxWidth: p.device === "desktop" ? undefined : "100%",
            }}
          >
            <div className="min-h-full py-4" onClick={() => p.onSelect("")}>
              <PageRenderer doc={p.doc} ctx={p.ctx} mode="edit" selectedId={p.selectedId} onSelect={(id) => id && p.onSelect(id)} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CanvasBtn({
  children, title, onClick, disabled, danger,
}: { children: React.ReactNode; title: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      title={title} onClick={onClick} disabled={disabled}
      className={cn(
        "p-1.5 rounded-lg transition-colors disabled:opacity-30",
        danger ? "hover:bg-rose-500/15 hover:text-rose-500" : "hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}
