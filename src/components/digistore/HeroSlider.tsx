"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "@/store/useApp";
import { cn } from "@/lib/utils";

export interface HeroSlide {
  title: string;
  subtitle: string;
  cta: string;
  gradient: string;
  image: string;
  categoryId: string;
  badge: string;
}

export const DEFAULT_SLIDES: HeroSlide[] = [
  {
    title: "جشنواره فروش ویژه دیجی‌استور",
    subtitle: "تا ۴۰٪ تخفیف روی کالای دیجیتال",
    cta: "مشاهده تخفیف‌ها",
    gradient: "from-[#ef4056] to-[#c92d43]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/6e22c0a25381.jpg",
    categoryId: "amazing",
    badge: "فقط تا آخر هفته",
  },
  {
    title: "پرچمداران با قیمت باورنکردنی",
    subtitle: "آیفون ۱۵ پرو مکس و گلکسی S24 اولترا با هدیه ویژه",
    cta: "خرید موبایل",
    gradient: "from-[#1e1b4b] to-[#312e81]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/df16e5186f91.png",
    categoryId: "mobile",
    badge: "اورجینال و رجیستر شده",
  },
  {
    title: "خانه‌ات را هوشمند کن",
    subtitle: "لوازم خانگی برندهای معتبر با ارسال و نصب رایگان",
    cta: "مشاهده لوازم خانگی",
    gradient: "from-[#064e3b] to-[#047857]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/4d8a2a3474d5.jpg",
    categoryId: "home-appliances",
    badge: "ارسال و نصب رایگان",
  },
  {
    title: "استایل تابستانه‌ات را کامل کن",
    subtitle: "کفش، ساعت و کیف با تخفیف تا ۵۰٪",
    cta: "مد و پوشاک",
    gradient: "from-[#7c2d12] to-[#ea580c]",
    image: "https://z-cdn.chatglm.cn/image-search-mcp/images-ppt/98830ecf6d9e.jpg",
    categoryId: "fashion",
    badge: "مرجوعی رایگان ۷ روزه",
  },
];

const AUTOPLAY_MS = 5500;

/* انیمیشن ورود متن‌ها به‌صورت پلکانی */
const textContainer = {
  hidden: {},
  show: { transition: { staggerChildren: 0.09, delayChildren: 0.12 } },
};
const textItem = {
  hidden: { opacity: 0, y: 22 },
  show: { opacity: 1, y: 0, transition: { duration: 0.5, ease: "easeOut" as const } },
};

export function HeroSlider({ slides = DEFAULT_SLIDES }: { slides?: HeroSlide[] }) {
  const navigate = useApp((s) => s.navigate);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef<number | null>(null);
  const count = slides.length;

  useEffect(() => {
    if (paused || count <= 1) return;
    const t = setInterval(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => clearInterval(t);
  }, [paused, count]);

  const go = (dir: 1 | -1) => setIndex((i) => (i + dir + count) % count);

  const s = slides[index];

  return (
    <section
      className="relative rounded-xl overflow-hidden h-44 sm:h-56 lg:h-72 select-none touch-pan-y"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={(e) => { touchX.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => {
        if (touchX.current == null) return;
        const dx = e.changedTouches[0].clientX - touchX.current;
        if (Math.abs(dx) > 48) go(dx > 0 ? 1 : -1); /* کشیدن به چپ/راست با دست */
        touchX.current = null;
      }}
      aria-roledescription="carousel"
      aria-label="بنرهای تبلیغاتی"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.div
          key={index}
          initial={{ opacity: 0, x: -90, scale: 1.04 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 90, scale: 1.02 }}
          transition={{ duration: 0.55, ease: [0.32, 0.72, 0, 1] }}
          className={cn("absolute inset-0 bg-gradient-to-l", s.gradient)}
        >
          {/* حباب‌های نورانی متحرک پس‌زمینه */}
          <motion.span
            aria-hidden
            className="absolute -top-16 -left-16 w-56 h-56 rounded-full bg-white/10 blur-3xl"
            animate={{ scale: [1, 1.35, 1], opacity: [0.5, 0.9, 0.5] }}
            transition={{ repeat: Infinity, duration: 7, ease: "easeInOut" }}
          />
          <motion.span
            aria-hidden
            className="absolute bottom-[-70px] right-[12%] w-64 h-64 rounded-full bg-black/20 blur-3xl"
            animate={{ scale: [1.2, 0.95, 1.2], opacity: [0.35, 0.7, 0.35] }}
            transition={{ repeat: Infinity, duration: 9, ease: "easeInOut", delay: 1.5 }}
          />

          <div className="relative h-full max-w-[1400px] mx-auto flex items-center justify-between px-6 sm:px-12">
            <motion.div variants={textContainer} initial="hidden" animate="show" className="max-w-sm text-white z-10">
              <motion.span
                variants={textItem}
                className="inline-block text-[10px] sm:text-xs bg-white/20 backdrop-blur-sm rounded-full px-3 py-1 mb-3"
              >
                {s.badge}
              </motion.span>
              <motion.h2 variants={textItem} className="text-lg sm:text-2xl lg:text-3xl font-extrabold leading-8 mb-2">
                {s.title}
              </motion.h2>
              <motion.p variants={textItem} className="text-xs sm:text-sm text-white/80 mb-4 sm:mb-6">
                {s.subtitle}
              </motion.p>
              <motion.button
                variants={textItem}
                whileHover={{ scale: 1.06 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => navigate({ type: "category", categoryId: s.categoryId, title: s.title })}
                className="bg-white text-foreground text-xs sm:text-sm font-bold rounded-lg px-5 py-2.5 shadow-lg"
              >
                {s.cta}
              </motion.button>
            </motion.div>

            {s.image && (
              <div className="relative hidden sm:block w-40 lg:w-64 h-full">
                <motion.div
                  key={`img-${index}`}
                  initial={{ opacity: 0, x: 70, rotate: 3 }}
                  animate={{ opacity: 1, x: 0, rotate: 0 }}
                  transition={{ duration: 0.65, delay: 0.15, ease: "easeOut" }}
                  className="relative w-full h-full"
                >
                  <motion.div
                    className="w-full h-full"
                    animate={{ y: [0, -12, 0] }}
                    transition={{ repeat: Infinity, duration: 4.5, ease: "easeInOut", delay: 0.6 }}
                  >
                    <Image src={s.image} alt={s.title} fill priority sizes="(max-width: 1024px) 200px, 280px" className="object-contain drop-shadow-2xl p-4" unoptimized />
                  </motion.div>
                </motion.div>
              </div>
            )}
          </div>
        </motion.div>
      </AnimatePresence>

      {/* کنترل‌ها */}
      <button
        onClick={() => go(-1)}
        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/30 hover:bg-white/50 backdrop-blur-sm flex items-center justify-center text-white transition-colors z-10"
        aria-label="اسلاید قبلی"
      >
        <ChevronRight className="w-5 h-5" />
      </button>
      <button
        onClick={() => go(1)}
        className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/30 hover:bg-white/50 backdrop-blur-sm flex items-center justify-center text-white transition-colors z-10"
        aria-label="اسلاید بعدی"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>

      {/* نوار پیشرفت + نقاط */}
      <div className="absolute bottom-0 inset-x-0 z-10">
        <div className="flex items-center justify-center gap-1.5 pb-3">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => setIndex(i)}
              className={cn(
                "h-1.5 rounded-full transition-all",
                i === index ? "w-6 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80"
              )}
              aria-label={`اسلاید ${i + 1}`}
            />
          ))}
        </div>
        <div className="h-1 bg-white/20">
          {!paused && (
            <motion.div
              key={`bar-${index}`}
              className="h-full bg-white/90"
              initial={{ width: "0%" }}
              animate={{ width: "100%" }}
              transition={{ duration: AUTOPLAY_MS / 1000, ease: "linear" }}
            />
          )}
        </div>
      </div>
    </section>
  );
}
