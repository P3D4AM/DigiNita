"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { ImageIcon, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { parseVideoUrl } from "@/lib/video";
import { VideoPlayer } from "@/components/digistore/VideoPlayer";
import { ImageLightbox } from "@/components/digistore/ImageLightbox";

/* ================================================================
   جزیره گالری محصول (Phase 5.2 — فقط بخش تعاملی کلاینت است)
   همان تجربه قبلی: تعویض تصویر، سوایپ لمسی، ویدیو، لایت‌باکس
   ================================================================ */

export function ProductGallery({
  images,
  title,
  videoUrl,
}: {
  images: string[];
  title: string;
  videoUrl?: string | null;
}) {
  const [active, setActive] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const [lightbox, setLightbox] = useState<{ open: boolean; index: number }>({ open: false, index: 0 });
  const touchX = useRef<number | null>(null);
  const touchY = useRef<number | null>(null);
  const list = images.length ? images : ["/placeholder.svg"];
  const video = parseVideoUrl(videoUrl);

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative w-full aspect-square rounded-xl overflow-hidden bg-secondary/50 border border-border/50 cursor-zoom-in"
        onClick={() => { if (!showVideo) setLightbox({ open: true, index: active }); }}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; touchY.current = e.touches[0].clientY; }}
        onTouchEnd={(e) => {
          if (touchX.current == null || showVideo) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          const dy = e.changedTouches[0].clientY - (touchY.current ?? 0);
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            setActive((i) => (dx < 0 ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1)));
          }
          touchX.current = null;
        }}
      >
        {showVideo && video ? (
          <div className="absolute inset-0 bg-black grid place-items-center" onClick={(e) => e.stopPropagation()}>
            {video.kind === "file" ? (
              <VideoPlayer src={video.src} kind={video.kind} poster={list[0]} className="w-full h-full object-contain" />
            ) : (
              <div className="w-full aspect-video max-h-full">
                <VideoPlayer src={video.src} kind={video.kind} className="w-full h-full" />
              </div>
            )}
          </div>
        ) : (
          <Image
            src={list[active]}
            alt={title}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 450px"
            className="object-contain p-6"
            unoptimized
          />
        )}
        {!showVideo && (
          <span className="absolute top-2 left-2 bg-black/45 text-white backdrop-blur-sm rounded-full p-1.5 pointer-events-none" aria-hidden>
            <ImageIcon className="w-4 h-4" />
          </span>
        )}
      </div>
      {(list.length > 1 || video) && (
        <div className="flex items-center gap-2 justify-center flex-wrap">
          {video && (
            <button
              onClick={() => setShowVideo(true)}
              className={cn(
                "relative w-16 h-16 rounded-lg overflow-hidden border-2 transition-colors bg-black",
                showVideo ? "border-digi" : "border-transparent hover:border-border"
              )}
              aria-label="ویدیوی محصول"
              title="ویدیوی محصول"
            >
              <Image src={list[0]} alt="" fill sizes="64px" className="object-contain p-1 opacity-50" unoptimized />
              <span className="absolute inset-0 grid place-items-center">
                <span className="w-7 h-7 rounded-full digi-gradient text-white grid place-items-center shadow-lg">
                  <Play className="w-3.5 h-3.5 fill-white ms-0.5" />
                </span>
              </span>
            </button>
          )}
          {list.map((img, i) => (
            <button
              key={i}
              onClick={() => { setActive(i); setShowVideo(false); }}
              className={cn(
                "relative w-16 h-16 rounded-lg overflow-hidden border-2 transition-colors bg-secondary/50",
                !showVideo && i === active ? "border-digi" : "border-transparent hover:border-border"
              )}
              aria-label={`تصویر ${i + 1}`}
            >
              <Image src={img} alt="" fill sizes="64px" className="object-contain p-1" unoptimized />
            </button>
          ))}
        </div>
      )}
      <ImageLightbox
        open={lightbox.open}
        images={list}
        index={lightbox.index}
        onIndexChange={(i) => setLightbox((s) => ({ ...s, index: i }))}
        onClose={() => setLightbox((s) => ({ ...s, open: false }))}
        title={title}
      />
    </div>
  );
}
