/* ================================================================
   صفحه‌ساز v2 — موتور استایل
   CSS با CSS-Variables + Container Query (نه Media Query):
   • بوم ادمین عرض واقعی دستگاه را شبیه‌سازی می‌کند (۳۹۰/۸۳۴/عریض)
     و چون هر نود container خودش است، ریسپانسیو «دقیقاً» مثل سایت عمل می‌کند
   • هر نود = پوسته .bw-{id} (container-type) + بدنه .bn-{id} (استایل‌دار)
   بریک‌پوینت‌ها: تبلت ≤ 1024px، موبایل ≤ 640px
   ================================================================ */
import type { NodeStyle, PageDoc, SectionNode, ColumnNode, WidgetNode } from "./types";

export const BP_TABLET = 1024;
export const BP_MOBILE = 640;

const SHADOWS: Record<string, string> = {
  none: "none",
  sm: "0 1px 3px rgba(0,0,0,.08)",
  md: "0 4px 10px rgba(0,0,0,.10)",
  lg: "0 10px 26px rgba(0,0,0,.14)",
  xl: "0 18px 44px rgba(0,0,0,.18)",
};

function bgValue(s: NodeStyle): string {
  switch (s.bgType) {
    case "color":
      return s.bgColor || "transparent";
    default:
      return "transparent";
  }
}
function bgImageValue(s: NodeStyle): string {
  switch (s.bgType) {
    case "gradient":
      return s.bgGradient || "none";
    case "image": {
      const overlay =
        s.bgOverlay && s.bgOverlay > 0
          ? `linear-gradient(to left, rgba(0,0,0,${s.bgOverlay}), rgba(0,0,0,${s.bgOverlay})), `
          : "";
      return `${overlay}url("${s.bgImage || ""}")`;
    }
    default:
      return "none";
  }
}

/** قواعد پایه‌ی یک NodeStyle → رشته CSS (بدون انتخابگر) */
function rulesOf(s: NodeStyle): string {
  const r: string[] = [];
  if (s.fontSize) r.push(`font-size:${s.fontSize}`);
  if (s.fontWeight) r.push(`font-weight:${s.fontWeight}`);
  if (s.color) r.push(`color:${s.color}`);
  if (s.textAlign) r.push(`text-align:${s.textAlign}`);
  if (s.lineHeight) r.push(`line-height:${s.lineHeight}`);
  if (s.bgType && s.bgType !== "none") {
    r.push(`background-color:${bgValue(s)}`);
    const img = bgImageValue(s);
    if (img !== "none") {
      r.push(`background-image:${img}`);
      if (s.bgType === "image") r.push(`background-size:cover`, `background-position:center`);
    }
  }
  if (s.padding) r.push(`padding:${s.padding}`);
  if (s.margin) r.push(`margin:${s.margin}`);
  if (s.radius) r.push(`border-radius:${s.radius}`);
  if (s.borderWidth) r.push(`border:${s.borderWidth} ${s.borderStyle || "solid"} ${s.borderColor || "var(--border)"}`);
  if (s.shadow && s.shadow !== "none") r.push(`box-shadow:${SHADOWS[s.shadow] || SHADOWS.md}`);
  if (s.minHeight) r.push(`min-height:${s.minHeight}`);
  if (s.maxWidth) r.push(`max-width:${s.maxWidth}`);
  return r.join(";");
}

/* برای حذف استایل‌ها هنگام اورراید، مقدار پیش‌فرض هر فیلد */
const RESET: Record<string, string> = {
  fontSize: "inherit", fontWeight: "inherit", color: "inherit", textAlign: "inherit",
  lineHeight: "inherit", padding: "", margin: "", radius: "", borderWidth: "", shadow: "none",
  minHeight: "", maxWidth: "",
};

function resetRules(changed: string[]): string {
  return changed.map((k) => `${CSS_PROP[k] || k}:${RESET[k] ?? "initial"}`).join(";");
}

const CSS_PROP: Record<string, string> = {
  fontSize: "font-size", fontWeight: "font-weight", color: "color", textAlign: "text-align",
  lineHeight: "line-height", padding: "padding", margin: "margin", radius: "border-radius",
  borderWidth: "border", shadow: "box-shadow", minHeight: "min-height", maxWidth: "max-width",
  bgColor: "background-color", bgGradient: "background-image", bgImage: "background-image",
  bgOverlay: "background-image", bgType: "background-color",
};

/** CSS کامل یک نود (پوسته container + بدنه + اوررایدها) */
export function nodeCss(wrapCls: string, nodeCls: string, style: NodeStyle, ov?: { tablet?: Partial<NodeStyle>; mobile?: Partial<NodeStyle> }): string {
  const base = rulesOf(style);
  let css = `.${wrapCls}{container-type:inline-size;container-name:${wrapCls}}`;
  if (base) css += `.${nodeCls}{${base}}`;

  const tablet = ov?.tablet;
  if (tablet && Object.keys(tablet).length) {
    const keys = Object.keys(tablet);
    const rules = rulesOf(tablet as NodeStyle);
    const resets = resetRules(keys);
    css += `@container (max-width:${BP_TABLET}px){.${wrapCls} .${nodeCls}{${resets};${rules}}}`;
  }
  const mobile = ov?.mobile;
  if (mobile && Object.keys(mobile).length) {
    const keys = Object.keys(mobile);
    const rules = rulesOf(mobile as NodeStyle);
    const resets = resetRules(keys);
    css += `@container (max-width:${BP_MOBILE}px){.${wrapCls} .${nodeCls}{${resets};${rules}}}`;
  }
  return css;
}

/** استایل inline برای فیلدهایی که بدون کلاس هم لازم‌اند (anchor و …) */
export function wrapperAttrs(node: { id: string; customClass?: string; anchor?: string }) {
  return {
    "data-node": node.id,
    id: node.anchor || undefined,
    className: node.customClass || undefined,
  };
}

/* ---------- استایل کل سند ---------- */
export function docCss(doc: PageDoc): string {
  const parts: string[] = [];
  const section = (s: SectionNode) => {
    parts.push(nodeCss(`bw-${s.id}`, `bn-${s.id}`, s.style, s.overrides));
    /* گرید ستون‌ها — عرض هر ستون از سهم ۱۲گریدی؛ wrap برای ریسپانسیو */
    parts.push(`.bw-${s.id} .bcols-${s.id}{display:flex;gap:16px;align-items:stretch;width:100%;flex-wrap:wrap}`);
    const total = s.columns.reduce((a, c) => a + c.span, 0) || 12;
    for (const c of s.columns) {
      const pct = Math.min(100, (c.span / total) * 100);
      parts.push(`.bw-${s.id} .bcol-${c.id}{flex:0 0 ${pct}%;max-width:${pct}%}`);
      parts.push(nodeCss(`bw-${c.id}`, `bn-${c.id}`, c.style, c.overrides));
    }
    /* ریسپانسیو: تبلت دو ستون در ردیف، موبایل زیر هم */
    const colSel = s.columns.map((c) => `.bw-${s.id} .bcol-${c.id}`).join(",");
    if (colSel) {
      parts.push(
        `@container (max-width:${BP_TABLET}px){${colSel}{flex:0 0 calc(50% - 8px)!important;max-width:calc(50% - 8px)!important}}` +
        `@container (max-width:${BP_MOBILE}px){.bw-${s.id} .bcols-${s.id}{flex-direction:column;gap:12px}${colSel}{flex:none!important;width:100%!important;max-width:100%!important}}`,
      );
    }
    for (const c of s.columns) for (const w of c.widgets) widget(w);
  };
  const widget = (w: WidgetNode) => parts.push(nodeCss(`bw-${w.id}`, `bn-${w.id}`, w.style, w.overrides));
  doc.sections.forEach(section);
  return parts.join("");
}
