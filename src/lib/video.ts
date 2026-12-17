/* ================================================================
   پارسر لینک ویدیو — مشترک بین صفحه محصول و فرم‌های ادمین/فروشنده
   سه نوع پشتیبانی می‌شود:
   - file:    لینک مستقیم فایل ویدیو (mp4 / webm / …) → تگ <video>
   - youtube: لینک یوتیوب (watch / youtu.be / shorts / embed) → iframe
   - aparat:  لینک آپارات (/v/xxx یا embed) → iframe
   ================================================================ */

export type ParsedVideo = {
  kind: "file" | "youtube" | "aparat";
  src: string;
  /** برچسب فارسی نوع ویدیو برای نمایش در UI */
  label: string;
};

export function parseVideoUrl(url?: string | null): ParsedVideo | null {
  if (!url) return null;
  const u = url.trim();
  if (!u || !/^https?:\/\//i.test(u)) return null;

  /* یوتیوب — watch?v= / youtu.be / shorts / embed / live */
  const yt = u.match(
    /(?:youtube(?:-nocookie)?\.com\/(?:watch\?[^#]*v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([\w-]{6,})/i
  );
  if (yt) {
    return {
      kind: "youtube",
      src: `https://www.youtube.com/embed/${yt[1]}`,
      label: "یوتیوب",
    };
  }

  /* آپارات — aparat.com/v/XXX یا لینک امبد آماده */
  const ap =
    u.match(/aparat\.com\/v\/([\w-]+)/i) ||
    u.match(/aparat\.com\/video\/video\/embed\/videohash\/([\w-]+)/i) ||
    u.match(/aparat\.com\/video\/video\/videohash\/([\w-]+)/i);
  if (ap) {
    return {
      kind: "aparat",
      src: `https://www.aparat.com/video/video/embed/videohash/${ap[1]}/vt/frame`,
      label: "آپارات",
    };
  }

  /* فایل مستقیم — با یا بدون پسوند (بعضی CDNها پسوند ندارند) */
  return { kind: "file", src: u, label: "فایل ویدیو" };
}

/** آیا لینک، ویدیوی قابل پخش است؟ (برای اعتبارسنجی فرم) */
export function isValidVideoUrl(url?: string | null): boolean {
  return parseVideoUrl(url) !== null;
}
