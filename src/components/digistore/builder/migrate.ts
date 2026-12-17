/* ================================================================
   صفحه‌ساز v2 — مهاجرت خودکار چیدمان‌های قدیمی (v1)
   آرایه تخت بلوک‌ها [{ id, type, visible, props }] → سند سلسله‌مراتبی v2
   هر بلوک v1 = یک سکشن تک‌ستونه با یک ویجت متناظر.
   مهاجرت «بدون دخالت کاربر» است: خانه قدیمی همان‌طور که بود رندر می‌شود
   و با اولین ذخیره از سمت ادمین به v2 تبدیل و ذخیره می‌گردد.
   ================================================================ */
import type { PageDoc, SectionNode, WidgetNode } from "./types";

/** ساخت ستون/سکشن با شناسه قطعی — برای مهاجرت (سرور و کلاینت باید ID یکسان بسازند تا hydration نشکند) */
function detColumn(i: number, widgets: WidgetNode[]): SectionNode["columns"][number] {
  return { id: `c-mig-${i}`, span: 12, widgets, style: {} };
}
function detSection(i: number, widgets: WidgetNode[]): SectionNode {
  return { id: `s-mig-${i}`, columns: [detColumn(i, widgets)], style: {}, width: "boxed", boxedMax: "1320px" };
}

/** تشخیص نسخه — v2 سندِ شیءگراست، v1 آرایه است */
export function isV2Doc(blocks: unknown): blocks is PageDoc {
  return (
    !!blocks &&
    typeof blocks === "object" &&
    !Array.isArray(blocks) &&
    (blocks as any).version === 2 &&
    Array.isArray((blocks as any).sections)
  );
}

/** نگاشت نام بلوک v1 → نوع ویجت v2 */
const V1_TO_WIDGET: Record<string, string> = {
  "hero-slider": "hero-slider",
  countdown: "countdown",
  "amazing-offers": "amazing-offers",
  "product-carousel": "product-carousel",
  "category-circles": "category-circles",
  "banner-duo": "banner-duo",
  "cta-strip": "cta",
  "gamify-banner": "game-banner",
  "service-strip": "services-bar",
  "blog-teaser": "magazine-teaser",
  "rich-text": "rich-text",
  spacer: "spacer",
};

/** props بلوک v1 → props ویجت v2 (بیشتر فیلدها هم‌نام‌اند) */
function mapProps(type: string, props: Record<string, any>): Record<string, any> {
  const p = { ...props };
  switch (type) {
    case "cta":
      /* v1: { title, subtitle, cta, categoryId } → v2: لینک هوشمند */
      return {
        title: p.title, subtitle: p.subtitle,
        ctaText: p.cta || "مشاهده همه",
        link: { kind: p.categoryId ? "category" : "none", target: p.categoryId || undefined },
      };
    case "countdown":
      return {
        title: p.title, subtitle: p.subtitle, ctaText: p.cta || "مشاهده",
        link: { kind: p.categoryId && p.categoryId !== "amazing" ? "category" : "search", target: p.categoryId === "amazing" || !p.categoryId ? "تخفیف" : p.categoryId },
        endsAt: p.endsAt || "",
      };
    case "hero-slider":
      return { slides: p.slides || [] };
    case "banner-duo":
      return { banners: p.banners || [] };
    case "rich-text":
      return { html: p.html || "" };
    case "spacer":
      return { height: p.height || "48px" };
    default:
      return p;
  }
}

/** تبدیل آرایه v1 → سند v2 (شناسه‌های قطعی — سازگار با SSR/hydration) */
export function migrateV1(blocks: any[]): PageDoc {
  const sections: SectionNode[] = [];
  let n = 0;
  for (const b of blocks || []) {
    const wType = V1_TO_WIDGET[b?.type];
    if (!wType) continue; /* بلوک ناشناخته حذف می‌شود */
    const w: WidgetNode = {
      id: `w-mig-${n}-${b.id || wType}`,
      type: wType,
      props: mapProps(wType, b.props || {}),
      style: {},
      hidden: b.visible === false,
    };
    sections.push(detSection(n, [w]));
    n += 1;
  }
  return { version: 2, sections };
}

/** ورودی هرچه باشد (v1/v2/null) → سند v2 معتبر یا null */
export function toV2Doc(blocks: unknown): PageDoc | null {
  if (isV2Doc(blocks)) return blocks;
  if (Array.isArray(blocks) && blocks.length) return migrateV1(blocks);
  return null;
}
