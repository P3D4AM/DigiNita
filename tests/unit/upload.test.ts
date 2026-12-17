/* ================================================================
   فاز امنیتی — تست واحد: اعتبارسنجی آپلود (Magic Bytes)
   سناریوها:
   • فایل جعلی با MIME دست‌کاری‌شده رد می‌شود
   • SVG (حتی با MIME درست) رد می‌شود
   • پسوند با محتوای واقعی تطبیق داده می‌شود
   • نام ذخیره تصادفی است
   ================================================================ */
import { describe, expect, test } from "bun:test";
import {
  validateImageUpload,
  generateSafeFileName,
  MAX_UPLOAD_SIZE,
  ALLOWED_MIME_TYPES,
} from "../../src/lib/upload";

/* نمونه‌های واقعی امضا */
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("IHDR" + "0".repeat(40)),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40, 1)]);
const GIF = Buffer.from("GIF89a" + "0".repeat(20));
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 ")]);

describe("validateImageUpload — تشخیص محتوای واقعی", () => {
  test("PNG واقعی با MIME/پسوند درست پذیرفته می‌شود", () => {
    const r = validateImageUpload({ buffer: PNG, declaredMime: "image/png", originalName: "a.png" });
    expect(r.ok).toBe(true);
    expect(r.ext).toBe("png");
    expect(r.mime).toBe("image/png");
  });

  test("JPEG با پسوند jpg و jpeg هر دو پذیرفته", () => {
    expect(validateImageUpload({ buffer: JPEG, declaredMime: "image/jpeg", originalName: "a.jpg" }).ok).toBe(true);
    expect(validateImageUpload({ buffer: JPEG, declaredMime: "image/jpeg", originalName: "a.jpeg" }).ok).toBe(true);
  });

  test("GIF و WebP پذیرفته", () => {
    expect(validateImageUpload({ buffer: GIF, declaredMime: "image/gif", originalName: "a.gif" }).ok).toBe(true);
    expect(validateImageUpload({ buffer: WEBP, declaredMime: "image/webp", originalName: "a.webp" }).ok).toBe(true);
  });

  test("فایل متنی جعلی با نام png و MIME image/png رد می‌شود", () => {
    const fake = Buffer.from("<?php echo 'shell'; ?> " + "A".repeat(100));
    const r = validateImageUpload({ buffer: fake, declaredMime: "image/png", originalName: "shell.png" });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("مطابقت ندارد");
  });

  test("payload جاوااسکریپت با امضای PNG رد نمی‌شود اما پسوند غلط رد می‌شود", () => {
    /* محتوای باینری PNG با پسوند html → پسوند مطابقت ندارد */
    const r = validateImageUpload({ buffer: PNG, declaredMime: "image/png", originalName: "a.html" });
    expect(r.ok).toBe(false);
  });

  test("MIME اعلامی با محتوا نخواند → رد (file.type جعلی)", () => {
    const r = validateImageUpload({ buffer: PNG, declaredMime: "image/svg+xml", originalName: "a.png" });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("نوع اعلامی");
  });

  test("SVG پذیرفته نمی‌شود (محتوای فعال)", () => {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><circle r="1"/></svg>`);
    expect(validateImageUpload({ buffer: svg, declaredMime: "image/svg+xml", originalName: "a.svg" }).ok).toBe(false);
  });

  test("SVG مخرب با MIME تصویری هم رد می‌شود", () => {
    const svg = Buffer.from(`<?xml version="1.0"?><svg><script>alert(document.cookie)</script></svg>`);
    expect(validateImageUpload({ buffer: svg, declaredMime: "image/png", originalName: "evil.png" }).ok).toBe(false);
  });

  test("SVG با تگ script داخل data URL ساختاری هم رد", () => {
    const svg = Buffer.from(`<svg><foreignObject><script>fetch('http://x')</script></foreignObject></svg>`);
    expect(validateImageUpload({ buffer: svg, declaredMime: "image/webp", originalName: "x.webp" }).ok).toBe(false);
  });

  test("GIF واقعی با پسوند png رد می‌شود (تطبیق پسوند/محتوا)", () => {
    const r = validateImageUpload({ buffer: GIF, declaredMime: "image/gif", originalName: "a.png" });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("پسوند");
  });

  test("فایل خالی رد می‌شود", () => {
    expect(validateImageUpload({ buffer: Buffer.alloc(0), declaredMime: "image/png", originalName: "a.png" }).ok).toBe(false);
  });

  test("فایل بزرگ‌تر از سقف رد می‌شود", () => {
    const big = Buffer.concat([PNG, Buffer.alloc(2048)]);
    const r = validateImageUpload({ buffer: big, declaredMime: "image/png", originalName: "a.png", maxSize: 1024 });
    expect(r.ok).toBe(false);
    expect(r.error).toContain("حجم");
  });

  test("سقف پیش‌فرض ۵ مگابایت است", () => {
    expect(MAX_UPLOAD_SIZE).toBe(5 * 1024 * 1024);
  });

  test("SVG در فهرست MIME مجاز نیست", () => {
    expect(ALLOWED_MIME_TYPES).not.toContain("image/svg+xml");
  });
});

describe("generateSafeFileName — نام تصادفی امن", () => {
  test("کاملاً تصادفی و بدون نام کاربر", () => {
    const a = generateSafeFileName("png");
    const b = generateSafeFileName("png");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[a-f0-9]{32}\.png$/);
  });

  test("پسوند ورودی پاک‌سازی می‌شود (فقط حروف/ارقام)", () => {
    const name = generateSafeFileName("p.ng!?");
    expect(name).toMatch(/^[a-f0-9]{32}\.png$/); /* کاراکترهای غیرمجاز حذف شدند */
  });
});
