import crypto from "crypto";

/* ================================================================
   اعتبارسنجی امن آپلود فایل — Magic Bytes، نه file.type مرورگر
   ----------------------------------------------------------------
   اصول:
   • نوع واقعی فایل از محتوای آن تشخیص داده می‌شود (signature).
   • پسوند، MIME اعلامی و محتوای واقعی باید با هم بخوانند.
   • SVG پذیرفته نمی‌شود (محتوای فعال XML → تا فراهم‌شدن sanitizer
     معتبر، upload بسته است).
   • نام ذخیره‌شده تصادفی است (crypto.randomBytes) — نام اصلی
     کاربر هرگز روی دیسک استفاده نمی‌شود.
   • فایل اجرایی/محتوای فعال از مسیر آپلود قابل اجرا نیست.
   ================================================================ */

export type SafeImageType = "jpeg" | "png" | "webp" | "gif";

export interface UploadCheckResult {
  ok: boolean;
  error?: string;
  mime?: string;
  ext?: string;
}

/** امضاهای مجاز — فقط تصاویر واقعی */
const SIGNATURES: { type: SafeImageType; mime: string; ext: string; match: (b: Buffer) => boolean }[] = [
  {
    type: "jpeg",
    mime: "image/jpeg",
    ext: "jpg",
    match: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  {
    type: "png",
    mime: "image/png",
    ext: "png",
    match: (b) =>
      b.length > 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  {
    type: "gif",
    mime: "image/gif",
    ext: "gif",
    match: (b) => b.length > 6 && b.toString("ascii", 0, 6) === "GIF87a" || b.toString("ascii", 0, 6) === "GIF89a",
  },
  {
    type: "webp",
    mime: "image/webp",
    ext: "webp",
    match: (b) =>
      b.length > 12 &&
      b.toString("ascii", 0, 4) === "RIFF" &&
      b.toString("ascii", 8, 12) === "WEBP",
  },
];

/** MIMEهای قابل اعلام (application/json sidecar ندارد) */
export const ALLOWED_MIME_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif"];

/** پسوندهای قابل ذخیره */
export const ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"];

export const MAX_UPLOAD_SIZE = 5 * 1024 * 1024; // 5MB

/** آیا محتوا SVG (یا XML عمومی) است؟ — پذیرفته نمی‌شود */
function looksLikeXmlOrSvg(buffer: Buffer): boolean {
  const head = buffer.subarray(0, 512).toString("utf8").trimStart().toLowerCase();
  return head.startsWith("<?xml") || head.startsWith("<svg") || head.startsWith("<!--") && head.includes("<svg");
}

/**
 * اعتبارسنجی کامل یک آپلود:
 *  ۱) حجم معتبر (غیرصفر و ≤ سقف)
 *  ۲) تشخیص نوع واقعی از Magic Bytes
 *  ۳) تطبیق پسوند و MIME اعلامی با محتوای واقعی
 *  ۴) رد SVG/XML و هر محتوای فعال
 */
export function validateImageUpload(input: {
  buffer: Buffer;
  declaredMime?: string | null;
  originalName?: string | null;
  maxSize?: number;
}): UploadCheckResult {
  const { buffer, declaredMime, originalName } = input;
  const maxSize = input.maxSize ?? MAX_UPLOAD_SIZE;

  if (!buffer || buffer.length === 0) {
    return { ok: false, error: "فایل خالی است" };
  }
  if (buffer.length > maxSize) {
    return { ok: false, error: `حجم فایل بیش از ${Math.round(maxSize / 1024 / 1024)} مگابایت است` };
  }

  /* محتوای متنی/XML (SVG و تقلب‌های MIME) هرگز پذیرفته نمی‌شود */
  if (looksLikeXmlOrSvg(buffer)) {
    return {
      ok: false,
      error: "فرمت SVG/XML پذیرفته نمی‌شود — فقط JPG، PNG، WebP و GIF",
    };
  }

  const detected = SIGNATURES.find((sig) => {
    try {
      return sig.match(buffer);
    } catch {
      return false;
    }
  });
  if (!detected) {
    return {
      ok: false,
      error: "محتوای فایل با هیچ‌یک از فرمت‌های مجاز (JPG، PNG، WebP، GIF) مطابقت ندارد",
    };
  }

  /* پسوند اعلامی کاربر باید با محتوای واقعی بخواند */
  const extFromName = (originalName || "").split(".").pop()?.toLowerCase()?.replace(/[^a-z0-9]/g, "") || "";
  if (extFromName) {
    const expected = detected.type === "jpeg" ? ["jpg", "jpeg"] : [detected.ext];
    if (!expected.includes(extFromName)) {
      return {
        ok: false,
        error: `پسوند فایل (${extFromName}) با محتوای واقعی (${detected.ext}) مطابقت ندارد`,
      };
    }
  }

  /* MIME اعلامی مرورگر اگر ارسال شده باشد باید بخواند (به آن اعتماد نداریم، فقط تطبیق می‌گیریم) */
  if (declaredMime && typeof declaredMime === "string" && declaredMime.trim()) {
    const declared = declaredMime.trim().toLowerCase();
    const expected = detected.type === "jpeg" ? ["image/jpeg", "image/jpg"] : [detected.mime];
    if (!expected.includes(declared)) {
      return {
        ok: false,
        error: `نوع اعلامی (${declared}) با محتوای واقعی (${detected.mime}) مطابقت ندارد`,
      };
    }
  }

  return { ok: true, mime: detected.mime, ext: detected.ext };
}

/** نام فایل امن — کاملاً تصادفی؛ نام اصلی کاربر استفاده نمی‌شود */
export function generateSafeFileName(ext: string): string {
  const safeExt = ext.toLowerCase().replace(/[^a-z0-9]/g, "");
  return `${crypto.randomBytes(16).toString("hex")}.${safeExt}`;
}
