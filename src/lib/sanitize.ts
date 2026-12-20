/* ================================================================
   پاک‌سازی HTML — allowlist سخت‌گیرانه (ضد Stored XSS)
   ----------------------------------------------------------------
   اصول:
   • فقط تگ‌های مجاز متن غنی (p، b، i، ul، li، a، img، table، …)
   • attributeها فقط از لیست مجاز؛ on*، style آزاد، class/id/name حذف
   • href/src فقط http(s)، mailto، tel، مسیر نسبی و data:image امن
   • <script>/<style>/<iframe>/<svg>/<object>/… همراه با محتوایشان حذف
   • کامنت‌ها، CDATA و دستورات پردازشی حذف
   • خروجی idempotent است (پاک‌سازی دوباره، همان نتیجه)
   • بدون وابستگی خارجی — در سرور و کلاینت قابل استفاده
   ================================================================ */

export interface SanitizeHtmlOptions {
  /** اجازه data:image برای تصاویر inline (پیش‌فرض: فقط png/jpeg/gif/webp) */
  allowDataImage?: boolean;
}

const ALLOWED_TAGS = new Set([
  "a", "abbr", "b", "blockquote", "br", "caption", "code", "col", "colgroup",
  "dd", "del", "details", "div", "dl", "dt", "em", "figcaption", "figure",
  "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "ins", "kbd", "li",
  "mark", "ol", "p", "pre", "q", "s", "samp", "small", "span", "strong",
  "sub", "summary", "sup", "table", "tbody", "td", "tfoot", "th", "thead",
  "tr", "u", "ul", "var", "wbr",
]);

/** تگ‌هایی که همراه با «محتوا»یشان حذف می‌شوند */
const DROP_WITH_CONTENT = new Set([
  "script", "style", "iframe", "object", "embed", "applet", "svg", "math",
  "template", "noscript", "noembed", "noframes", "frame", "frameset",
  "textarea", "title", "xmp", "plaintext", "base", "link", "meta", "form",
  "input", "button", "select", "option", "optgroup", "video", "audio", "source",
  "track", "map", "area", "dialog", "slot", "canvas",
]);

const VOID_TAGS = new Set([
  "br", "hr", "img", "col", "wbr", "area", "base", "input", "link", "meta", "source", "track",
]);

const GLOBAL_ATTRS = new Set(["title", "dir", "lang", "align", "style"]);

const TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(["href", "target", "rel"]),
  img: new Set(["src", "alt", "width", "height", "loading"]),
  ol: new Set(["start", "reversed"]),
  li: new Set(["value"]),
  td: new Set(["colspan", "rowspan"]),
  th: new Set(["colspan", "rowspan", "scope"]),
  col: new Set(["span"]),
  colgroup: new Set(["span"]),
  abbr: new Set(["title"]),
  q: new Set(["cite"]),
  blockquote: new Set(["cite"]),
  del: new Set(["cite", "datetime"]),
  ins: new Set(["cite", "datetime"]),
};

/** ویژگی‌های CSS مجاز — فقط قالب‌بندی متن؛ بدون position/url/expression */
const STYLE_PROPS = new Set([
  "color", "background-color", "font-size", "font-weight", "font-style",
  "text-align", "text-decoration", "line-height", "letter-spacing",
  "margin", "margin-left", "margin-right", "margin-top", "margin-bottom",
  "padding", "padding-left", "padding-right", "padding-top", "padding-bottom",
  "border", "border-radius", "max-width", "width", "height",
]);

function escapeText(text: string): string {
  return text
    .replace(/&(?!(#[0-9]+|#[xX][0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]{1,31});)/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttrValue(text: string): string {
  return escapeText(text).replace(/"/g, "&quot;");
}

function safeUrl(raw: string, opts: SanitizeHtmlOptions): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().replace(/[\u0000-\u001F\u007F\\]/g, "");
  if (!value || value.length > 2000) return null;

  /* لنگر داخلی */
  if (value.startsWith("#")) return /^#[^\s<>]*$/.test(value) ? value : null;

  /* protocol-relative — میزبان ناشناخته */
  if (value.startsWith("//")) return null;

  /* تصویر inline امن */
  if (opts.allowDataImage) {
    if (/^data:image\/(png|jpe?g|gif|webp);base64,[a-zA-Z0-9+/=\s]+$/.test(value)) return value;
  }

  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) {
    const scheme = value.slice(0, value.indexOf(":")).toLowerCase();
    if (!["http", "https", "mailto", "tel"].includes(scheme)) return null;
    try {
      const parsed = new URL(value);
      if (!["http:", "https:", "mailto:", "tel:"].includes(parsed.protocol)) return null;
      if (parsed.username || parsed.password) return null; /* creds در URL ممنوع */
      return value;
    } catch {
      return null;
    }
  }

  /* مسیر نسبی (تصاویر /uploads/…، لینک‌های داخلی) */
  if (value.startsWith("/") || value.startsWith("./") || value.startsWith("../")) {
    if (/[\s<>"']/.test(value)) return null;
    return value;
  }
  return null;
}

function sanitizeStyle(raw: string | null): string {
  if (!raw) return "";
  const parts = raw.split(/;|!important/gi);
  const out: string[] = [];
  for (const part of parts) {
    const idx = part.indexOf(":");
    if (idx === -1) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const value = part.slice(idx + 1).trim();
    if (!STYLE_PROPS.has(prop) || !value) continue;
    if (/url\s*\(|expression\s*\(|javascript:|@import|behavior|\\/i.test(value)) continue;
    if (!/^[-a-zA-Z0-9#%.,()\s]+$/.test(value)) continue;
    out.push(`${prop}: ${value}`);
  }
  return out.join("; ");
}

function sanitizeAttributes(tag: string, attrs: ParsedAttr[], opts: SanitizeHtmlOptions): string {
  const allowed = new Set([...GLOBAL_ATTRS, ...(TAG_ATTRS[tag] || [])]);
  const out: string[] = [];
  let addedRel = false;

  for (const attr of attrs) {
    const name = attr.name.toLowerCase();
    if (!allowed.has(name)) continue;
    if (name === "style") {
      const style = sanitizeStyle(attr.value);
      if (style) out.push(`style="${escapeAttrValue(style)}"`);
      continue;
    }
    if (attr.value == null) {
      /* attribute بدون مقدار فقط برای چند مورد بی‌خطر */
      if (["dir", "lang", "reversed"].includes(name)) out.push(name);
      continue;
    }

    if (name === "href" || name === "src" || name === "cite") {
      const safe = safeUrl(attr.value, opts);
      if (!safe) continue;
      out.push(`${name}="${escapeAttrValue(safe)}"`);
      continue;
    }

    if (name === "target") {
      const target = attr.value.trim().toLowerCase();
      if (!["_blank", "_self", "_parent", "_top"].includes(target)) continue;
      out.push(`target="${target}"`);
      if (target === "_blank") addedRel = true;
      continue;
    }

    if (name === "rel") {
      /* rel را خودمان می‌سازیم تا noopener حذف نشود */
      continue;
    }

    if (["width", "height", "colspan", "rowspan", "span", "start", "value"].includes(name)) {
      const numeric = attr.value.trim();
      if (!/^\d{1,6}$/.test(numeric)) continue;
      out.push(`${name}="${numeric}"`);
      continue;
    }

    if (name === "dir") {
      const dir = attr.value.trim().toLowerCase();
      if (!["rtl", "ltr", "auto"].includes(dir)) continue;
      out.push(`dir="${dir}"`);
      continue;
    }

    if (name === "lang") {
      const lang = attr.value.trim();
      if (!/^[a-zA-Z]{2,3}(-[a-zA-Z]{2,4})?$/.test(lang)) continue;
      out.push(`lang="${escapeAttrValue(lang)}"`);
      continue;
    }

    if (name === "align" || name === "scope" || name === "loading" || name === "datetime") {
      const clean = attr.value.trim().toLowerCase();
      if (clean.length > 32 || /[^a-z0-9-]/.test(clean)) continue;
      out.push(`${name}="${clean}"`);
      continue;
    }

    /* title و سایر مقادیر متنی */
    const clean = attr.value.replace(/[\u0000-\u001F\u007F]/g, "").trim().slice(0, 300);
    if (clean) out.push(`${name}="${escapeAttrValue(clean)}"`);
  }

  if (tag === "a" && addedRel) {
    out.push('rel="noopener noreferrer nofollow"');
  }
  return out.join(" ");
}

interface ParsedTag {
  name: string;
  attrs: ParsedAttr[];
  end: number;
  closing: boolean;
  selfClosing: boolean;
}

interface ParsedAttr {
  name: string;
  value: string | null;
}

function parseTag(input: string, start: number): ParsedTag | null {
  let i = start + 1;
  let closing = false;
  if (input[i] === "/") {
    closing = true;
    i++;
  }

  const nameStart = i;
  while (i < input.length && /[a-zA-Z0-9-]/.test(input[i])) i++;
  const name = input.slice(nameStart, i);
  if (!/^[a-zA-Z][a-zA-Z0-9-]*$/.test(name)) return null;

  const attrs: ParsedAttr[] = [];
  let selfClosing = false;

  while (i < input.length) {
    while (i < input.length && /\s/.test(input[i])) i++;
    if (i >= input.length) break;

    if (input[i] === ">") {
      i++;
      break;
    }

    if (input[i] === "/") {
      let j = i + 1;
      while (j < input.length && /\s/.test(input[j])) j++;
      if (input[j] === ">") {
        selfClosing = true;
        i = j + 1;
        break;
      }
      i++;
      continue;
    }

    const attrStart = i;
    while (i < input.length && !/[\s=/>]/.test(input[i])) i++;
    const attrName = input.slice(attrStart, i).toLowerCase();
    if (!attrName) {
      i++;
      continue;
    }

    let value: string | null = null;
    let j = i;
    while (j < input.length && /\s/.test(input[j])) j++;
    if (input[j] === "=") {
      j++;
      while (j < input.length && /\s/.test(input[j])) j++;
      if (input[j] === '"' || input[j] === "'") {
        const quote = input[j];
        const valueStart = j + 1;
        let k = valueStart;
        while (k < input.length && input[k] !== quote) k++;
        value = input.slice(valueStart, k);
        j = k < input.length ? k + 1 : k;
      } else {
        const valueStart = j;
        while (j < input.length && !/[\s>]/.test(input[j])) j++;
        value = input.slice(valueStart, j);
      }
      i = j;
    }

    attrs.push({ name: attrName, value });
  }

  return { name, attrs, end: i, closing, selfClosing };
}

/**
 * پاک‌سازی HTML با allowlist — ضد XSS ذخیره‌شده.
 * هر چیزی که مجاز نباشد حذف می‌شود (نه escape — حذف کامل).
 */
export function sanitizeHtml(input: unknown, opts: SanitizeHtmlOptions = {}): string {
  if (typeof input !== "string" || input.length === 0) return "";

  let out = "";
  let i = 0;
  const n = input.length;

  while (i < n) {
    const lt = input.indexOf("<", i);
    if (lt === -1) {
      out += escapeText(input.slice(i));
      break;
    }
    if (lt > i) out += escapeText(input.slice(i, lt));

    /* کامنت HTML — حذف کامل (ممکن است حاوی markup مخرب باشد) */
    if (input.startsWith("<!--", lt)) {
      const end = input.indexOf("-->", lt + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }

    /* CDATA، DOCTYPE، دستورات پردازشی */
    if (input.startsWith("<![CDATA[", lt)) {
      const end = input.indexOf("]]>", lt + 9);
      i = end === -1 ? n : end + 3;
      continue;
    }
    if (input.startsWith("<!", lt) || input.startsWith("<?", lt)) {
      const end = input.indexOf(">", lt + 2);
      i = end === -1 ? n : end + 1;
      continue;
    }

    const tag = parseTag(input, lt);
    if (!tag) {
      /* «<» جزو متن بود → escape می‌شود */
      out += "&lt;";
      i = lt + 1;
      continue;
    }

    i = tag.end;
    const lower = tag.name.toLowerCase();

    if (tag.closing) {
      if (ALLOWED_TAGS.has(lower) && !VOID_TAGS.has(lower)) out += `</${lower}>`;
      continue;
    }

    if (DROP_WITH_CONTENT.has(lower)) {
      const closeIndex = input.slice(i).search(new RegExp(`</\\s*${lower}\\s*>`, "i"));
      if (closeIndex === -1) {
        i = n;
      } else {
        const gt = input.indexOf(">", i + closeIndex);
        i = gt === -1 ? n : gt + 1;
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(lower)) continue; /* تگ ناشناخته → حذف، متن داخلی می‌ماند */

    const safeAttrs = sanitizeAttributes(lower, tag.attrs, opts);
    const attrPart = safeAttrs ? ` ${safeAttrs}` : "";
    if (VOID_TAGS.has(lower) || tag.selfClosing) {
      out += `<${lower}${attrPart} />`;
    } else {
      out += `<${lower}${attrPart}>`;
    }
  }

  return out;
}

/** آیا رشته HTML است؟ (برای انتخاب نحوه نمایش) */
export function looksLikeHtml(value: unknown): boolean {
  return typeof value === "string" && /<[a-zA-Z][^>]*>/.test(value);
}

/** متن ساده از HTML (برای خلاصه/متا) — بدون تفسیر مرورگر */
export function htmlToPlainText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * خروجی امن JSON برای درج داخل <script type="application/ld+json">.
 * JSON.stringify به‌تنهایی «<» را escape نمی‌کند — رشتهٔ </script>
 * در داده (عنوان محصول/مقاله) می‌تواند از تگ اسکریپت خارج شود (XSS).
 * همهٔ < > & و جداکننده‌های خط U+2028/2029 escape می‌شوند.
 */
export function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

/**
 * CSS امن برای درج داخل <style> — شکستن تگ (</style>) و کاراکترهای
 * کنترلی حذف می‌شوند. CSS معتبر هرگز «<» لازم ندارد.
 */
export function sanitizeStyleCss(css: string): string {
  if (typeof css !== "string") return "";
  return css
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/</g, "");
}
