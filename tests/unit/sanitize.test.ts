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
