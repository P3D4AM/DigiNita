"use client";

/* ================================================================
   صفحه‌ساز v2 — بازرس (چپ)
   سه تب: محتوا (شِمای داینامیک ویجت) / استایل (تایپوگرافی، پس‌زمینه،
   جعبه، انیمیشن + اورراید تبلت/موبایل) / پیشرفته (نام، کلاس، anchor)
   ================================================================ */
import { useState } from "react";
import { ChevronDown, ChevronLeft, Palette, Plus, Settings2, Sliders, Trash2, GripVertical } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RichEditor } from "@/components/admin/RichEditor";
import { MediaPickerDialog } from "@/components/admin/MediaPicker";
import { cn } from "@/lib/utils";
import type {
  BuilderCtx, NodeStyle, PageDoc, SettingField, SectionNode, ColumnNode, WidgetNode, SmartLink,
} from "@/components/digistore/builder/types";
import { WIDGET_MAP } from "@/components/digistore/builder/library";
import { GRADIENT_PRESETS } from "@/components/digistore/builder/widgets";

export type SelNode =
  | { kind: "section"; node: SectionNode; path: { s: number } }
  | { kind: "column"; node: ColumnNode; path: { s: number; c: number } }
  | { kind: "widget"; node: WidgetNode; path: { s: number; c: number; w: number } };

export interface InspectorProps {
  sel: SelNode | null;
  ctx: BuilderCtx;
  /** وصله محتوا (فقط ویجت) */
  onProps: (patch: Record<string, any>) => void;
  /** وصله استایل — bp=base|tablet|mobile */
  onStyle: (patch: Partial<NodeStyle>, bp: "base" | "tablet" | "mobile") => void;
  /** وصله فیلدهای پیشرفته */
  onMeta: (patch: Partial<WidgetNode & SectionNode>) => void;
  onColumnSpan: (span: number) => void;
  onSectionWidth: (width: "full" | "boxed", boxedMax: string) => void;
}

/* ---------- بریک‌پوینت فعال ---------- */
type BP = "base" | "tablet" | "mobile";
const BP_LABEL: Record<BP, string> = { base: "دسکتاپ", tablet: "تبلت", mobile: "موبایل" };

export function Inspector(p: InspectorProps) {
  const isWidgetSel = p.sel?.kind === "widget";
  /* با key=kind از والد remount می‌شود — تب اولیه بر اساس نوع نود */
  const [tab, setTab] = useState<"content" | "style" | "advanced">(isWidgetSel ? "content" : "style");
  const [bp, setBp] = useState<BP>("base");

  if (!p.sel) {
    return (
      <aside className="w-full lg:w-[340px] shrink-0 rounded-2xl border border-border bg-card flex items-center justify-center py-24 text-center">
        <div className="text-muted-foreground">
          <Sliders className="w-8 h-8 mx-auto mb-3 opacity-40" />
          <p className="text-xs">یک المان از بوم یا درخت ساختار انتخاب کنید</p>
        </div>
      </aside>
    );
  }

  const sel = p.sel;
  const isWidget = sel.kind === "widget";
  const meta = isWidget ? WIDGET_MAP[sel.node.type] : null;
  const node = sel.node;
  const style = node.style || {};
  const overrides = node.overrides || {};
  const activeStyle: Partial<NodeStyle> =
    bp === "base" ? style : { ...style, ...(overrides[bp] || {}) };

  return (
    <aside className="w-full lg:w-[340px] shrink-0 flex flex-col gap-3 max-h-[calc(100vh-190px)] lg:sticky lg:top-4">
      {/* هدر */}
      <div className="rounded-2xl border border-border bg-card p-3">
        <div className="text-xs font-extrabold mb-0.5">
          {isWidget ? meta?.title || sel.node.type : sel.kind === "section" ? "سکشن" : "ستون"}
        </div>
        <div className="text-[10px] text-muted-foreground">{isWidget ? meta?.description : sel.kind === "section" ? "ظرف ستون‌ها" : "ظرف ویجت‌ها"}</div>
      </div>

      {/* تب‌ها */}
      <div className="flex rounded-xl bg-muted p-1 gap-1">
        {isWidget && (
          <TabBtn active={tab === "content"} onClick={() => setTab("content")} icon={Settings2} label="محتوا" />
        )}
        <TabBtn active={tab === "style"} onClick={() => setTab("style")} icon={Palette} label="استایل" />
        <TabBtn active={tab === "advanced"} onClick={() => setTab("advanced")} icon={Sliders} label="پیشرفته" />
      </div>

      <div className="flex-1 overflow-y-auto pl-1 flex flex-col gap-3">
        {/* ================= محتوا ================= */}
        {tab === "content" && isWidget && meta && (
          <>
            {meta.schema.length === 0 && (
              <div className="rounded-xl bg-muted/40 p-4 text-[11px] text-muted-foreground text-center">
                این المان تنظیمات محتوایی ندارد — داده‌ها خودکار از فروشگاه خوانده می‌شوند
              </div>
            )}
            {meta.schema.map((f) => (
              <FieldCard key={f.key} label={f.label} hint={f.hint}>
                <FieldRenderer field={f} value={sel.kind === "widget" ? sel.node.props[f.key] : undefined} ctx={p.ctx}
                  onChange={(v) => p.onProps({ [f.key]: v })} />
              </FieldCard>
            ))}
          </>
        )}

        {/* ================= استایل ================= */}
        {tab === "style" && (
          <>
            {/* انتخاب بریک‌پوینت */}
            <div className="flex rounded-xl bg-muted p-1 gap-1">
              {(["base", "tablet", "mobile"] as const).map((b) => (
                <button key={b} onClick={() => setBp(b)}
                  className={cn(
                    "flex-1 py-1.5 rounded-lg text-[10px] font-bold transition-colors",
                    bp === b ? "bg-card shadow-sm text-digi" : "text-muted-foreground",
                  )}>
                  {BP_LABEL[b]}
                  {b !== "base" && overrides[b] && <span className="text-digi"> ●</span>}
                </button>
              ))}
            </div>
            {bp !== "base" && (
              <p className="text-[10px] text-muted-foreground bg-muted/50 rounded-lg p-2 leading-4">
                تغییرات این حالت فقط در {BP_LABEL[bp]} اعمال می‌شود و بر دسکتاپ اثر ندارد
              </p>
            )}

            <StyleGroup title="تایپوگرافی">
              <StyleRow label="اندازه فونت">
                <Input dir="ltr" placeholder="16px" value={activeStyle.fontSize || ""} onChange={(e) => p.onStyle({ fontSize: e.target.value }, bp)} className="h-8 text-[11px]" />
              </StyleRow>
              <StyleRow label="ضخامت">
                <Select value={activeStyle.fontWeight || ""} onValueChange={(v) => p.onStyle({ fontWeight: v }, bp)}>
                  <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="معمولی" /></SelectTrigger>
                  <SelectContent>
                    {[["300", "نازک"], ["400", "معمولی"], ["500", "متوسط"], ["600", "نیم‌ضخیم"], ["700", "ضخیم"], ["800", "خیلی ضخیم"], ["900", "سیاه"]].map(([v, l]) => (
                      <SelectItem key={v} value={v}>{l} ({v})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </StyleRow>
              <StyleRow label="رنگ متن">
                <ColorInput value={activeStyle.color || ""} onChange={(v) => p.onStyle({ color: v }, bp)} />
              </StyleRow>
              <StyleRow label="ترازبندی">
                <Select value={activeStyle.textAlign || ""} onValueChange={(v) => p.onStyle({ textAlign: v as any }, bp)}>
                  <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="پیش‌فرض" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="right">راست</SelectItem><SelectItem value="center">وسط</SelectItem>
                    <SelectItem value="left">چپ</SelectItem><SelectItem value="justify">متن‌بسته</SelectItem>
                  </SelectContent>
                </Select>
              </StyleRow>
            </StyleGroup>

            <StyleGroup title="پس‌زمینه">
              <StyleRow label="نوع">
                <Select value={activeStyle.bgType || "none"} onValueChange={(v) => p.onStyle({ bgType: v as any }, bp)}>
                  <SelectTrigger className="h-8 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">هیچ</SelectItem><SelectItem value="color">رنگ</SelectItem>
                    <SelectItem value="gradient">گرادیان</SelectItem><SelectItem value="image">تصویر</SelectItem>
                  </SelectContent>
                </Select>
              </StyleRow>
              {activeStyle.bgType === "color" && (
                <StyleRow label="رنگ">
                  <ColorInput value={activeStyle.bgColor || ""} onChange={(v) => p.onStyle({ bgColor: v }, bp)} />
                </StyleRow>
              )}
              {activeStyle.bgType === "gradient" && (
                <>
                  <StyleRow label="گرادیان آماده">
                    <Select value="" onValueChange={(v) => v && p.onStyle({ bgGradient: v }, bp)}>
                      <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="انتخاب…" /></SelectTrigger>
                      <SelectContent>
                        {GRADIENT_PRESETS.map((g) => <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </StyleRow>
                  <StyleRow label="CSS گرادیان">
                    <Input dir="ltr" placeholder="linear-gradient(…)" value={activeStyle.bgGradient || ""} onChange={(e) => p.onStyle({ bgGradient: e.target.value }, bp)} className="h-8 text-[11px]" />
                  </StyleRow>
                </>
              )}
              {activeStyle.bgType === "image" && (
                <>
                  <StyleRow label="تصویر">
                    <MediaInput value={activeStyle.bgImage || ""} onChange={(v) => p.onStyle({ bgImage: v }, bp)} />
                  </StyleRow>
                  <StyleRow label={`تیرگی روکش: ${Math.round((activeStyle.bgOverlay || 0) * 100)}٪`}>
                    <input type="range" min={0} max={90} step={5} value={Math.round((activeStyle.bgOverlay || 0) * 100)}
                      onChange={(e) => p.onStyle({ bgOverlay: Number(e.target.value) / 100 }, bp)}
                      className="w-full accent-rose-500" />
                  </StyleRow>
                </>
              )}
            </StyleGroup>

            <StyleGroup title="جعبه و فاصله">
              <StyleRow label="فاصله داخلی">
                <Input dir="ltr" placeholder="24px" value={activeStyle.padding || ""} onChange={(e) => p.onStyle({ padding: e.target.value }, bp)} className="h-8 text-[11px]" />
              </StyleRow>
              <StyleRow label="گردی گوشه">
                <Input dir="ltr" placeholder="16px" value={activeStyle.radius || ""} onChange={(e) => p.onStyle({ radius: e.target.value }, bp)} className="h-8 text-[11px]" />
              </StyleRow>
              <StyleRow label="سایه">
                <Select value={activeStyle.shadow || "none"} onValueChange={(v) => p.onStyle({ shadow: v as any }, bp)}>
                  <SelectTrigger className="h-8 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون</SelectItem><SelectItem value="sm">ملایم</SelectItem>
                    <SelectItem value="md">متوسط</SelectItem><SelectItem value="lg">پررنگ</SelectItem><SelectItem value="xl">خیلی پررنگ</SelectItem>
                  </SelectContent>
                </Select>
              </StyleRow>
              <StyleRow label="حداقل ارتفاع">
                <Input dir="ltr" placeholder="220px" value={activeStyle.minHeight || ""} onChange={(e) => p.onStyle({ minHeight: e.target.value }, bp)} className="h-8 text-[11px]" />
              </StyleRow>
            </StyleGroup>

            <StyleGroup title="انیمیشن ورود">
              <StyleRow label="نوع">
                <Select value={activeStyle.animation || "none"} onValueChange={(v) => p.onStyle({ animation: v as any }, bp)}>
                  <SelectTrigger className="h-8 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون</SelectItem><SelectItem value="fade-up">محوشونده به بالا</SelectItem>
                    <SelectItem value="fade">محوشونده</SelectItem><SelectItem value="zoom">بزرگ‌نمایی</SelectItem>
                    <SelectItem value="slide-right">ورود از راست</SelectItem><SelectItem value="slide-left">ورود از چپ</SelectItem>
                  </SelectContent>
                </Select>
              </StyleRow>
              <StyleRow label="تأخیر (ثانیه)">
                <Input dir="ltr" placeholder="0.2" value={activeStyle.animationDelay || ""} onChange={(e) => p.onStyle({ animationDelay: e.target.value }, bp)} className="h-8 text-[11px]" />
              </StyleRow>
            </StyleGroup>
          </>
        )}

        {/* ================= پیشرفته ================= */}
        {tab === "advanced" && (
          <>
            <FieldCard label="نام دلخواه (فقط برای ادمین)">
              <Input value={node.name || ""} onChange={(e) => p.onMeta({ name: e.target.value } as any)} className="h-8 text-[11px]" placeholder="مثلاً: بنر کمپین نوروز" />
            </FieldCard>
            {node.hidden !== undefined && (
              <FieldCard label="وضعیت نمایش">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-muted-foreground">{node.hidden ? "مخفی از سایت" : "در حال نمایش"}</span>
                  <Switch checked={!node.hidden} onCheckedChange={(v) => p.onMeta({ hidden: !v } as any)} />
                </div>
              </FieldCard>
            )}
            {isWidget && (
              <>
                <FieldCard label="کلاس CSS اضافه">
                  <Input dir="ltr" value={sel.node.customClass || ""} onChange={(e) => p.onMeta({ customClass: e.target.value } as any)} className="h-8 text-[11px]" placeholder="my-class" />
                </FieldCard>
                <FieldCard label="شناسه لنگر (anchor)" hint="برای لینک #بخش از منوها">
                  <Input dir="ltr" value={sel.node.anchor || ""} onChange={(e) => p.onMeta({ anchor: e.target.value } as any)} className="h-8 text-[11px]" placeholder="about-section" />
                </FieldCard>
              </>
            )}
            {sel.kind === "column" && (
              <FieldCard label="عرض ستون (از ۱۲)">
                <Select value={String(sel.node.span)} onValueChange={(v) => p.onColumnSpan(Number(v))}>
                  <SelectTrigger className="h-8 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {[3, 4, 6, 8, 9, 12].map((n) => (
                      <SelectItem key={n} value={String(n)}>{n === 12 ? "تمام‌عرض" : `${n}/12`}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FieldCard>
            )}
            {sel.kind === "section" && (
              <FieldCard label="عرض محتوا">
                <Select value={sel.node.width || "boxed"} onValueChange={(v) => p.onSectionWidth(v as any, sel.kind === "section" ? sel.node.boxedMax || "1320px" : "1320px")}>
                  <SelectTrigger className="h-8 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="boxed">جعبه‌ای (۱۳۲۰px)</SelectItem>
                    <SelectItem value="full">تمام‌عرض</SelectItem>
                  </SelectContent>
                </Select>
              </FieldCard>
            )}
          </>
        )}
      </div>
    </aside>
  );
}

/* ================================================================
   اجزای ریز
   ================================================================ */
function TabBtn({ active, onClick, icon: Icon, label }: { active: boolean; onClick: () => void; icon: React.ComponentType<{ className?: string }>; label: string }) {
  return (
    <button onClick={onClick}
      className={cn(
        "flex-1 flex items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-bold transition-colors",
        active ? "bg-card shadow-sm text-digi" : "text-muted-foreground hover:text-foreground",
      )}>
      <Icon className="w-3.5 h-3.5" />{label}
    </button>
  );
}

export function FieldCard({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border/70 bg-card p-3">
      <div className="text-[11px] font-bold mb-2">{label}</div>
      {children}
      {hint && <div className="text-[10px] text-muted-foreground mt-1.5 leading-4">{hint}</div>}
    </div>
  );
}

function StyleGroup({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-xl border border-border/70 bg-card">
      <button onClick={() => setOpen(!open)} className="w-full flex items-center justify-between px-3 py-2.5">
        <span className="text-[11px] font-bold">{title}</span>
        {open ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronLeft className="w-3.5 h-3.5 text-muted-foreground" />}
      </button>
      {open && <div className="px-3 pb-3 flex flex-col gap-2.5">{children}</div>}
    </div>
  );
}

function StyleRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-[10px] text-muted-foreground w-20 shrink-0">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

function ColorInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1.5">
      <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : "#e11d48"}
        onChange={(e) => onChange(e.target.value)} className="w-8 h-8 rounded-lg border border-border cursor-pointer p-0.5" />
      <Input dir="ltr" placeholder="#e11d48 یا var(--fg)" value={value} onChange={(e) => onChange(e.target.value)} className="h-8 text-[11px]" />
    </div>
  );
}

function MediaInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex items-center gap-1.5">
      {value && <img src={value} alt="" className="w-8 h-8 rounded-lg object-cover border border-border" />}
      <Input dir="ltr" readOnly value={value || "— انتخاب نشده —"} className="h-8 text-[10px] flex-1" />
      <button onClick={() => setOpen(true)} className="text-[10px] font-bold text-digi hover:underline shrink-0">انتخاب</button>
      <MediaPickerDialog open={open} onOpenChange={setOpen} onSelect={(url) => { onChange(url); setOpen(false); }} />
    </div>
  );
}

/* ================================================================
   رندر فیلدهای شِما
   ================================================================ */
export function FieldRenderer({
  field, value, ctx, onChange,
}: { field: SettingField; value: any; ctx: BuilderCtx; onChange: (v: any) => void }) {
  switch (field.type) {
    case "text":
      return <Input value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="h-8 text-[11px]" />;
    case "textarea":
      return <Textarea value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="text-[11px] min-h-16" />;
    case "number":
      return <Input type="number" dir="ltr" value={value ?? ""} onChange={(e) => onChange(Number(e.target.value))} className="h-8 text-[11px]" />;
    case "color":
      return <ColorInput value={value || ""} onChange={onChange} />;
    case "datetime":
      return <Input type="datetime-local" dir="ltr" value={value ?? ""} onChange={(e) => onChange(e.target.value)} className="h-8 text-[11px]" />;
    case "switch":
      return <Switch checked={!!value} onCheckedChange={onChange} />;
    case "media":
      return <MediaInput value={value || ""} onChange={onChange} />;
    case "rich":
      return <RichEditor value={value || ""} onChange={onChange} minHeight={200} />;
    case "select":
      return (
        <Select value={String(value ?? "")} onValueChange={onChange}>
          <SelectTrigger className="h-8 text-[11px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            {field.options.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
          </SelectContent>
        </Select>
      );
    case "link":
      return <LinkField value={value} ctx={ctx} onChange={onChange} />;
    case "repeater":
      return <RepeaterField field={field} value={value} ctx={ctx} onChange={onChange} />;
    default:
      return null;
  }
}

/* ---------- لینک هوشمند ---------- */
function LinkField({ value, ctx, onChange }: { value: SmartLink | null | undefined; ctx: BuilderCtx; onChange: (v: SmartLink) => void }) {
  const v: SmartLink = value && value.kind ? value : { kind: "none" };
  const kinds: { value: SmartLink["kind"]; label: string }[] = [
    { value: "none", label: "بدون لینک" },
    { value: "category", label: "دسته‌بندی" },
    { value: "product", label: "محصول" },
    { value: "post", label: "مقاله" },
    { value: "page", label: "صفحه سفارشی" },
    { value: "search", label: "جستجو" },
    { value: "url", label: "لینک خارجی" },
  ];
  return (
    <div className="flex flex-col gap-2">
      <Select value={v.kind} onValueChange={(k) => onChange({ kind: k as SmartLink["kind"], target: k === "none" ? undefined : "" })}>
        <SelectTrigger className="h-8 text-[11px]"><SelectValue /></SelectTrigger>
        <SelectContent>
          {kinds.map((k) => <SelectItem key={k.value} value={k.value}>{k.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {v.kind === "category" && (
        <Select value={v.target || ""} onValueChange={(t) => onChange({ kind: "category", target: t })}>
          <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="انتخاب دسته…" /></SelectTrigger>
          <SelectContent>
            {ctx.categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {v.kind === "product" && (
        <Select value={v.target || ""} onValueChange={(t) => onChange({ kind: "product", target: t })}>
          <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="انتخاب محصول…" /></SelectTrigger>
          <SelectContent>
            {ctx.all.slice(0, 60).map((pr) => <SelectItem key={pr.id} value={pr.id}>{pr.title.slice(0, 40)}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {v.kind === "post" && (
        <Select value={v.target || ""} onValueChange={(t) => onChange({ kind: "post", target: t })}>
          <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="انتخاب مقاله…" /></SelectTrigger>
          <SelectContent>
            {ctx.posts.map((po) => <SelectItem key={po.id} value={po.slug}>{po.title.slice(0, 40)}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {v.kind === "page" && (
        <Select value={v.target || ""} onValueChange={(t) => onChange({ kind: "page", target: t })}>
          <SelectTrigger className="h-8 text-[11px]"><SelectValue placeholder="انتخاب صفحه…" /></SelectTrigger>
          <SelectContent>
            {(ctx.pages || []).map((pg) => <SelectItem key={pg.slug} value={pg.slug}>{pg.title}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      {(v.kind === "search" || v.kind === "url") && (
        <Input dir={v.kind === "url" ? "ltr" : "rtl"} placeholder={v.kind === "search" ? "عبارت جستجو" : "https://…"}
          value={v.target || ""} onChange={(e) => onChange({ kind: v.kind, target: e.target.value })} className="h-8 text-[11px]" />
      )}
    </div>
  );
}

/* ---------- تکرارشونده ---------- */
function RepeaterField({
  field, value, ctx, onChange,
}: { field: Extract<SettingField, { type: "repeater" }>; value: any[]; ctx: BuilderCtx; onChange: (v: any[]) => void }) {
  const list: any[] = Array.isArray(value) ? value : [];
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const update = (i: number, patch: Record<string, any>) =>
    onChange(list.map((it, x) => (x === i ? { ...it, ...patch } : it)));
  const move = (i: number, dir: 1 | -1) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
    setOpenIdx(j);
  };

  return (
    <div className="flex flex-col gap-1.5">
      {list.map((item, i) => (
        <div key={i} className="rounded-lg border border-border/60 overflow-hidden">
          <div className="flex items-center gap-1 bg-muted/50 px-2 py-1.5">
            <GripVertical className="w-3 h-3 text-muted-foreground/60" />
            <button className="text-[10px] font-bold flex-1 text-right truncate" onClick={() => setOpenIdx(openIdx === i ? null : i)}>
              {field.itemLabel} {i + 1} — {String(item.title || item.name || item.q || item.text || item.label || "").slice(0, 18) || "…"}
            </button>
            <button className="text-muted-foreground hover:text-foreground" onClick={() => move(i, -1)} title="بالا">↑</button>
            <button className="text-muted-foreground hover:text-foreground" onClick={() => move(i, 1)} title="پایین">↓</button>
            <button className="text-rose-500/80 hover:text-rose-500" onClick={() => onChange(list.filter((_, x) => x !== i))} title="حذف">
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
          {openIdx === i && (
            <div className="p-2 flex flex-col gap-2">
              {field.itemSchema.map((sf) => (
                <div key={sf.key}>
                  <div className="text-[10px] text-muted-foreground mb-1">{sf.label}</div>
                  <FieldRenderer field={sf} value={item[sf.key]} ctx={ctx} onChange={(v) => update(i, { [sf.key]: v })} />
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
      <button
        disabled={!!field.maxItems && list.length >= field.maxItems}
        onClick={() => { onChange([...list, { ...field.addDefaults }]); setOpenIdx(list.length); }}
        className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-dashed border-digi/50 text-digi text-[11px] font-bold hover:bg-digi/5 disabled:opacity-40 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" />افزودن {field.itemLabel}
      </button>
    </div>
  );
}
