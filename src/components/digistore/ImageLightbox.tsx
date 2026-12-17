"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, Minus, Plus, RefreshCcw, X, ZoomIn } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { cn } from "@/lib/utils";
import { fa } from "@/lib/persian";

/* ================================================================
   لایت‌باکس تصاویر — باز شدن با لمس + پینچ‌زوم + پن + سوایپ
   - دو انگشت: بزرگ‌نمایی (پینچ) و جابجایی (پن)
   - دابل‌تپ: زوم ۲.۵ برابر در محل لمس / بازگشت
   - یک انگشت در حالت عادی: کشیدن به چپ/راست → عکس بعدی/قبلی
   - یک انگشت به پایین در حالت عادی: بستن
   - دسکتاپ: اسکرول‌ماوس زوم، درگ ماوس پن، کلیدهای جهت‌دار و Esc
   ================================================================ */

const MAX_SCALE = 5;
const MIN_SCALE = 1;
const DOUBLE_TAP_SCALE = 2.5;

export function ImageLightbox({
  images,
  index,
  onIndexChange,
  open,
  onClose,
  title = "تصویر محصول",
}: {
  images: string[];
  index: number;
  onIndexChange: (i: number) => void;
  open: boolean;
  onClose: () => void;
  title?: string;
}) {
  const [scale, setScale] = useState(1);
  const [tx, setTx] = useState(0);
  const [ty, setTy] = useState(0);
  /* مقدار زندهٔ بزرگ‌نمایی — برای خواندن در همان لحظهٔ رویداد (بدون stale closure) */
  const scaleRef = useRef(1);
  const setScaleLive = (v: number) => { scaleRef.current = v; setScale(v); };
  /* مرجع وضعیت لمس — بدون رندر اضافه */
  const pinch = useRef<{ dist: number; scale: number; mx: number; my: number; tx: number; ty: number } | null>(null);
  const drag = useRef<{ x: number; y: number; tx: number; ty: number; time: number; moved: boolean } | null>(null);
  const lastTap = useRef(0);
  const list = images.length ? images : ["/placeholder.svg"];
  const count = list.length;
  const safeIndex = Math.min(Math.max(index, 0), count - 1);

  const reset = useCallback(() => {
    scaleRef.current = 1;
    setScale(1);
    setTx(0);
    setTy(0);
  }, []);

  /* بازنشانی بزرگ‌نمایی هنگام باز شدن یا تغییر تصویر (الگوی derived-state بدون effect) */
  const [prevKey, setPrevKey] = useState("");
  const viewKey = `${open ? 1 : 0}:${safeIndex}`;
  if (prevKey !== viewKey) {
    setPrevKey(viewKey);
    setScale(1);
    setTx(0);
    setTy(0);
  }

  /* همگام‌سازی مقدار زندهٔ زوم با state (خواندن ایمن در رویدادها) */
  useEffect(() => {
    scaleRef.current = scale;
  }, [scale]);

  /* کلیدهای کیبورد */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onIndexChange((safeIndex + 1) % count);
      if (e.key === "ArrowRight") onIndexChange((safeIndex - 1 + count) % count);
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, safeIndex, count, onClose, onIndexChange]);

  const go = (dir: 1 | -1) => onIndexChange((safeIndex + dir + count) % count);

  /* ---------- پینچ‌زوم (دو انگشت) ---------- */
  const touchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const [a, b] = [e.touches[0], e.touches[1]];
      pinch.current = {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        scale: scaleRef.current,
        mx: (a.clientX + b.clientX) / 2,
        my: (a.clientY + b.clientY) / 2,
        tx, ty,
      };
      drag.current = null;
    } else if (e.touches.length === 1) {
      const t = e.touches[0];
      /* تشخیص دابل‌تپ */
      const now = Date.now();
      if (now - lastTap.current < 300 && !drag.current?.moved) {
        if (scaleRef.current > 1.05) reset();
        else {
          setScaleLive(DOUBLE_TAP_SCALE);
          const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
          const cx = rect.left + rect.width / 2;
          const cy = rect.top + rect.height / 2;
          setTx((t.clientX - cx) * (1 - DOUBLE_TAP_SCALE));
          setTy((t.clientY - cy) * (1 - DOUBLE_TAP_SCALE));
        }
        lastTap.current = 0;
      } else {
        lastTap.current = now;
      }
      drag.current = { x: t.clientX, y: t.clientY, tx, ty, time: now, moved: false };
    }
  };

  const touchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinch.current) {
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const mx = (a.clientX + b.clientX) / 2;
      const my = (a.clientY + b.clientY) / 2;
      const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, (pinch.current.scale * dist) / pinch.current.dist));
      setScaleLive(next);
      setTx(pinch.current.tx + (mx - pinch.current.mx));
      setTy(pinch.current.ty + (my - pinch.current.my));
    } else if (e.touches.length === 1 && drag.current) {
      const t = e.touches[0];
      const dx = t.clientX - drag.current.x;
      const dy = t.clientY - drag.current.y;
      if (Math.abs(dx) > 6 || Math.abs(dy) > 6) drag.current.moved = true;
      if (scaleRef.current > 1.05) {
        /* پن در حالت زوم */
        e.preventDefault();
        setTx(drag.current.tx + dx);
        setTy(drag.current.ty + dy);
      }
    }
  };

  const touchEnd = (e: React.TouchEvent) => {
    if (pinch.current && e.touches.length < 2) {
      if (scaleRef.current < 1.05) reset();
      pinch.current = null;
      return;
    }
    if (drag.current) {
      const t = e.changedTouches[0];
      const dx = t.clientX - drag.current.x;
      const dy = t.clientY - drag.current.y;
      const dt = Date.now() - drag.current.time;
      const fast = dt < 350;
      if (scaleRef.current <= 1.05) {
        /* سوایپ افقی → عکس بعدی/قبلی (کشیدن دست روی عکس) */
        if (dx < -55 || (fast && dx < -30)) go(1);
        else if (dx > 55 || (fast && dx > 30)) go(-1);
        /* سوایپ عمودی به پایین → بستن */
        else if (dy > 110) {
          onClose();
          return;
        }
      } else {
        /* محدود کردن پن تا تصویر از صفحه خارج نشود */
        const lim = 240 * (scaleRef.current - 1);
        setTx((v) => Math.min(lim, Math.max(-lim, v)));
        setTy((v) => Math.min(lim, Math.max(-lim, v)));
      }
      drag.current = null;
    }
  };

  /* ---------- زوم با اسکرول‌ماوس (دسکتاپ) ---------- */
  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scaleRef.current * (e.deltaY < 0 ? 1.15 : 0.87)));
    if (next <= 1.01) reset();
    else setScaleLive(next);
  };

  const zoomBy = (f: number) => {
    const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, scaleRef.current * f));
    if (next <= 1.01) reset();
    else setScaleLive(next);
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] bg-black/92 backdrop-blur-sm flex flex-col"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          {/* هدر: شمارنده + دکمه‌ها */}
          <div className="flex items-center justify-between px-4 py-3 text-white shrink-0">
            <span className="text-xs sm:text-sm text-white/70 tnum">
              {fa(safeIndex + 1)} از {fa(count)}
            </span>
            <div className="flex items-center gap-2">
              <button onClick={() => zoomBy(1.3)} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center transition-colors" aria-label="بزرگ‌نمایی">
                <Plus className="w-4.5 h-4.5" />
              </button>
              <button onClick={() => zoomBy(1 / 1.3)} className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center transition-colors" aria-label="کوچک‌نمایی">
                <Minus className="w-4.5 h-4.5" />
              </button>
              <button onClick={reset} className={cn("w-9 h-9 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center transition-colors", scale === 1 && "opacity-40 pointer-events-none")} aria-label="بازنشانی بزرگ‌نمایی">
                <RefreshCcw className="w-4 h-4" />
              </button>
              <button onClick={onClose} className="w-9 h-9 rounded-full bg-white/10 hover:bg-digi flex items-center justify-center transition-colors" aria-label="بستن">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* ناحیه اصلی تصویر */}
          <div
            className="flex-1 relative overflow-hidden touch-none cursor-grab active:cursor-grabbing"
            onTouchStart={touchStart}
            onTouchMove={touchMove}
            onTouchEnd={touchEnd}
            onWheel={onWheel}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={safeIndex}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.22 }}
                drag={scale > 1.05 ? true : false}
                dragMomentum={false}
                className="absolute inset-0 flex items-center justify-center p-4 sm:p-10"
              >
                <img
                  src={list[safeIndex]}
                  alt={`${title} — تصویر ${fa(safeIndex + 1)}`}
                  draggable={false}
                  className="max-w-full max-h-full object-contain select-none transition-transform duration-75 ease-out"
                  style={{ transform: `translate(${tx}px, ${ty}px) scale(${scale})` }}
                />
              </motion.div>
            </AnimatePresence>

            {/* فلش‌های ناوبری */}
            {count > 1 && scale <= 1.05 && (
              <>
                <button onClick={() => go(-1)} className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center backdrop-blur-sm transition-colors" aria-label="تصویر قبلی">
                  <ChevronRight className="w-6 h-6" />
                </button>
                <button onClick={() => go(1)} className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-white/15 hover:bg-white/30 text-white flex items-center justify-center backdrop-blur-sm transition-colors" aria-label="تصویر بعدی">
                  <ChevronLeft className="w-6 h-6" />
                </button>
              </>
            )}

            {/* راهنمای ژست */}
            {scale <= 1.05 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-2 text-white/70 text-[10px] sm:text-[11px] bg-white/10 rounded-full px-3.5 py-1.5 backdrop-blur-sm pointer-events-none"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                دو انگشت = بزرگ‌نمایی · کشیدن به چپ/راست = عکس بعدی
              </motion.div>
            )}
          </div>

          {/* نوار بندانگشتی‌ها */}
          {count > 1 && scale <= 1.05 && (
            <div className="shrink-0 flex items-center justify-center gap-2 px-4 py-3 overflow-x-auto max-w-full">
              {list.map((img, i) => (
                <button
                  key={i}
                  onClick={() => onIndexChange(i)}
                  className={cn(
                    "relative w-14 h-14 rounded-lg overflow-hidden border-2 transition-all shrink-0",
                    i === safeIndex ? "border-digi scale-105" : "border-white/20 opacity-60 hover:opacity-100"
                  )}
                  aria-label={`تصویر ${fa(i + 1)}`}
                >
                  <Image src={img} alt="" fill sizes="56px" className="object-contain p-0.5" unoptimized />
                </button>
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
