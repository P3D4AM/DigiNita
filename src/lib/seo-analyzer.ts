/* ================================================================
   موتور تحلیل سئو و خوانایی فارسی — سبک Yoast SEO وردپرس
   ================================================================
   ورودی: عنوان، توضیح متا، نامک، متن (HTML یا خام)، کلیدواژه کانونی،
   تصاویر (altها) و لینک‌ها — خروجی: دو مجموعه چک (سئو + خوانایی)
   با وضعیت سبز/نارنجی/قرمز، پیام فارسی قابل‌فهم برای نویسنده و
   امتیاز ۰-۱۰۰ برای هر محور.

   محرمانگی: کاملاً pure و shared (سرور/کلاینت) — بدون وابستگی.
   ================================================================ */

export type CheckStatus = "good" | "ok" | "bad";

export interface SeoCheck {
  id: string;
  /** عنوان کوتاه چک */
  title: string;
  /** توضیح + در صورت نیاز راه‌حل اصلاح */
  text: string;
  status: CheckStatus;
}

export interface SeoScore {
  /** 0..100 */
  score: number;
  /** رنگ درخشان Yoast: قرمز < 50، نارنجی 50..74، سبز >= 75 */
  color: CheckStatus;
  checks: SeoCheck[];
}

export interface AnalyzeInput {
  title: string;
  description: string;
  slug?: string;
  /** محتوای اصلی — HTML یا متن خام */
  content: string;
  focusKeyword: string;
  /** alt تصاویر محتوا */
  imageAlts?: string[];
  /** تعداد لینک داخلی/خارجی تشخیص‌داده‌شده */
  internalLinks?: number;
  externalLinks?: number;
  /** نوع محتوا — آستانه طول متن متفاوت است */
  kind?: "post" | "product" | "page";
}

/* ---------------------------------------------------------------
   ابزارهای متنی فارسی
   --------------------------------------------------------------- */

/** حذف تگ‌های HTML + decode موجودیت‌های رایج */
export function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<\/(p|div|h[1-6]|li|br|tr)>/gi, ". ")
    .replace(/<br\s*\/?>/gi, ". ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** نرمال‌سازی برای مقایسه فارسی: حذف ZWNJ/اعراب/نیم‌فاصله + یکسان‌سازی ی/ک عربی */
export function normalizeFa(s: string): string {
  return s
    .replace(/[\u200c\u200f\u200e\u064b-\u065f]/g, " ")
    .replace(/ي/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/آ/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/[ؤ]/g, "و")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** واژه‌شمارش — جدا بر اساس فاصله/ZWNJ پس از نرمال‌سازی */
export function countWords(text: string): number {
  const t = normalizeFa(text);
  if (!t) return 0;
  return t.split(" ").filter((w) => w.length > 0).length;
}

/** جمله‌بندی فارسی: نقطه، ؟، !، ؛، نقطه‌ویرگول لاتین و … */
function splitSentences(text: string): string[] {
  return text
    .split(/[.!؟?؛;…]+/)
    .map((s) => s.trim())
    .filter((s) => countWords(s) > 0);
}

/** پاراگراف‌بندی — بر اساس ساختار HTML یا خط خالی */
function splitParagraphs(content: string): string[] {
  if (/<p[\s>]/i.test(content) || /<div[\s>]/i.test(content)) {
    return content
      .split(/<\/(?:p|div)>/i)
      .map((p) => htmlToText(p))
      .filter((t) => countWords(t) > 0);
  }
  return content
    .split(/\n\s*\n/)
    .map((p) => htmlToText(p))
    .filter((t) => countWords(t) > 0);
}

/** استخراج متن ساب‌عنوان‌های H2/H3 از HTML */
function headingTexts(content: string): string[] {
  const out: string[] = [];
  const re = /<h[23][^>]*>([\s\S]*?)<\/h[23]>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(content))) out.push(htmlToText(m[1]));
  return out;
}

/** شمارش تکرار کلیدواژه در متن (تطبیق نرمال‌شده، واژه-محور) */
function keywordOccurrences(text: string, keyword: string): number {
  const hay = ` ${normalizeFa(text)} `;
  const needle = normalizeFa(keyword);
  if (!needle) return 0;
  let count = 0;
  let idx = hay.indexOf(needle);
  while (idx !== -1) {
    /* مرز واژه‌ای: کاراکتر قبل و بعد نیترو جزء کلمه نباشد */
    const before = hay[idx - 1] ?? " ";
    const after = hay[idx + needle.length] ?? " ";
    if (!/[\u0600-\u06FFa-z0-9]/i.test(before) && !/[\u0600-\u06FFa-z0-9]/i.test(after)) count++;
    idx = hay.indexOf(needle, idx + 1);
  }
  return count;
}

/* ---------------------------------------------------------------
   پیکربندی آستانه‌ها
   --------------------------------------------------------------- */

const LENGTH_MIN: Record<string, number> = { post: 300, product: 150, page: 150 };

/** واژه‌های ربط/انتقال فارسی — برای چک «روان بودن متن» (سهم >= 30% جمله‌ها) */
const TRANSITION_WORDS = [
  "بنابراین", "در نتیجه", "نتیجه اینکه", "به همین دلیل", "به همین منظور", "به عبارت دیگر",
  "به طور کلی", "به‌طور کلی", "همچنین", "علاوه بر این", "افزون بر این", "در واقع", "در حقیقت",
  "برای مثال", "مثلاً", "مثلا", "به عنوان مثال", "به‌عنوان مثال", "از طرفی", "از سوی دیگر",
  "در مقابل", "برخلاف آن", "با این حال", "اما", "ولی", "اگرچه", "هرچند", "در حالی که",
  "اول", "دوم", "سوم", "نکته اینکه", "خلاصه اینکه", "در پایان", "در نهایت", "به‌طور خلاصه",
  "چرا که", "زیرا", "چون", "در ضمن", "همچون", "مانند", "یعنی", "که در آن", "در ادامه",
];

/* ---------------------------------------------------------------
   تحلیل سئو (سبک Yoast SEO)
   --------------------------------------------------------------- */

export function analyzeSeo(input: AnalyzeInput): SeoScore {
  const { title, description, slug, content, focusKeyword, imageAlts = [], internalLinks = 0, externalLinks = 0, kind = "post" } = input;
  const checks: SeoCheck[] = [];
  const kw = normalizeFa(focusKeyword);
  const titleN = normalizeFa(title);
  const descN = normalizeFa(description);
  const slugN = normalizeFa(slug || "");
  const text = htmlToText(content);
  const words = countWords(text);
  const firstPara = splitParagraphs(content)[0] || "";

  /* ۰ — بدون کلیدواژه: همه چک‌ها منفی می‌مانند */
  const hasKw = kw.length > 0;

  /* ۱. کلیدواژه در عنوان */
  {
    const pass = hasKw && titleN.includes(kw);
    const atStart = pass && titleN.indexOf(kw) <= Math.max(0, Math.floor(titleN.length * 0.35));
    checks.push({
      id: "kw-title",
      title: "کلیدواژه در عنوان سئو",
      text: !hasKw ? "کلیدواژه کانونی را وارد کنید تا تحلیل آغاز شود."
        : pass
          ? atStart ? "عالی — کلیدواژه در ابتدای عنوان آمده است." : "کلیدواژه در عنوان هست؛ اگر در ابتدای عنوان بیاید تأثیر بیشتری دارد."
          : "کلیدواژه کانونی در عنوان سئو پیدا نشد — مهم‌ترین سیگنال برای گوگل است.",
      status: !hasKw ? "bad" : atStart ? "good" : pass ? "ok" : "bad",
    });
  }

  /* ۲. کلیدواژه در توضیح متا */
  {
    const pass = hasKw && descN.includes(kw);
    checks.push({
      id: "kw-desc",
      title: "کلیدواژه در توضیحات متا",
      text: !hasKw ? "ابتدا کلیدواژه کانونی را مشخص کنید."
        : pass ? "کلیدواژه در توضیحات متا آمده است."
          : "کلیدواژه در توضیحات متا نیست — گوگل آن را برجسته (بولد) نمایش می‌دهد و نرخ کلیک را بالا می‌برد.",
      status: !hasKw ? "bad" : pass ? "good" : "bad",
    });
  }

  /* ۳. کلیدواژه در نامک (URL) */
  {
    const pass = hasKw && slugN.length > 0 && slugN.includes(kw.replace(/\s+/g, "-"));
    checks.push({
      id: "kw-slug",
      title: "کلیدواژه در آدرس (نامک)",
      text: !hasKw ? "ابتدا کلیدواژه کانونی را مشخص کنید."
        : !slug ? "این محتوا نامک (slug) ندارد."
          : pass ? "نامک شامل کلیدواژه است."
            : "نامک شامل کلیدواژه نیست — آدرس کوتاه و کلیدواژه‌دار به رتبه کمک می‌کند.",
      status: !hasKw ? "bad" : pass ? "good" : slug ? "bad" : "ok",
    });
  }

  /* ۴. کلیدواژه در پاراگراف اول */
  {
    const pass = hasKw && normalizeFa(firstPara).includes(kw);
    checks.push({
      id: "kw-intro",
      title: "کلیدواژه در پاراگراف اول",
      text: !hasKw ? "ابتدا کلیدواژه کانونی را مشخص کنید."
        : pass ? "کلیدواژه در مقدمه آمده است — عالی."
          : "کلیدواژه در پاراگراف اول نیامده — گوگل به ابتدای متن بیشترین وزن را می‌دهد.",
      status: !hasKw ? "bad" : pass ? "good" : "bad",
    });
  }

  /* ۵. تراکم کلیدواژه */
  {
    const occ = hasKw ? keywordOccurrences(text, focusKeyword) : 0;
    const density = words > 0 ? (occ * (countWords(focusKeyword) || 1) * 100) / words : 0;
    const pass = hasKw && occ >= 1 && density <= 3;
    const over = density > 3;
    checks.push({
      id: "kw-density",
      title: "تراکم کلیدواژه",
      text: !hasKw ? "ابتدا کلیدواژه کانونی را مشخص کنید."
        : occ === 0 ? "کلیدواژه هیچ‌بار در متن نیامده است — حداقل یک‌بار طبیعی بیانش کنید."
          : over ? `تراکم ${density.toFixed(1)}٪ بیش از حد بالاست (Keyword Stuffing) — کمی کاهش دهید.`
            : `تکرار ${occ} بار / تراکم ${density.toFixed(1)}٪ — در بازه سالم است.`,
      status: !hasKw ? "bad" : occ === 0 || over ? "bad" : pass ? "good" : "ok",
    });
  }

  /* ۶. کلیدواژه در ساب‌عنوان‌ها */
  {
    const headings = headingTexts(content);
    const pass = hasKw && headings.some((h) => normalizeFa(h).includes(kw));
    checks.push({
      id: "kw-headings",
      title: "کلیدواژه در ساب‌عنوان (H2/H3)",
      text: !hasKw ? "ابتدا کلیدواژه کانونی را مشخص کنید."
        : headings.length === 0 ? "متن ساب‌عنوان (H2/H3) ندارد — ساختار موضوعی برای گوگل مهم است."
          : pass ? "یکی از ساب‌عنوان‌ها شامل کلیدواژه است."
            : "هیچ ساب‌عنوانی شامل کلیدواژه نیست — یکی از H2ها را به کلیدواژه نزدیک کنید.",
      status: !hasKw ? "bad" : pass ? "good" : headings.length === 0 ? "bad" : "ok",
    });
  }

  /* ۷. طول عنوان */
  {
    const len = title.trim().length;
    const pass = len >= 25 && len <= 60;
    checks.push({
      id: "title-length",
      title: `طول عنوان (${len} کاراکتر)`,
      text: len === 0 ? "عنوان خالی است."
        : len < 25 ? "عنوان کوتاه است — از فرصت ۶۰ کاراکتری گوگل استفاده کنید."
          : len <= 60 ? "طول عنوان در بازه ایده‌آل (۲۵ تا ۶۰) است."
            : "عنوان بلند است و در نتایج گوگل بریده می‌شود (سقف ~۶۰ کاراکتر).",
      status: len === 0 ? "bad" : pass ? "good" : "ok",
    });
  }

  /* ۸. طول توضیح متا */
  {
    const len = description.trim().length;
    const pass = len >= 70 && len <= 160;
    checks.push({
      id: "desc-length",
      title: `طول توضیحات متا (${len} کاراکتر)`,
      text: len === 0 ? "توضیحات متا خالی است — گوگل از آن برای زیر عنوان نتیجه استفاده می‌کند."
        : len < 70 ? "توضیحات کم است — ۷۰ تا ۱۶۰ کاراکتر فرصت فروش شما در نتایج است."
          : len <= 160 ? "طول توضیحات متا در بازه ایده‌آل است."
            : "توضیحات بلند است و بریده می‌شود — به ~۱۶۰ کاراکتر برسانید.",
      status: len === 0 ? "bad" : pass ? "good" : "ok",
    });
  }

  /* ۹. طول محتوا */
  {
    const min = LENGTH_MIN[kind] ?? 300;
    const pass = words >= min;
    checks.push({
      id: "content-length",
      title: `طول محتوا (${words} واژه)`,
      text: pass ? `متن کافی برای رتبه‌گیری دارید (حداقل ${min} واژه).`
        : `متن کوتاه است — برای این نوع محتوا حداقل ${min} واژه لازم است (الان ${words}).`,
      status: pass ? "good" : words >= min * 0.6 ? "ok" : "bad",
    });
  }

  /* ۱۰. تصاویر دارای alt */
  {
    const total = Math.max(imageAlts.length, (content.match(/<img[\s>]/gi) || []).length);
    const withAlt = imageAlts.filter((a) => a && a.trim().length > 0).length;
    const kwInAlt = hasKw && imageAlts.some((a) => normalizeFa(a || "").includes(kw));
    const pass = total === 0 ? true : withAlt === total;
    checks.push({
      id: "img-alt",
      title: "متن جایگزین (alt) تصاویر",
      text: total === 0 ? "تصویری در محتوا نیست — افزودن حداقل یک تصویر مرتبط توصیه می‌شود."
        : pass
          ? kwInAlt ? "همه تصاویر alt دارند و کلیدواژه هم در یکی از آنهاست — عالی."
            : "همه تصاویر alt دارند؛ کلیدواژه را در alt یکی از تصاویر بیاورید."
          : `${total - withAlt} تصویر بدون alt است — هم برای سئو هم دسترس‌پذیری لازم است.`,
      status: total === 0 ? "ok" : pass ? (kwInAlt ? "good" : "ok") : "bad",
    });
  }

  /* ۱۱. لینک داخلی */
  {
    const pass = internalLinks >= 1;
    checks.push({
      id: "internal-links",
      title: "لینک داخلی",
      text: pass ? `به ${internalLinks} صفحه داخلی لینک داده‌اید.`
        : "هیچ لینک داخلی نیست — به صفحات مرتبط فروشگاه/مجله لینک دهید تا گوگل ساختار سایت را بهتر بفهمد.",
      status: pass ? "good" : "bad",
    });
  }

  /* ۱۲. لینک خارجی */
  {
    const pass = externalLinks >= 1;
    checks.push({
      id: "external-links",
      title: "لینک خارجی",
      text: pass ? `به ${externalLinks} منبع خارجی لینک داده‌اید.`
        : "لینک خارجی نیست — یک لینک به منبع معتبر (سازنده کالا/مرجع موضوع) اعتبار محتوا را بالا می‌برد.",
      status: pass ? "good" : "ok",
    });
  }

  /* ۱۳. عنوان غیرکلیشه‌ای — داشتن عدد یا واژه قدرت (الگوی Yoast «پیشنهاد» + اصالت) */
  {
    const hasNumber = /[0-9۰-۹]/.test(title);
    const POWER = ["بهترین", "راهنما", "راهنمای", "خرید", "قیمت", "جدید", "کامل", "تخصصی", "بررسی", "مقایسه", "رایگان", "فیله", "ویدیو"];
    const hasPower = POWER.some((w) => title.includes(w));
    const pass = hasNumber || hasPower;
    checks.push({
      id: "title-power",
      title: "عنوان جذاب برای کلیک",
      text: pass ? "عنوان شامل عدد یا واژه قدرتمند (خرید/بهترین/راهنما…) است."
        : "عدد یا واژه قدرت (بهترین، راهنما، قیمت، جدید…) به عنوان اضافه کنید تا نرخ کلیک بالا برود.",
      status: pass ? "good" : "ok",
    });
  }

  /* امتیاز وزنی: چک‌های کلیدواژه‌ای وزن بیشتر */
  const WEIGHTS: Record<string, number> = {
    "kw-title": 3, "kw-desc": 2, "kw-intro": 2, "kw-density": 2, "kw-slug": 1.5,
    "kw-headings": 1, "title-length": 1.5, "desc-length": 1.5, "content-length": 2,
    "img-alt": 1, "internal-links": 1, "external-links": 0.5, "title-power": 0.5,
  };
  let got = 0;
  let max = 0;
  for (const c of checks) {
    const w = WEIGHTS[c.id] ?? 1;
    max += w;
    if (c.status === "good") got += w;
    else if (c.status === "ok") got += w * 0.5;
  }
  const score = max > 0 ? Math.round((got / max) * 100) : 0;
  return { score, color: score >= 75 ? "good" : score >= 50 ? "ok" : "bad", checks };
}

/* ---------------------------------------------------------------
   تحلیل خوانایی (سبک Yoast Readability)
   --------------------------------------------------------------- */

export function analyzeReadability(input: AnalyzeInput): SeoScore {
  const { content, title, focusKeyword } = input;
  const checks: SeoCheck[] = [];
  const text = htmlToText(content);
  const words = countWords(text);
  const paragraphs = splitParagraphs(content);
  const sentences = splitSentences(text);
  const headings = headingTexts(content);

  /* اگر متن واقعی نیست، تحلیل بی‌معناست */
  if (words < 30) {
    return {
      score: 0,
      color: "bad",
      checks: [{
        id: "too-short",
        title: "متن برای تحلیل کافی نیست",
        text: "حداقل ۳۰ واژه بنویسید تا تحلیل خوانایی انجام شود.",
        status: "bad",
      }],
    };
  }

  /* ۱. پاراگراف‌های بلند */
  {
    const LONG_WORDS = 120;
    const longs = paragraphs.filter((p) => countWords(p) > LONG_WORDS).length;
    const pass = longs === 0;
    checks.push({
      id: "para-length",
      title: "پاراگراف‌های کوتاه",
      text: pass ? "همه پاراگراف‌ها کوتاه و خوش‌خوان‌اند."
        : `${longs} پاراگراف بیش از ${LONG_WORDS} واژه دارد — هر ایده را در پاراگراف جدا بنویسید.`,
      status: pass ? "good" : longs <= 2 ? "ok" : "bad",
    });
  }

  /* ۲. جمله‌های طولانی */
  {
    const LIMIT = 25;
    const longs = sentences.filter((s) => countWords(s) > LIMIT).length;
    const ratio = sentences.length > 0 ? longs / sentences.length : 0;
    const pass = ratio <= 0.25;
    checks.push({
      id: "sentence-length",
      title: "جمله‌های کوتاه",
      text: pass ? `فقط ${(ratio * 100).toFixed(0)}٪ جمله‌ها بیش از ${LIMIT} واژه‌اند — عالی.`
        : `${(ratio * 100).toFixed(0)}٪ جمله‌ها (${longs} از ${sentences.length}) طولانی‌اند — جمله‌های طولانی را بشکنید.`,
      status: pass ? "good" : ratio <= 0.35 ? "ok" : "bad",
    });
  }

  /* ۳. واژه‌های ربط/انتقال */
  {
    const withTrans = sentences.filter((s) => {
      const sn = normalizeFa(s);
      return TRANSITION_WORDS.some((t) => sn.includes(normalizeFa(t)));
    }).length;
    const ratio = sentences.length > 0 ? withTrans / sentences.length : 0;
    const pass = ratio >= 0.3;
    checks.push({
      id: "transitions",
      title: "واژه‌های ربط و انتقال",
      text: pass ? `${(ratio * 100).toFixed(0)}٪ جمله‌ها واژه ربط دارند — متن روان است.`
        : `فقط ${(ratio * 100).toFixed(0)}٪ جمله‌ها واژه ربط دارند — از «بنابراین، همچنین، از طرفی، در نتیجه…» بیشتر استفاده کنید.`,
      status: pass ? "good" : ratio >= 0.2 ? "ok" : "bad",
    });
  }

  /* ۴. جملات معلوم/مجهول — تشخیص تقریبی مجهول فارسی */
  {
    const PASSIVE_PATTERNS = [
      /شده است/, /شده‌است/, /می[‌ ]?شود/, /شد$/, /گردیده است/, /گردید/,
      /داده می[‌ ]?شود/, /می[‌ ]?گردد/, /خواهد شد/, /بوده است/,
    ];
    const passives = sentences.filter((s) => PASSIVE_PATTERNS.some((re) => re.test(s))).length;
    const ratio = sentences.length > 0 ? passives / sentences.length : 0;
    const pass = ratio <= 0.1;
    checks.push({
      id: "passive",
      title: "معلوم بودن جملات",
      text: pass ? "سهم جملات مجهول پایین است."
        : `${(ratio * 100).toFixed(0)}٪ جمله‌ها مجهول‌اند (شد/می‌شود/گردیده) — هرجا ممکن است فعل را معلوم کنید.`,
      status: pass ? "good" : ratio <= 0.2 ? "ok" : "bad",
    });
  }

  /* ۵. توزیع ساب‌عنوان‌ها */
  {
    const need = Math.max(1, Math.ceil(words / 350));
    const pass = headings.length >= need;
    checks.push({
      id: "subheads",
      title: "توزیع ساب‌عنوان‌ها",
      text: pass ? `${headings.length} ساب‌عنوان برای ${words} واژه — ساختار خوب.`
        : `برای ${words} واژه حدود ${need} ساب‌عنوان لازم است (الان ${headings.length}) — متن را بخش‌بندی کنید.`,
      status: pass ? "good" : headings.length >= need - 1 ? "ok" : "bad",
    });
  }

  /* ۶. آغاز متن — بدون شروع با جمله طولانی */
  {
    const firstSentence = sentences[0] || "";
    const w = countWords(firstSentence);
    const pass = w <= 20;
    checks.push({
      id: "opening",
      title: "جمله آغازین گیرا",
      text: pass ? "جمله اول کوتاه و گیراست."
        : "جمله اول خیلی طولانی است — با یک جمله کوتاه و کنجکاوکننده شروع کنید.",
      status: pass ? "good" : "ok",
    });
  }

  /* ۷. عنوان — کلیدواژه/موضوع در عنوان محتوا */
  {
    const hasTopic = focusKeyword
      ? normalizeFa(title).includes(normalizeFa(focusKeyword))
      : title.trim().length > 10;
    checks.push({
      id: "topic-title",
      title: "انطباق عنوان با موضوع",
      text: hasTopic ? "عنوان با کلیدواژه/موضوع همخوان است."
        : "عنوان با موضوع متن همخوان نیست — عنوان باید تصویر روشنی از محتوا بدهد.",
      status: hasTopic ? "good" : "bad",
    });
  }

  const WEIGHTS: Record<string, number> = {
    "para-length": 1.5, "sentence-length": 2, "transitions": 2, "passive": 1.5,
    "subheads": 1.5, "opening": 0.5, "topic-title": 1,
  };
  let got = 0;
  let max = 0;
  for (const c of checks) {
    const w = WEIGHTS[c.id] ?? 1;
    max += w;
    if (c.status === "good") got += w;
    else if (c.status === "ok") got += w * 0.5;
  }
  const score = max > 0 ? Math.round((got / max) * 100) : 0;
  return { score, color: score >= 75 ? "good" : score >= 50 ? "ok" : "bad", checks };
}

/* ---------------------------------------------------------------
   تحلیل کامل (هر دو محور)
   --------------------------------------------------------------- */

export interface SeoAnalysis {
  seo: SeoScore;
  readability: SeoScore;
}

export function analyzeContent(input: AnalyzeInput): SeoAnalysis {
  return {
    seo: analyzeSeo(input),
    readability: analyzeReadability(input),
  };
}

/* ---------------------------------------------------------------
   استخراج اطلاعات لینک/تصویر از HTML — برای فراخوانی ساده‌تر
   --------------------------------------------------------------- */

export function extractContentStats(content: string): {
  imageAlts: string[];
  internalLinks: number;
  externalLinks: number;
} {
  const imageAlts: string[] = [];
  const imgRe = /<img[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = imgRe.exec(content))) {
    const altMatch = /alt=["']([^"']*)["']/i.exec(m[0]);
    imageAlts.push(altMatch ? altMatch[1] : "");
  }
  let internalLinks = 0;
  let externalLinks = 0;
  const hrefRe = /href=["'](https?:\/\/[^"']+)["']/gi;
  while ((m = hrefRe.exec(content))) {
    try {
      const u = new URL(m[1]);
      if (typeof window !== "undefined" && u.hostname === window.location.hostname) internalLinks++;
      else if (u.hostname.includes("localhost") || u.hostname.includes("127.0.0.1")) internalLinks++;
      else externalLinks++;
    } catch {
      /* آدرس نامعتبر */
    }
  }
  /* لینک‌های نسبی = داخلی */
  const relLinks = (content.match(/href=["'](?!https?:\/\/|#)[^"']+["']/gi) || []).length;
  internalLinks += relLinks;
  return { imageAlts, internalLinks, externalLinks };
}

/* ---------------------------------------------------------------
   عرض پیکسلی متن SERP — شبیه‌سازی قلم گوگل (Arial 20px عنوان)
   --------------------------------------------------------------- */

export function measurePx(text: string, font: string, useCanvas = true): number {
  if (typeof document === "undefined" || !useCanvas) {
    /* تقریب بدون canvas: میانگین 8px برای فارسی/لاتین */
    return Math.round(text.length * 8.2);
  }
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return Math.round(text.length * 8.2);
  ctx.font = font;
  return Math.round(ctx.measureText(text).width);
}

/** سقف‌های پیکسلی SERP گوگل دسکتاپ (تقریبی) */
export const SERP_LIMITS = { titlePx: 580, descPx: 990 };
