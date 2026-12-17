"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Zap } from "lucide-react";
import { useApp } from "@/store/useApp";
import { fa, formatPrice } from "@/lib/persian";
import { ProductCard } from "./ProductCard";
import type { Product } from "@/lib/types";
import { Skeleton } from "@/components/ui/skeleton";

function useCountdown() {
  const [remaining, setRemaining] = useState({ h: 0, m: 0, s: 0 });
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      const diff = Math.max(0, end.getTime() - now.getTime());
      setRemaining({
        h: Math.floor(diff / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
        s: Math.floor((diff % 60000) / 1000),
      });
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return remaining;
}

const pad = (n: number) => String(n).padStart(2, "0");

function SectionHeader({
  title,
  more,
  onMore,
  icon,
}: {
  title: string;
  more?: string;
  onMore?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between mb-4">
      <h2 className="flex items-center gap-2 text-base sm:text-lg font-bold text-foreground">
        {icon}
        {title}
      </h2>
      {more && (
        <button
          onClick={onMore}
          className="flex items-center gap-1 text-xs sm:text-sm text-digi hover:underline"
        >
          {more}
          <ChevronLeft className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

/* ================================================================
   پیشنهاد شگفت‌انگیز — چیدمان الهام‌گرفته از دیجی‌کالا:
   سکشن گلیف روشن + هدر قرمز با شمارش معکوس + کارت‌های سفید
   ================================================================ */
export function AmazingOffers({ products }: { products: Product[] }) {
  const navigate = useApp((s) => s.navigate);
  const { h, m, s } = useCountdown();
  const scrollRef = useRef<HTMLDivElement>(null);

  const scroll = (dir: 1 | -1) => {
    scrollRef.current?.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  if (!products.length) return null;

  return (
    <section
      className="rounded-2xl p-4 sm:p-5 bg-gradient-to-l from-rose-50 via-red-50 to-rose-50 dark:from-card dark:via-card dark:to-card border border-rose-100/70 dark:border-border"
      aria-label="پیشنهاد شگفت‌انگیز"
    >
      {/* هدر — برندینگ قرمز + شمارش معکوس */}
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-2xl digi-gradient text-white grid place-items-center shadow-lg shadow-rose-500/30">
            <Zap className="w-6 h-6 fill-white" />
          </span>
          <div className="flex flex-col">
            <span className="text-digi text-base sm:text-xl font-black leading-6">پیشنهاد شگفت‌انگیز</span>
            <span className="text-rose-400 dark:text-muted-foreground text-[11px] mt-0.5">تخفیف‌های امروز دیجی‌استور</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-rose-500 dark:text-muted-foreground text-[11px] hidden sm:block">زمان باقی‌مانده</span>
          <div className="flex items-center gap-1" dir="ltr">
            {[pad(h), pad(m), pad(s)].map((t, i) => (
              <span
                key={i}
                className="bg-digi text-white rounded-lg px-2 py-1.5 text-[13px] font-bold tabular-nums shadow-sm"
              >
                {fa(t)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* کارت‌ها */}
      <div className="relative group">
        <div
          ref={scrollRef}
          className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth pb-1"
          role="list"
        >
          {products.map((p, i) => (
            <div key={p.id} role="listitem" className="w-40 sm:w-48 shrink-0">
              <ProductCard product={p} amazing priority={i < 2} />
            </div>
          ))}
          {/* مشاهده همه — کارت قرمز انتهای ردیف */}
          <button
            onClick={() => navigate({ type: "category", categoryId: "amazing", title: "پیشنهاد شگفت‌انگیز" })}
            className="w-32 sm:w-40 shrink-0 bg-white dark:bg-card hover:bg-rose-50 dark:hover:bg-card rounded-xl border border-rose-100 dark:border-border flex flex-col items-center justify-center gap-3 transition-colors"
          >
            <span className="w-12 h-12 rounded-full digi-gradient text-white flex items-center justify-center shadow-lg shadow-rose-500/30">
              <ChevronLeft className="w-6 h-6" />
            </span>
            <span className="text-digi text-xs font-black">مشاهده همه</span>
          </button>
        </div>

        <button
          onClick={() => scroll(-1)}
          className="absolute -right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-lg border border-rose-100 dark:bg-card dark:border-border flex items-center justify-center text-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:scale-110"
          aria-label="اسکرول به راست"
        >
          <ChevronLeft className="w-5 h-5 rotate-180" />
        </button>
        <button
          onClick={() => scroll(1)}
          className="absolute -left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-lg border border-rose-100 dark:bg-card dark:border-border flex items-center justify-center text-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:scale-110"
          aria-label="اسکرول به چپ"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
      </div>
    </section>
  );
}

export function ProductCarousel({
  title,
  products,
  more,
  onMore,
  icon,
  loading,
}: {
  title: string;
  products: Product[];
  more?: string;
  onMore?: () => void;
  icon?: React.ReactNode;
  loading?: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const scroll = (dir: 1 | -1) =>
    scrollRef.current?.scrollBy({ left: dir * 320, behavior: "smooth" });

  return (
    <section className="bg-card rounded-xl p-4 sm:p-5" aria-label={title}>
      <SectionHeader title={title} more={more} onMore={onMore} icon={icon} />
      <div className="relative group">
        <div ref={scrollRef} className="flex gap-3 overflow-x-auto no-scrollbar scroll-smooth pb-1">
          {loading
            ? [...Array(6)].map((_, i) => (
                <div key={i} className="w-40 sm:w-48 shrink-0">
                  <Skeleton className="aspect-square rounded-lg mb-3" />
                  <Skeleton className="h-3.5 w-full mb-2" />
                  <Skeleton className="h-3.5 w-2/3 mb-2" />
                  <Skeleton className="h-4 w-24 ms-auto" />
                </div>
              ))
            : products.map((p, i) => (
                <div key={p.id} className="w-40 sm:w-48 shrink-0">
                  <ProductCard product={p} priority={i < 2} />
                </div>
              ))}
        </div>
        {products.length > 4 && (
          <>
            <button
              onClick={() => scroll(-1)}
              className="absolute -right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-lg hidden md:flex items-center justify-center text-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:scale-110 dark:bg-card dark:border dark:border-border"
              aria-label="اسکرول به راست"
            >
              <ChevronLeft className="w-5 h-5 rotate-180" />
            </button>
            <button
              onClick={() => scroll(1)}
              className="absolute -left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white shadow-lg hidden md:flex items-center justify-center text-foreground opacity-0 group-hover:opacity-100 transition-opacity hover:scale-110 dark:bg-card dark:border dark:border-border"
              aria-label="اسکرول به چپ"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          </>
        )}
      </div>
    </section>
  );
}
