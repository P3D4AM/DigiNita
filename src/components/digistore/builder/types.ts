/* ================================================================
   صفحه‌ساز v2 — انواع سند سلسله‌مراتبی (المنتورگونه)
   ساختار: PageDoc → Section[] → Column[] → Widget[]
   هر نود استایل مستقل + اورراید ریسپانسیو (تبلت/موبایل) دارد.
   ================================================================ */

/** شناسه یکتای نود */
export function nodeId(prefix = "n"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/* ---------- استایل ---------- */
export type BgType = "none" | "color" | "gradient" | "image";
export type ShadowLevel = "none" | "sm" | "md" | "lg" | "xl";
export type Animate = "none" | "fade-up" | "fade" | "zoom" | "slide-right" | "slide-left";

export interface NodeStyle {
  /* تایپوگرافی */
  fontSize?: string;   // "16px" | "1.25rem"
  fontWeight?: string; // "400".."900"
  color?: string;      // "#e11d48" | "var(--foreground)"
  textAlign?: "right" | "center" | "left" | "justify";
  lineHeight?: string; // "1.6"
  /* پس‌زمینه */
  bgType?: BgType;
  bgColor?: string;
  bgGradient?: string; // "linear-gradient(135deg, #f43f5e, #f97316)"
  bgImage?: string;    // "/uploads/x.jpg"
  bgOverlay?: number;  // 0..0.9 تیرگی روی تصویر
  /* جعبه */
  padding?: string;    // "24px" | "16px 24px"
  margin?: string;
  radius?: string;     // "16px"
  borderWidth?: string;
  borderColor?: string;
  borderStyle?: "solid" | "dashed" | "dotted";
  shadow?: ShadowLevel;
  /* چیدمان */
  minHeight?: string;  // "220px"
  maxWidth?: string;   // "1200px" (برای سکشن)
  /* انیمیشن ورود */
  animation?: Animate;
  animationDelay?: string; // "0.2s"
}

/** اورراید ریسپانسیو — فقط فیلدهای تغییر یافته */
export interface StyleOverrides {
  tablet?: Partial<NodeStyle>; // ≤ 1024px
  mobile?: Partial<NodeStyle>; // ≤ 640px
}

/* ---------- لینک هوشمند ---------- */
export type LinkKind = "none" | "category" | "product" | "post" | "page" | "search" | "url";
export interface SmartLink {
  kind: LinkKind;
  /** شناسه دسته/محصول، اسلاگ مقاله/صفحه، عبارت جستجو یا URL کامل */
  target?: string;
}
export const NO_LINK: SmartLink = { kind: "none" };

export function linkHref(l?: SmartLink | null): string | null {
  if (!l || l.kind === "none" || !l.target) return null;
  switch (l.kind) {
    case "category": return `/category/${encodeURIComponent(l.target)}`;
    case "product": return `/product/${encodeURIComponent(l.target)}`;
    case "post": return `/post/${encodeURIComponent(l.target)}`;
    case "page": return `/p/${encodeURIComponent(l.target)}`;
    case "search": return `/search?q=${encodeURIComponent(l.target)}`;
    case "url": return l.target;
    default: return null;
  }
}

/* ---------- ویجت ---------- */
export interface WidgetNode {
  id: string;
  type: string;
  props: Record<string, any>;
  style: NodeStyle;
  overrides?: StyleOverrides;
  hidden?: boolean;
  name?: string;        // نام دلخواه ادمین
  customClass?: string; // کلاس CSS اضافه
  anchor?: string;      // id برای لینک #anchor
}

/* ---------- ستون ---------- */
export interface ColumnNode {
  id: string;
  /** گرید ۱۲ستونی: 3 | 4 | 6 | 8 | 12 … */
  span: number; // 1..12
  widgets: WidgetNode[];
  style: NodeStyle;
  overrides?: StyleOverrides;
  /* متای نمایش (پنل پیشرفته) — مانند ویجت/سکشن */
  hidden?: boolean;
  name?: string;
}

/* ---------- سکشن ---------- */
export interface SectionNode {
  id: string;
  columns: ColumnNode[];
  style: NodeStyle;
  overrides?: StyleOverrides;
  /** عرض محتوای سکشن (full = تمام‌عرض) */
  width?: "full" | "boxed";
  boxedMax?: string; // "1200px"
  hidden?: boolean;
  name?: string;
}

/* ---------- سند صفحه ---------- */
export interface PageDoc {
  version: 2;
  sections: SectionNode[];
}

/* ================================================================
   شِمای تنظیمات (برای Inspector داینامیک)
   ================================================================ */
export type FieldType =
  | "text" | "textarea" | "number" | "color" | "switch" | "datetime" | "icon" | "media" | "rich" | "link"
  | "select";

export interface BaseField {
  key: string;
  label: string;
  hint?: string;
}
export interface TextField extends BaseField { type: "text" | "textarea" | "number" | "color" | "datetime" | "icon" | "media" | "rich" }
export interface SwitchField extends BaseField { type: "switch" }
export interface SelectField extends BaseField {
  type: "select";
  options: { value: string; label: string }[];
}
export interface LinkFieldDef extends BaseField { type: "link" }
export interface RepeaterField extends BaseField {
  type: "repeater";
  itemLabel: string;
  itemSchema: SettingField[];
  /** مقادیر پیش‌فرض آیتم جدید */
  addDefaults: Record<string, any>;
  maxItems?: number;
}
export type SettingField = TextField | SwitchField | SelectField | LinkFieldDef | RepeaterField;

/* ---------- متادیتای ویجت ---------- */
export type WidgetCategory = "basic" | "shop" | "content" | "layout" | "dynamic";

export interface WidgetMeta {
  type: string;
  title: string;
  description: string;
  icon: string; // نام آیکن — از ICONS نقشه می‌شود
  accent: string; // کلاس رنگی نشان
  category: WidgetCategory;
  defaults: { props: Record<string, any>; style: NodeStyle };
  schema: SettingField[];
}

/* ---------- بافت داده مشترک (سایت + بوم ادمین) ---------- */
import type { Category, Product, SellerInfo } from "@/lib/types";

/** مقاله سبک برای ویجت‌های محتوایی */
export interface BuilderPost {
  id: string;
  title: string;
  slug: string;
  subtitle?: string | null;
  excerpt?: string | null;
  coverImage?: string | null;
  categoryTitle?: string | null;
  publishedAt?: string | null;
  readingTime?: number | null;
}

export interface BuilderCtx {
  categories: Category[];
  amazing: Product[];
  bestSellers: Product[];
  mostViewed: Product[];
  newest: Product[];
  all: Product[];
  posts: BuilderPost[];
  sellers: SellerInfo[];
  pages?: { slug: string; title: string }[];
  loading?: boolean;
}

export const EMPTY_CTX: BuilderCtx = {
  categories: [], amazing: [], bestSellers: [], mostViewed: [], newest: [],
  all: [], posts: [], sellers: [],
};

/* ---------- هسته‌های پویا (قالب صفحات سیستمی) ----------
   هر صفحه سیستمی (محصول/دسته/مجله/مقاله/فروشنده) محتوای اصلی خود را
   به شکل نودهای React از سرور می‌گیرد؛ ویجت‌های «هسته» همان محتوا را
   در جای خود رندر می‌کنند. در حالت ویرایش (بدون داده) placeholder است. */
export interface DynamicCtx {
  product?: {
    hero?: ReactNode;    /* گالری + اطلاعات + جعبه خرید */
    tabs?: ReactNode;    /* نقد و بررسی/مشخصات/دیدگاه/پرسش/نظرسنجی */
    related?: ReactNode; /* کالاهای مشابه */
  };
  category?: {
    listing?: ReactNode; /* هدر دسته + گرید محصولات و فیلترها */
  };
  blog?: {
    listing?: ReactNode; /* فهرست مجله با فیلترها */
  };
  post?: {
    content?: ReactNode;  /* بدنه مقاله + قوت/ضعف + برچسب */
    comments?: ReactNode; /* دیدگاه‌های مقاله */
    related?: ReactNode;  /* ستون مطالب مرتبط */
  };
  seller?: {
    profile?: ReactNode;  /* بنر فروشنده + آمار */
    products?: ReactNode; /* گرید کالاهای فروشنده */
  };
}
export const EMPTY_DYNAMIC: DynamicCtx = {};

/* ---------- کارخانه‌های ساخت ---------- */
import type { ReactNode } from "react";

export function makeWidget(type: string, props: Record<string, any>, style: NodeStyle = {}): WidgetNode {
  return { id: nodeId("w"), type, props, style };
}
export function makeColumn(span: number, widgets: WidgetNode[] = []): ColumnNode {
  return { id: nodeId("c"), span, widgets, style: {} };
}
export function makeSection(columns: ColumnNode[], style: NodeStyle = {}): SectionNode {
  return { id: nodeId("s"), columns, style, width: "boxed", boxedMax: "1320px" };
}
export function makeDoc(sections: SectionNode[]): PageDoc {
  return { version: 2, sections };
}
