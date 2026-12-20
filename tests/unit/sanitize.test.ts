/* ================================================================
   فاز امنیتی — تست واحد: پاک‌سازی HTML (ضد XSS ذخیره‌شده)
   سناریوها:
   • حذف script/iframe/svg/style همراه محتوا
   • حذف event handlerها و hrefهای خطرناک (javascript:, data:, vbscript:)
   • حفظ قالب‌بندی مجاز ویرایشگر غنی (p/b/i/ul/li/a/img/table/…)
   • idempotence — پاک‌سازی دوباره همان خروجی را می‌دهد
   ================================================================ */
import { describe, expect, test } from "bun:test";
import { sanitizeHtml, htmlToPlainText, looksLikeHtml } from "../../src/lib/sanitize";

describe("sanitizeHtml — حذف محتوای مخرب", () => {
  test("script همراه محتوا کامل حذف می‌شود", () => {
    const out = sanitizeHtml(`<p>سلام</p><script>alert("xss")</script><p>دنیا</p>`);
    expect(out).toBe("<p>سلام</p><p>دنیا</p>");
  });

  test("script با capitalize/mixed و محتوای چندخطی حذف می‌شود", () => {
    const out = sanitizeHtml(`<SCRIPT\n>var x=1;\nalert(1)</SCRIPT >`);
    expect(out).toBe("");
  });

  test("iframe و محتوایش حذف می‌شود", () => {
    const out = sanitizeHtml(`<iframe src="https://evil.example" onload="alert(1)">fallback</iframe>`);
    expect(out).toBe("");
  });

  test("svg (و payload داخل آن) کامل حذف می‌شود", () => {
    const out = sanitizeHtml(`<svg onload=alert(1)><circle r="1"/></svg>`);
    expect(out).toBe("");
  });

  test("event handlerها حذف می‌شوند (onerror/onload/onclick/onmouseover)", () => {
    const out = sanitizeHtml(
      `<img src="/uploads/a.png" onerror="alert(1)"><p onclick="x()">متن</p><a href="/x" onmouseover="steal()">لینک</a>`
    );
    expect(out).not.toContain("onerror");
    expect(out).not.toContain("alert");
    expect(out).not.toContain("onclick");
    expect(out).not.toContain("onmouseover");
    expect(out).toContain("<img");
    expect(out).toContain("متن");
  });

  test("javascript: href حذف می‌شود", () => {
    const out = sanitizeHtml(`<a href="javascript:alert(document.cookie)">کلیک</a>`);
    expect(out).toBe("<a>کلیک</a>");
  });

  test("vbscript و data:text/html حذف می‌شوند", () => {
    expect(sanitizeHtml(`<a href="vbscript:msgbox(1)">x</a>`)).toBe("<a>x</a>");
    expect(sanitizeHtml(`<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>`)).toBe("<a>x</a>");
  });

  test("protocol-relative URL حذف می‌شود", () => {
    const out = sanitizeHtml(`<a href="//evil.example/x">x</a>`);
    expect(out).toBe("<a>x</a>");
  });

  test("data:image/svg+xml در img پذیرفته نمی‌شود", () => {
    const out = sanitizeHtml(`<img src="data:image/svg+xml;base64,PHN2Zz4=">`);
    expect(out).toBe("<img />");
  });

  test("style با url()/expression حذف می‌شود؛ استایل بی‌خطر حفظ", () => {
    const out = sanitizeHtml(`<p style="color: red; background-image: url(javascript:alert(1))">متن</p>`);
    expect(out).toContain("color: red");
    expect(out).not.toContain("url(");
    expect(out).not.toContain("javascript");
  });

  test("class و id حذف می‌شوند (ضد UI redressing/DOM clobbering)", () => {
    const out = sanitizeHtml(`<p class="fixed inset-0 z-50" id="admin-modal">متن</p>`);
    expect(out).toBe("<p>متن</p>");
  });

  test("کامنت HTML حذف می‌شود", () => {
    expect(sanitizeHtml(`<p>الف</p><!-- <!-- -->ب --><p>ج</p>`)).toBe("<p>الف</p>ب --&gt;<p>ج</p>");
    expect(sanitizeHtml(`<!--acomment--><p>x</p>`)).toBe("<p>x</p>");
  });

  test("فرم/input/button حذف می‌شوند (phishing داخلی)", () => {
    expect(sanitizeHtml(`<form action="/steal"><input value="x"><button>ارسال</button></form>`)).toBe("");
  });

  test("کاراکترهای < و > در متن escape می‌شوند", () => {
    expect(sanitizeHtml(`a < b و c > d`)).toBe("a &lt; b و c &gt; d");
  });

  test("tag نامعتبر مثل <3 به‌عنوان متن escape می‌شود", () => {
    expect(sanitizeHtml(`قیمت <3000 تومان`)).toBe("قیمت &lt;3000 تومان");
  });

  test("ورودی غیر رشته → خروجی خالی", () => {
    expect(sanitizeHtml(null as unknown as string)).toBe("");
    expect(sanitizeHtml(undefined as unknown as string)).toBe("");
    expect(sanitizeHtml(123 as unknown as string)).toBe("");
  });

  test("attribute بدون مقدار با quote نامنظم هم پاک می‌شود", () => {
    const out = sanitizeHtml(`<img src=x onerror=alert(1)>`);
    expect(out).toBe("<img />");
  });
});

describe("sanitizeHtml — حفظ قالب‌بندی مجاز ویرایشگر غنی", () => {
  test("تگ‌های متنی رایج حفظ می‌شوند", () => {
    const html = `<h2>عنوان</h2><p>پاراگراف با <b>بولد</b> و <i>ایتالیک</i> و <u>زیرخط</u> و <s>خط‌خورده</s></p><ul><li>یک</li><li>دو</li></ul><ol start="2"><li>سه</li></ol><blockquote>نقل</blockquote><hr /><br /><span>اسپن</span><sub>زیر</sub><sup>بالا</sup><mark>هایلایت</mark><code>code</code><pre>pre</pre>`;
    expect(sanitizeHtml(html)).toBe(html);
  });

  test("لینک مجاز http حفظ و rel اضافه نمی‌شود (بدون target)", () => {
    const out = sanitizeHtml(`<a href="https://example.com/page">مثال</a>`);
    expect(out).toBe(`<a href="https://example.com/page">مثال</a>`);
  });

  test("لینک نسبی داخلی حفظ می‌شود", () => {
    expect(sanitizeHtml(`<a href="/products/5">کالا</a>`)).toBe(`<a href="/products/5">کالا</a>`);
  });

  test("لینک لنگر داخلی (#) حفظ می‌شود", () => {
    expect(sanitizeHtml(`<a href="#specs">مشخصات</a>`)).toBe(`<a href="#specs">مشخصات</a>`);
  });

  test("target=_blank همیشه rel=noopener می‌گیرد", () => {
    const out = sanitizeHtml(`<a href="https://example.com" target="_blank">خارجی</a>`);
    expect(out).toContain(`rel="noopener noreferrer nofollow"`);
    expect(out).toContain(`target="_blank"`);
  });

  test("img با src نسبی uploads حفظ می‌شود", () => {
    const out = sanitizeHtml(`<img src="/uploads/abc.png" alt="تصویر" width="120" height="80" />`);
    expect(out).toBe(`<img src="/uploads/abc.png" alt="تصویر" width="120" height="80" />`);
  });

  test("جدول کامل حفظ می‌شود", () => {
    const html = `<table><thead><tr><th colspan="2">ستون</th></tr></thead><tbody><tr><td rowspan="2">۱</td><td>۲</td></tr></tbody></table>`;
    expect(sanitizeHtml(html)).toBe(html);
  });

  test("استایل رنگ و ترازبندی حفظ می‌شود", () => {
    const out = sanitizeHtml(`<p style="text-align: center; color: #ff0000">مرکز</p>`);
    expect(out).toContain("text-align: center");
    expect(out).toContain("color: #ff0000");
  });

  test("متن ساده بدون تگ دست‌نخورده می‌ماند", () => {
    expect(sanitizeHtml("توضیحات ساده محصول")).toBe("توضیحات ساده محصول");
  });

  test("entityهای مجاز (amp/nbsp/….) حفظ می‌شوند", () => {
    expect(sanitizeHtml(`<p>a &amp; b &nbsp; c</p>`)).toBe(`<p>a &amp; b &nbsp; c</p>`);
  });
});

describe("sanitizeHtml — idempotence", () => {
  test("پاک‌سازی دوباره خروجی، همان نتیجه را می‌دهد", () => {
    const dirty = `<p onclick="x()">سلام <script>alert(1)</script><b>دنیا</b><a href="javascript:1">لینک</a><img src="/uploads/a.png" onerror="p()"></p><!-- کامنت -->`;
    const once = sanitizeHtml(dirty);
    expect(sanitizeHtml(once)).toBe(once);
  });

  test("خروجی پاک‌شده فقط محتوای مجاز دارد", () => {
    const once = sanitizeHtml(`<p onclick="x()">x<script>bad()</script></p>`);
    expect(once).toBe("<p>x</p>");
  });
});

describe("htmlToPlainText / looksLikeHtml", () => {
  test("متن ساده از HTML", () => {
    expect(htmlToPlainText(`<p>سلام <b>دنیا</b></p>`)).toBe("سلام دنیا");
  });
  test("script حذف", () => {
    expect(htmlToPlainText(`<script>alert(1)</script>باقی`)).toBe("باقی");
  });
  test("تشخیص HTML", () => {
    expect(looksLikeHtml(`<p>x</p>`)).toBe(true);
    expect(looksLikeHtml("متن ساده")).toBe(false);
  });
});

/* ================================================================
   فاز ۸ — بازبینی امنیتی نهایی: Payloadهای دورزننده و JSON-LD/CSS
   ================================================================ */
import { safeJsonForScript, sanitizeStyleCss } from "../../src/lib/sanitize";

describe("فاز ۸ — Payloadهای دورزننده (Adversarial)", () => {
  const PAYLOADS = [
    /* parser differential / توکن‌سازی مبهم */
    `<scr<script>ipt>alert(1)</scr</script>ipt>`,
    `<script/src=data:,alert(1)>`,
    `<script\nsrc=x>alert(1)</script>`,
    `<SCRIPT>alert(1)</SCRIPT >`,
    `<script\x00>alert(1)</script>`,
    `<svg><p><style><a href="</style><img src onerror=alert(1)>">`,
    `<svg><script>alert(1)</script></svg>`,
    `<math><mtext><table><mglyph><style><!--</style><img src=x onerror=alert(1)>`,
    `<form><math><mtext></form><form><mglyph><style></math><img src onerror=alert(1)>`,
    `<!--><script>alert(1)</script>-->`,
    `<!--[if gte IE 4]><script>alert(1)</script><![endif]-->`,
    `<iframe srcdoc="<script>alert(1)</script>">`,
    `<a href="jav&#x09;ascript:alert(1)">x</a>`,
    `<a href="javascript&colon;alert(1)">x</a>`,
    `<a href=" &#14;  javascript:alert(1)">x</a>`,
    `<a href="java\0script:alert(1)">x</a>`,
    `<img src="x" onerror="alert(1)">`,
    `<img src=x onerror=alert(1)//>`,
    `<img/src="x"/onerror="alert(1)">`,
    `<details open ontoggle=alert(1)>`,
    `<video><source onerror="alert(1)">`,
    `<object data="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==">`,
    `<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9ImFsZXJ0KDEpIj4=">`,
    `<p style="background:url(javascript:alert(1))">x</p>`,
    `<p style="behavior:url(#default#time2)">x</p>`,
    `<p style="width: expression(alert(1))">x</p>`,
    `<a href="vbscript:msgbox(1)">x</a>`,
    `<a href="//evil.com">x</a>`,
    `<a href="http://user:pass@evil.com">x</a>`,
    `<base href="//evil.com/">`,
    `<meta http-equiv="refresh" content="0;url=javascript:alert(1)">`,
    `<img src=x:alert(1) onerror=eval(src)>`,
    `<xmp><script>alert(1)</script></xmp>`,
    `<textarea><script>alert(1)</script></textarea>`,
    `<title><img src=x onerror=alert(1)></title>`,
    `<noscript><p title="</noscript><img src=x onerror=alert(1)>">`,
    `<template><script>alert(1)</script></template>`,
    `<div id="</div><script>alert(1)</script>">x</div>`,
  ];

  test("هیچ payload اجرایی از sanitizeHtml عبور نمی‌کند", () => {
    for (const payload of PAYLOADS) {
      const out = sanitizeHtml(payload);
      /* بدون تگ اجرایی، بدون onclick/onerror، بدون javascript:، بدون expression */
      expect(out).not.toMatch(/<\s*script/i);
      expect(out).not.toMatch(/<\s*iframe/i);
      expect(out).not.toMatch(/<\s*svg/i);
      expect(out).not.toMatch(/<\s*math/i);
      expect(out).not.toMatch(/<\s*object/i);
      expect(out).not.toMatch(/<\s*embed/i);
      expect(out).not.toMatch(/<\s*base/i);
      expect(out).not.toMatch(/<\s*meta/i);
      expect(out).not.toMatch(/<\s*template/i);
      expect(out).not.toMatch(/<\s*form/i);
      expect(out).not.toMatch(/on[a-z]+\s*=/i);
      expect(out).not.toMatch(/javascript\s*:/i);
      expect(out).not.toMatch(/vbscript\s*:/i);
      expect(out).not.toMatch(/expression\s*\(/i);
      expect(out).not.toMatch(/behavior\s*:/i);
      expect(out).not.toMatch(/url\s*\(\s*['"]?\s*j/i);
      expect(out).not.toMatch(/srcdoc/i);
      expect(out).not.toMatch(/data:text\/html/i);
      expect(out).not.toMatch(/data:image\/svg/i);
    }
  });

  test("محتوای متن مجاز از payloadها حفظ می‌شود (نه حذف کل خروجی)", () => {
    const out = sanitizeHtml(`<p>متن مشروع</p><script>alert(1)</script>`);
    expect(out).toContain("متن مشروع");
  });

  test("idempotence روی payloadها (مقاوم در برابر دورزدن دوباره)", () => {
    for (const payload of PAYLOADS) {
      const once = sanitizeHtml(payload);
      const twice = sanitizeHtml(once);
      expect(twice).toBe(once);
    }
  });

  test("غربیلگ نهایی: خروجی فقط تگ‌های مجاز دارد", () => {
    const ALLOWED = new Set(["a","abbr","b","blockquote","br","caption","code","col","colgroup","dd","del","details","div","dl","dt","em","figcaption","figure","h1","h2","h3","h4","h5","h6","hr","i","img","ins","kbd","li","mark","ol","p","pre","q","s","samp","small","span","strong","sub","summary","sup","table","tbody","td","tfoot","th","thead","tr","u","ul","var","wbr"]);
    for (const payload of PAYLOADS) {
      const out = sanitizeHtml(payload);
      const tags = [...out.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9-]*)/g)].map((m) => m[1].toLowerCase());
      for (const t of tags) expect(ALLOWED.has(t)).toBe(true);
    }
  });
});

describe("فاز ۸ — safeJsonForScript (JSON-LD در <script>)", () => {
  test("</script> در داده نمی‌تواند از تگ خارج شود", () => {
    const evil = { name: `</script><script>alert(1)</script>` };
    const out = safeJsonForScript(evil);
    expect(out).not.toContain("</script>");
    expect(out).not.toContain("<script");
    expect(out).toContain("\\u003c");
    /* JSON معتبر می‌ماند */
    expect(JSON.parse(out)).toEqual(evil);
  });

  test("متن عادی دست‌نخورده و معتبر", () => {
    const data = { name: "گوشی نمونه", price: "120000" };
    const out = safeJsonForScript(data);
    expect(JSON.parse(out)).toEqual(data);
  });

  test("U+2028/2029 (شکستن JS string) escape می‌شوند", () => {
    const out = safeJsonForScript({ a: "x\u2028y\u2029z" });
    expect(out).toContain("\\u2028");
    expect(out).toContain("\\u2029");
  });
});

describe("فاز ۸ — sanitizeStyleCss (CSS در <style>)", () => {
  test("شکستن تگ style حذف می‌شود", () => {
    const evil = ".a{color:red}</style><script>alert(1)</script>";
    const out = sanitizeStyleCss(evil);
    expect(out).not.toContain("<");
    expect(out).toContain(".a{color:red}");
  });

  test("CSS مشروع دست‌نخورده", () => {
    const css = ".bw-x{display:flex;gap:16px}@container (max-width:768px){.a{flex:1}}";
    expect(sanitizeStyleCss(css)).toBe(css);
  });

  test("کاراکترهای کنترلی حذف می‌شوند", () => {
    expect(sanitizeStyleCss(".a{color:\x00red}")).not.toContain("\x00");
  });
});
