"use client";

/* ================================================================
   VideoPlayer — پلیر ویدیوی محصول (مشترک بین صفحه کالا و فرم‌ها)
   - file:    تگ <video> بومی با کنترل کامل
   - youtube: iframe امبد یوتیوب
   - aparat:  iframe امبد آپارات
   ================================================================ */

export function VideoPlayer({
  src,
  kind,
  poster,
  className,
}: {
  src: string;
  kind: "file" | "youtube" | "aparat";
  poster?: string;
  className?: string;
}) {
  if (kind === "file") {
    return (
      <video
        src={src}
        poster={poster}
        controls
        playsInline
        preload="metadata"
        className={className}
      />
    );
  }

  return (
    <iframe
      src={src}
      title="ویدیوی محصول"
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
      allowFullScreen
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      className={className}
    />
  );
}
