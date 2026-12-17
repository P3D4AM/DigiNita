"use client";

/* ================================================================
   صفحه‌ساز v2 — کتابخانه ویجت‌ها (۲۶ المان در ۴ دسته)
   هر ویجت: کامپوننت رندر + متادیتا (شِمای تنظیمات Inspector)
   رندر مشترک سایت عمومی و بوم ویرایش ادمین است.
   ================================================================ */
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { motion, useInView } from "framer-motion";
import {
  BadgeCheck, ChevronLeft, Clock, CreditCard, Eye, Flame, Package2, RotateCcw, TrendingUp, Truck, Zap, Star, Timer,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useApp } from "@/store/useApp";
import { urlToView } from "@/lib/routes";
import { fa, formatPrice } from "@/lib/persian";
import { sanitizeHtml } from "@/lib/sanitize";
import { parseVideoUrl } from "@/lib/video";
import { VideoPlayer } from "@/components/digistore/VideoPlayer";
import { HeroSlider, DEFAULT_SLIDES } from "@/components/digistore/HeroSlider";
import { AmazingOffers, ProductCarousel } from "@/components/digistore/AmazingOffers";
import { ProductCard } from "@/components/digistore/ProductCard";
import { Reveal } from "@/components/digistore/page-blocks";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import type { BuilderCtx, DynamicCtx, SmartLink, WidgetNode } from "./types";
import { linkHref } from "./types";
import { pickProducts } from "./data";

export interface WidgetRenderProps {
  w: WidgetNode;
  ctx: BuilderCtx;
  mode: "public" | "edit";
  /** هسته‌های پویا — فقط در قالب صفحات سیستمی پر می‌شود */
  dynamic?: DynamicCtx;
}

/* ---------- آیکن‌های قابل انتخاب ---------- */
export const WIDGET_ICONS: Record<string, LucideIcon> = {
  TrendingUp, Eye, Clock, Zap, Flame, Star, Timer,
  Package2, BadgeCheck, CreditCard, RotateCcw, Truck,
};

/* ---------- لینک با ناوبری SPA + href خزشی ---------- */
function SmartA({
  link, className, children,
}: { link?: SmartLink | null; className?: string; children: React.ReactNode }) {
  const href = linkHref(link);
  const navigate = useApp((s) => s.navigate);
  if (!href) return <span className={className}>{children}</span>;
  const onClick = (e: React.MouseEvent) => {
    /* ناوبری نرم SPA برای مسیرهای داخلی — بدون reload */
    if (href.startsWith("/") && !href.startsWith("//")) {
      const view = urlToView(href, "");
      if (view) {
        e.preventDefault();
        navigate(view);
      }
    }
  };
  return (
    <a href={href} className={className} onClick={onClick}>
      {children}
    </a>
  );
}

/* ---------- انیمیشن ورود ---------- */
const ANIM: Record<string, { initial: any; whileInView: any }> = {
  "fade-up": { initial: { opacity: 0, y: 26 }, whileInView: { opacity: 1, y: 0 } },
  fade: { initial: { opacity: 0 }, whileInView: { opacity: 1 } },
  zoom: { initial: { opacity: 0, scale: 0.92 }, whileInView: { opacity: 1, scale: 1 } },
  "slide-right": { initial: { opacity: 0, x: 36 }, whileInView: { opacity: 1, x: 0 } },
  "slide-left": { initial: { opacity: 0, x: -36 }, whileInView: { opacity: 1, x: 0 } },
};
function Anim({ w, children }: { w: WidgetNode; children: React.ReactNode }) {
  const a = w.style.animation && w.style.animation !== "none" ? ANIM[w.style.animation] : null;
  if (!a) return <>{children}</>;
  return (
    <motion.div
      initial={a.initial}
      whileInView={a.whileInView}
      viewport={{ once: true, margin: "-36px" }}
      transition={{ duration: 0.55, delay: parseFloat(w.style.animationDelay || "0") || 0, ease: "easeOut" }}
    >
      {children}
    </motion.div>
  );
}

/* ---------- گرادیان‌های آماده اسلایدر ---------- */
export const GRADIENT_PRESETS = [
  { value: "linear-gradient(135deg, #ec4899, #f43f5e)", label: "صورتی سرخ" },
  { value: "linear-gradient(135deg, #6366f1, #8b5cf6)", label: "بنفش" },
  { value: "linear-gradient(135deg, #06b6d4, #3b82f6)", label: "آبی" },
  { value: "linear-gradient(135deg, #10b981, #14b8a6)", label: "سبز" },
  { value: "linear-gradient(135deg, #f59e0b, #f97316)", label: "نارنجی" },
  { value: "linear-gradient(135deg, #64748b, #334155)", label: "خاکستری" },
];

/* ================================================================
   ۱) عنوان
   ================================================================ */
function WHeading({ w }: WidgetRenderProps) {
  const { text = "عنوان", tag = "h2" } = w.props;
  const Tag = (["h1", "h2", "h3", "h4"] as const).includes(tag) ? tag : "h2";
  const inner = <Tag className="font-extrabold leading-snug">{text}</Tag>;
  return <div className="w-full"><Anim w={w}>{inner}</Anim></div>;
}

/* ================================================================
   ۲) متن غنی
   ================================================================ */
function WRichText({ w }: WidgetRenderProps) {
  const { html = "<p>متن خود را از تب «محتوا» ویرایش کنید…</p>" } = w.props;
  return (
    <Anim w={w}>
      <div className="rich-text w-full text-[15px] leading-8 text-foreground/85" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
    </Anim>
  );
}

/* ================================================================
   ۳) تصویر
   ================================================================ */
function WImage({ w }: WidgetRenderProps) {
  const { src = "", alt = "", width = 800 } = w.props;
  if (!src) {
    return (
      <div className="w-full aspect-[16/9] rounded-xl bg-muted/40 border border-dashed border-border flex items-center justify-center text-muted-foreground text-sm">
        تصویر را از تب «محتوا» انتخاب کنید
      </div>
    );
  }
  return (
    <Anim w={w}>
      <div className="relative w-full overflow-hidden" style={{ borderRadius: w.style.radius || "12px" }}>
        <SmartA link={w.props.link}>
          <Image src={src} alt={alt || "تصویر"} width={Number(width) || 800} height={(Number(width) || 800) * 0.625} className="w-full h-auto object-cover" unoptimized />
        </SmartA>
      </div>
    </Anim>
  );
}

/* ================================================================
   ۴) دکمه
   ================================================================ */
function WButton({ w }: WidgetRenderProps) {
  const { text = "کلیک کنید", size = "lg", variant = "solid" } = w.props;
  const sizes: Record<string, string> = { sm: "px-4 py-1.5 text-xs", md: "px-5 py-2.5 text-sm", lg: "px-7 py-3 text-[15px]" };
  const variants: Record<string, string> = {
    solid: "digi-gradient text-white shadow-md hover:shadow-lg hover:brightness-110",
    outline: "border-2 border-digi text-digi hover:bg-digi/5",
    soft: "bg-digi/10 text-digi hover:bg-digi/20",
    dark: "bg-foreground text-background hover:opacity-85",
  };
  return (
    <div className="w-full flex" style={{ justifyContent: w.style.textAlign === "center" ? "center" : w.style.textAlign === "left" ? "flex-start" : "flex-end" }}>
      <Anim w={w}>
        <SmartA link={w.props.link}>
          <span className={cn("inline-flex items-center gap-2 rounded-full font-bold transition-all cursor-pointer", sizes[size] || sizes.lg, variants[variant] || variants.solid)}>
            {text}
          </span>
        </SmartA>
      </Anim>
    </div>
  );
}

/* ================================================================
   ۵) ویدیو
   ================================================================ */
function WVideo({ w }: WidgetRenderProps) {
  const { url = "", poster = "" } = w.props;
  const parsed = parseVideoUrl(url);
  if (!parsed) {
    return (
      <div className="w-full aspect-video rounded-xl bg-muted/40 border border-dashed border-border flex items-center justify-center text-muted-foreground text-sm">
        لینک ویدیو (یوتیوب / آپارات / mp4) را از تب «محتوا» وارد کنید
      </div>
    );
  }
  return (
    <Anim w={w}>
      <div className="w-full overflow-hidden" style={{ borderRadius: w.style.radius || "12px" }}>
        <VideoPlayer src={parsed.src} kind={parsed.kind} poster={poster || undefined} className="w-full aspect-video" />
      </div>
    </Anim>
  );
}

/* ================================================================
   ۶) جعبه ویژگی (repeater)
   ================================================================ */
function WFeatureBox({ w }: WidgetRenderProps) {
  const items: { icon: string; title: string; text: string }[] = w.props.items || [];
  const list = items.length ? items : [{ icon: "BadgeCheck", title: "ویژگی", text: "توضیح ویژگی" }];
  return (
    <Anim w={w}>
      <div className={cn("grid gap-4", `grid-cols-1 ${list.length > 1 ? "sm:grid-cols-2" : ""} ${list.length > 2 ? "lg:grid-cols-" + Math.min(4, list.length) : ""}`)}>
        {list.map((it, i) => {
          const Icon = WIDGET_ICONS[it.icon] || BadgeCheck;
          return (
            <div key={i} className="bg-card rounded-xl border border-border/70 p-5 hover:shadow-md transition-shadow">
              <span className="w-11 h-11 rounded-xl digi-gradient flex items-center justify-center text-white mb-3">
                <Icon className="w-5.5 h-5.5" />
              </span>
              <h4 className="font-bold text-[15px] mb-1.5">{it.title}</h4>
              <p className="text-[13px] leading-6 text-muted-foreground">{it.text}</p>
            </div>
          );
        })}
      </div>
    </Anim>
  );
}

/* ================================================================
   ۷) کد HTML
   ================================================================ */
function WHtml({ w }: WidgetRenderProps) {
  const { html = "" } = w.props;
  if (!html) return <div className="p-4 rounded-xl bg-muted/30 text-xs text-muted-foreground">کد HTML را از تب «محتوا» وارد کنید</div>;
  return <div className="w-full" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />;
}

/* ================================================================
   ۸) اسلایدر اصلی
   ================================================================ */
function WHeroSlider({ w }: WidgetRenderProps) {
  const slides = w.props.slides?.length ? w.props.slides : DEFAULT_SLIDES;
  return <HeroSlider slides={slides} />;
}

/* ================================================================
   ۹) پیشنهاد شگفت‌انگیز
   ================================================================ */
function WAmazing({ w, ctx }: WidgetRenderProps) {
  return (
    <Anim w={w}>
      <AmazingOffers products={ctx.amazing} />
    </Anim>
  );
}

/* ================================================================
   ۱۰) کاروسل محصولات
   ================================================================ */
const CAROUSEL_ICONS: Record<string, LucideIcon> = { TrendingUp, Eye, Clock, Zap, Flame, Star };
function WCarousel({ w, ctx }: WidgetRenderProps) {
  const { title = "پرفروش‌ترین کالاها", source = "bestseller", icon = "TrendingUp" } = w.props;
  const Icon = CAROUSEL_ICONS[icon] || TrendingUp;
  const products = pickProducts(ctx, source);
  return (
    <Anim w={w}>
      <ProductCarousel
        title={title}
        products={products}
        icon={<Icon className="w-5 h-5 text-digi" />}
        loading={ctx.loading}
      />
    </Anim>
  );
}

/* ================================================================
   ۱۱) شبکه محصولات
   ================================================================ */
function WProductGrid({ w, ctx }: WidgetRenderProps) {
  const { title = "جدیدترین کالاها", source = "newest", count = 8, columns = 4 } = w.props;
  const products = pickProducts(ctx, source).slice(0, Number(count) || 8);
  const cols = Number(columns) || 4;
  const gridCls =
    cols === 2 ? "grid-cols-1 sm:grid-cols-2" :
    cols === 3 ? "grid-cols-2 sm:grid-cols-3" :
    cols === 5 ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5" :
    "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4";
  return (
    <div className="w-full">
      {title && (
        <Anim w={w}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base sm:text-lg font-extrabold flex items-center gap-2">
              <Flame className="w-5 h-5 text-digi" />{title}
            </h2>
          </div>
        </Anim>
      )}
      <div className={cn("grid gap-2.5", gridCls)}>
        {products.map((p, i) => <ProductCard key={p.id} product={p} priority={i < 2} />)}
      </div>
      {ctx.loading && products.length === 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => <div key={i} className="block-skeleton aspect-[3/4] rounded-xl" />)}
        </div>
      )}
    </div>
  );
}

/* ================================================================
   ۱۲) دایره‌های دسته‌بندی
   ================================================================ */
function WCategoryCircles({ w, ctx }: WidgetRenderProps) {
  const { title = "خرید بر اساس دسته‌بندی" } = w.props;
  const parents = ctx.categories.filter((c) => !c.parentId);
  const kids = ctx.categories.filter((c) => c.parentId);
  const items = parents.map((p) => {
    const children = kids.filter((k) => k.parentId === p.id);
    const img = ctx.all.find((prod) => children.some((k) => k.id === prod.categoryId))?.images?.[0];
    return { ...p, image: p.image || img };
  });
  return (
    <Anim w={w}>
      <section className="bg-card rounded-xl px-4 py-5">
        {title && <h2 className="text-base sm:text-lg font-extrabold mb-5">{title}</h2>}
        <div className="flex flex-wrap justify-around gap-y-5">
          {items.map((c) => (
            <a key={c.id} href={`/category/${encodeURIComponent(c.id)}`} className="group flex flex-col items-center gap-2.5 w-[76px] sm:w-[92px]">
              <span className="relative w-14 h-14 sm:w-[68px] sm:h-[68px] rounded-full border-2 border-muted group-hover:border-digi group-hover:shadow-[0_0_0_4px_var(--digi-soft)] transition-all overflow-hidden bg-muted/50 flex items-center justify-center text-2xl">
                {c.image
                  ? <Image src={c.image} alt={c.title} fill sizes="68px" className="object-cover" unoptimized />
                  : (c.icon || "🛍️")}
              </span>
              <span className="text-[11px] sm:text-xs text-foreground/80 group-hover:text-digi font-medium leading-4 text-center line-clamp-2">{c.title}</span>
            </a>
          ))}
        </div>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۱۳) کارت دسته‌ها
   ================================================================ */
function WCategoryCards({ w, ctx }: WidgetRenderProps) {
  const { title = "دسته‌بندی‌های فروشگاه", count = 6 } = w.props;
  const items = ctx.categories.filter((c) => !c.parentId).slice(0, Number(count) || 6);
  return (
    <Anim w={w}>
      <section>
        {title && <h2 className="text-base sm:text-lg font-extrabold mb-4">{title}</h2>}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {items.map((c) => (
            <a key={c.id} href={`/category/${encodeURIComponent(c.id)}`} className="group bg-card border border-border/70 rounded-xl p-4 text-center hover:border-digi hover:shadow-md transition-all">
              <span className="text-3xl block mb-2">{c.icon || "🛍️"}</span>
              <span className="text-xs font-bold group-hover:text-digi">{c.title}</span>
              {typeof c.productCount === "number" && (
                <span className="block text-[10px] text-muted-foreground mt-1">{fa(c.productCount)} کالا</span>
              )}
            </a>
          ))}
        </div>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۱۴) بنر دوتایی
   ================================================================ */
function WBannerDuo({ w }: WidgetRenderProps) {
  const banners: { image: string; link?: SmartLink; badge?: string }[] = w.props.banners || [];
  const list = banners.slice(0, 2);
  if (!list.length) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {[0, 1].map((i) => (
          <div key={i} className="aspect-[2/1] rounded-xl bg-muted/40 border border-dashed border-border flex items-center justify-center text-muted-foreground text-sm">بنر {i + 1}</div>
        ))}
      </div>
    );
  }
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {list.map((b, i) => (
        <SmartA key={i} link={b.link} className="group relative block aspect-[2/1] rounded-xl overflow-hidden banner-shimmer">
          {b.image
            ? <Image src={b.image} alt={b.badge || "بنر"} fill sizes="(max-width:640px) 100vw, 50vw" className="object-cover group-hover:scale-105 transition-transform duration-700" unoptimized />
            : <div className="absolute inset-0 digi-gradient" />}
          {b.badge && (
            <span className="absolute bottom-3 right-3 bg-black/45 backdrop-blur text-white text-xs font-bold px-3 py-1.5 rounded-full">{b.badge}</span>
          )}
        </SmartA>
      ))}
    </div>
  );
}

/* ================================================================
   ۱۵) CTA
   ================================================================ */
function WCta({ w }: WidgetRenderProps) {
  const { title = "حراج پایان فصل", subtitle = "بیش از ۵۰۰ کالا با تخفیف‌های باورنکردنی", ctaText = "مشاهده همه" } = w.props;
  return (
    <Anim w={w}>
      <section className="relative overflow-hidden rounded-2xl digi-gradient-anim p-6 sm:p-9 text-white text-center">
        <h2 className="text-xl sm:text-3xl font-black mb-3">{title}</h2>
        <p className="text-sm sm:text-base text-white/85 max-w-xl mx-auto leading-7 mb-6">{subtitle}</p>
        <SmartA link={w.props.link}>
          <span className="inline-flex items-center gap-2 bg-white text-rose-600 px-7 py-3 rounded-full font-extrabold text-sm hover:scale-105 transition-transform cursor-pointer">
            {ctaText}
          </span>
        </SmartA>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۱۶) شمارش معکوس
   ================================================================ */
function useCountdown(endsAt: string) {
  const end = useMemo(() => {
    if (endsAt) {
      const d = new Date(endsAt);
      if (!isNaN(d.getTime())) return d.getTime();
    }
    return Date.now() + 2 * 24 * 3600 * 1000; /* پیش‌فرض: ۲ روز */
  }, [endsAt]);
  /* null = هنوز mount نشده → رندر اولیه (SSR و hydration) باید «۰۰» باشد
     تا با تفاوت زمان سرور/کلاینت، hydration نشکند؛ تایمر بعد از mount شروع می‌شود */
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    setLeft(Math.max(0, end - Date.now()));
    const t = setInterval(() => setLeft(Math.max(0, end - Date.now())), 1000);
    return () => clearInterval(t);
  }, [end]);
  const ms = left ?? 0;
  const s = Math.floor(ms / 1000);
  return {
    days: Math.floor(s / 86400), hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60), seconds: s % 60,
    done: left !== null && left <= 0,
  };
}
function WCountdown({ w }: WidgetRenderProps) {
  const { title = "پیشنهاد شگفت‌انگیز محدود", subtitle = "تا پایان کمپین فرصت دارید", ctaText = "خرید کن" } = w.props;
  const t = useCountdown(w.props.endsAt || "");
  const cells = [
    { v: t.days, l: "روز" }, { v: t.hours, l: "ساعت" },
    { v: t.minutes, l: "دقیقه" }, { v: t.seconds, l: "ثانیه" },
  ];
  return (
    <Anim w={w}>
      <section className="rounded-2xl border border-indigo-500/20 bg-gradient-to-l from-indigo-500/15 via-violet-500/10 to-fuchsia-500/10 p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-5">
          <div className="flex-1 min-w-56">
            <h2 className="text-lg sm:text-2xl font-black flex items-center gap-2">
              <Timer className="w-6 h-6 text-indigo-500" />{title}
            </h2>
            <p className="text-[13px] text-muted-foreground mt-2 leading-6">{subtitle}</p>
          </div>
          <div className="flex items-center gap-2" dir="ltr">
            {cells.map((c, i) => (
              <div key={i} className="flex flex-col items-center">
                <span className={cn("w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-card border border-border flex items-center justify-center font-black text-lg sm:text-xl tabular-nums", t.done && "opacity-40")}>
                  {t.done ? "۰۰" : fa(String(c.v).padStart(2, "0"))}
                </span>
                <span className="text-[10px] text-muted-foreground mt-1.5">{c.l}</span>
              </div>
            ))}
          </div>
          <SmartA link={w.props.link}>
            <span className="inline-flex px-6 py-3 rounded-full digi-gradient text-white font-bold text-sm hover:brightness-110 cursor-pointer">{ctaText}</span>
          </SmartA>
        </div>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۱۷) برندها
   ================================================================ */
function WBrands({ w, ctx }: WidgetRenderProps) {
  const { title = "برندهای محبوب" } = w.props;
  const brands = useMemo(() => {
    const seen = new Map<string, number>();
    for (const p of ctx.all) if (p.brand) seen.set(p.brand, (seen.get(p.brand) || 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name]) => name);
  }, [ctx.all]);
  if (!brands.length) return null;
  return (
    <Anim w={w}>
      <section className="bg-card rounded-xl px-4 py-5">
        {title && <h2 className="text-base sm:text-lg font-extrabold mb-4">{title}</h2>}
        <div className="flex flex-wrap gap-2">
          {brands.map((b) => (
            <a key={b} href={`/search?q=${encodeURIComponent(b)}`} className="px-4 py-2 rounded-full border border-border/70 text-[13px] font-bold text-foreground/80 hover:border-digi hover:text-digi transition-colors">
              {b}
            </a>
          ))}
        </div>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۱۸) بنر گیمیفیکیشن
   ================================================================ */
function WGameBanner({ w }: WidgetRenderProps) {
  const { title = "گردونه شانس دیجی‌استور", subtitle = "ماموریت‌ها را کامل کنید و برنده شوید" } = w.props;
  return (
    <Anim w={w}>
      <section className="relative overflow-hidden rounded-2xl border border-violet-500/20 bg-gradient-to-l from-violet-500/15 via-fuchsia-500/10 to-amber-500/10 p-5">
        <div className="relative flex flex-wrap items-center gap-4">
          <motion.span aria-hidden className="text-4xl" animate={{ rotate: [0, -6, 6, 0], scale: [1, 1.08, 1] }} transition={{ repeat: Infinity, duration: 3.5 }}>🎡</motion.span>
          <div className="flex-1 min-w-52">
            <h3 className="font-extrabold text-sm sm:text-base">{title}</h3>
            <p className="text-xs text-muted-foreground mt-1">{subtitle}</p>
          </div>
          <SmartA link={{ kind: "url", target: "/gamification" }}>
            <span className="px-5 py-2.5 rounded-full bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 cursor-pointer">شرکت در بازی</span>
          </SmartA>
        </div>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۱۹) نوار خدمات
   ================================================================ */
const DEFAULT_SERVICES = [
  { icon: "Package2", text: "امکان تحویل اکسپرس" },
  { icon: "BadgeCheck", text: "۲۴ ساعته، ۷ روز هفته" },
  { icon: "CreditCard", text: "پرداخت در محل" },
  { icon: "RotateCcw", text: "۷ روز ضمانت بازگشت" },
];
function WServices({ w }: WidgetRenderProps) {
  const items: { icon: string; text: string }[] = w.props.items?.length ? w.props.items : DEFAULT_SERVICES;
  return (
    <section className="bg-card rounded-xl px-4 py-4 flex items-center justify-between flex-wrap gap-y-4">
      {items.map((it, i) => {
        const Icon = WIDGET_ICONS[it.icon] || BadgeCheck;
        return (
          <motion.div key={i} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.07 }}
            className="flex items-center gap-2.5 text-xs sm:text-[13px] text-foreground/80">
            <span className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center"><Icon className="w-4.5 h-4.5 text-digi" /></span>
            {it.text}
          </motion.div>
        );
      })}
    </section>
  );
}

/* ================================================================
   ۲۰) تیزر مجله
   ================================================================ */
function WMagazine({ w, ctx }: WidgetRenderProps) {
  const { title = "مجله دیجی‌استور", count = 4 } = w.props;
  const posts = ctx.posts.slice(0, Number(count) || 4);
  return (
    <Anim w={w}>
      <section>
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base sm:text-lg font-extrabold">{title}</h2>
          <a href="/blog" className="text-xs font-bold text-digi hover:underline">همه مطالب</a>
        </div>
        <div className={cn("grid gap-3", posts.length >= 4 ? "grid-cols-2 lg:grid-cols-4" : "grid-cols-1 sm:grid-cols-2")}>
          {posts.map((p) => (
            <a key={p.id} href={`/post/${encodeURIComponent(p.slug)}`} className="group bg-card rounded-xl overflow-hidden border border-border/70 hover:shadow-md transition-shadow">
              <div className="relative aspect-[16/10] bg-muted/50">
                {p.coverImage
                  ? <Image src={p.coverImage} alt={p.title} fill sizes="(max-width:640px) 50vw, 25vw" className="object-cover group-hover:scale-105 transition-transform duration-500" unoptimized />
                  : <span className="absolute inset-0 flex items-center justify-center text-3xl">📰</span>}
              </div>
              <div className="p-3.5">
                {p.categoryTitle && <span className="text-[10px] font-bold text-digi">{p.categoryTitle}</span>}
                <h3 className="text-[13px] font-bold leading-6 line-clamp-2 group-hover:text-digi mt-1">{p.title}</h3>
              </div>
            </a>
          ))}
        </div>
        {!posts.length && <div className="p-8 text-center text-sm text-muted-foreground">مقاله‌ای برای نمایش نیست</div>}
      </section>
    </Anim>
  );
}

/* ================================================================
   ۲۱) نظرات مشتریان
   ================================================================ */
function WTestimonials({ w }: WidgetRenderProps) {
  const items: { name: string; role?: string; text: string; rating?: number; avatar?: string }[] = w.props.items || [];
  const list = items.length ? items : [{ name: "مشتری", text: "نظر مشتری", rating: 5 }];
  return (
    <Anim w={w}>
      <section>
        {w.props.title && <h2 className="text-base sm:text-lg font-extrabold mb-4">{w.props.title}</h2>}
        <div className={cn("grid gap-3", list.length > 1 ? "sm:grid-cols-2" : "", list.length > 2 ? "lg:grid-cols-3" : "")}>
          {list.map((t, i) => (
            <figure key={i} className="bg-card border border-border/70 rounded-xl p-5">
              <div className="flex items-center gap-3 mb-3">
                <span className="w-10 h-10 rounded-full digi-gradient text-white flex items-center justify-center font-bold text-sm">
                  {t.avatar || (t.name || "؟").slice(0, 1)}
                </span>
                <div>
                  <figcaption className="text-[13px] font-bold">{t.name}</figcaption>
                  {t.role && <span className="text-[11px] text-muted-foreground">{t.role}</span>}
                </div>
              </div>
              <blockquote className="text-[13px] leading-7 text-foreground/80">«{t.text}»</blockquote>
              {t.rating ? (
                <div className="flex gap-0.5 mt-3 text-amber-400">
                  {Array.from({ length: 5 }).map((_, s) => <Star key={s} className={cn("w-3.5 h-3.5", s >= (t.rating || 5) && "text-muted-foreground/30")} fill="currentColor" />)}
                </div>
              ) : null}
            </figure>
          ))}
        </div>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۲۲) سوالات متداول
   ================================================================ */
function WFaq({ w }: WidgetRenderProps) {
  const items: { q: string; a: string }[] = w.props.items || [];
  return (
    <Anim w={w}>
      <section>
        {w.props.title && <h2 className="text-base sm:text-lg font-extrabold mb-4">{w.props.title}</h2>}
        {items.length ? (
          <Accordion type="single" collapsible className="bg-card rounded-xl border border-border/70 divide-y divide-border/60 overflow-hidden">
            {items.map((it, i) => (
              <AccordionItem key={i} value={`faq-${i}`} className="border-none px-4">
                <AccordionTrigger className="text-right text-[14px] font-bold py-4 hover:no-underline">{it.q}</AccordionTrigger>
                <AccordionContent className="text-[13px] leading-7 text-muted-foreground text-right pb-4">{it.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        ) : (
          <div className="p-6 rounded-xl bg-muted/30 text-sm text-muted-foreground">سوالات را از تب «محتوا» اضافه کنید</div>
        )}
      </section>
    </Anim>
  );
}

/* ================================================================
   ۲۳) آمار با شمارنده متحرک
   ================================================================ */
function Counter({ to, suffix = "", duration = 1.6 }: { to: number; suffix?: string; duration?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const [val, setVal] = useState(0);
  useEffect(() => {
    if (!inView) return;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / (duration * 1000));
      setVal(Math.round(to * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, to, duration]);
  return <span ref={ref} className="tabular-nums">{fa(val.toLocaleString("en-US"))}{suffix}</span>;
}
function WStats({ w }: WidgetRenderProps) {
  const items: { value: number; suffix?: string; label: string }[] = w.props.items || [];
  const list = items.length ? items : [{ value: 100, suffix: "+", label: "شاخص" }];
  return (
    <Anim w={w}>
      <section className={cn("grid gap-4", `sm:grid-cols-${Math.min(4, list.length)}`)}>
        {list.map((it, i) => (
          <div key={i} className="bg-card border border-border/70 rounded-xl p-6 text-center hover:border-digi/50 transition-colors">
            <div className="text-2xl sm:text-4xl font-black digi-gradient bg-clip-text text-transparent">
              <Counter to={Number(it.value) || 0} suffix={it.suffix || ""} />
            </div>
            <div className="text-xs sm:text-[13px] text-muted-foreground mt-2 font-medium">{it.label}</div>
          </div>
        ))}
      </section>
    </Anim>
  );
}

/* ================================================================
   ۲۴) خبرنامه
   ================================================================ */
function WNewsletter({ w }: WidgetRenderProps) {
  const { title = "از تخفیف‌ها جا نمانید!", subtitle = "ایمیل خود را وارد کنید و اولین نفری باشید که از پیشنهادهای ویژه باخبر می‌شود" } = w.props;
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  return (
    <Anim w={w}>
      <section className="rounded-2xl digi-gradient p-6 sm:p-8 text-white text-center">
        <h2 className="text-lg sm:text-2xl font-black mb-2">✉️ {title}</h2>
        <p className="text-[13px] text-white/85 leading-6 max-w-md mx-auto mb-5">{subtitle}</p>
        {done ? (
          <div className="inline-flex items-center gap-2 bg-white/20 backdrop-blur px-6 py-3 rounded-full text-sm font-bold">عضویت شما ثبت شد ✓</div>
        ) : (
          <form
            className="flex max-w-md mx-auto gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (email.includes("@")) setDone(true);
            }}
          >
            <input
              type="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@email.com"
              className="flex-1 bg-white/95 text-foreground rounded-full px-5 py-3 text-sm outline-none focus:ring-2 ring-white"
            />
            <button type="submit" className="bg-foreground text-background px-6 py-3 rounded-full text-sm font-extrabold hover:opacity-85">عضویت</button>
          </form>
        )}
      </section>
    </Anim>
  );
}

/* ================================================================
   ۲۵) شبکه بنرهای تبلیغاتی (الگوی جدید دیجی‌کالا)
   ================================================================ */
function WBannerGrid({ w }: WidgetRenderProps) {
  const banners: { image?: string; badge?: string; title?: string; gradient?: string; link?: SmartLink }[] = w.props.banners || [];
  const list = banners.slice(0, 4);
  const GRADS = [
    "linear-gradient(135deg,#1f2937,#374151)",
    "linear-gradient(135deg,#0e7490,#22d3ee)",
    "linear-gradient(135deg,#6d28d9,#8b5cf6)",
    "linear-gradient(135deg,#be185d,#f472b6)",
  ];
  return (
    <Anim w={w}>
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {(list.length ? list : [0, 1, 2, 3].map((i) => ({}) as any)).map((b, i) => (
          <SmartA
            key={i}
            link={b.link}
            className="group relative block aspect-[4/3] rounded-2xl overflow-hidden banner-shimmer"
          >
            {b.image
              ? <Image src={b.image} alt={b.title || b.badge || "بنر"} fill sizes="(max-width:640px) 100vw, 25vw" className="object-cover group-hover:scale-105 transition-transform duration-700" unoptimized />
              : <div className="absolute inset-0" style={{ background: b.gradient || GRADS[i % 4] }} />}
            {b.badge && (
              <span className="absolute top-3 right-3 bg-white/90 backdrop-blur text-rose-600 text-[11px] font-black px-2.5 py-1 rounded-full">
                {b.badge}
              </span>
            )}
            {b.title && (
              <span className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/55 to-transparent p-3 pt-8 text-white text-[13px] font-bold">
                {b.title}
              </span>
            )}
          </SmartA>
        ))}
      </section>
    </Anim>
  );
}

/* ================================================================
   ۲۶) بنر اشتراک ویژه (الگوی دیجی‌پلاس)
   ================================================================ */
function WDigiPlus({ w }: WidgetRenderProps) {
  const {
    title = "اشتراک ویژه دیجی‌استور",
    subtitle = "با عضویت در باشگاه مشتریان از ارسال رایگان، تخفیف‌های انحصاری و بازگشت وجه لذت ببرید",
    ctaText = "عضویت در باشگاه",
    perks = ["ارسال رایگان سفارش‌ها", "تخفیف‌های اختصاصی", "پرداخت با امتیاز", "پشتیبانی اولویت‌دار"],
  } = w.props;
  return (
    <Anim w={w}>
      <section className="relative overflow-hidden rounded-2xl p-6 sm:p-8 text-white" style={{ background: "linear-gradient(120deg,#312e81 0%,#5b21b6 45%,#7c3aed 100%)" }}>
        <div className="absolute -left-16 -top-16 w-56 h-56 rounded-full bg-white/10 blur-2xl" aria-hidden />
        <div className="absolute -right-10 -bottom-20 w-64 h-64 rounded-full bg-fuchsia-400/20 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-center gap-6">
          <span className="w-14 h-14 shrink-0 rounded-2xl bg-white/15 backdrop-blur border border-white/25 grid place-items-center text-2xl">👑</span>
          <div className="flex-1 min-w-60">
            <h3 className="text-lg sm:text-xl font-black flex items-center gap-2">
              {title}
              <span className="text-[10px] font-bold bg-white/20 rounded-full px-2 py-0.5">PLUS</span>
            </h3>
            <p className="text-[12px] sm:text-[13px] text-white/80 mt-2 leading-6">{subtitle}</p>
            <div className="flex flex-wrap gap-2 mt-3">
              {(perks || []).slice(0, 5).map((p: string, i: number) => (
                <span key={i} className="text-[11px] bg-white/15 border border-white/20 rounded-full px-3 py-1">{p}</span>
              ))}
            </div>
          </div>
          <SmartA link={w.props.link || { kind: "url", target: "/loyalty" }}>
            <span className="shrink-0 inline-flex items-center gap-1.5 bg-white text-violet-700 px-6 py-3 rounded-full text-[13px] font-extrabold hover:scale-105 transition-transform cursor-pointer">
              {ctaText}
              <ChevronLeft className="w-4 h-4" />
            </span>
          </SmartA>
        </div>
      </section>
    </Anim>
  );
}

/* ================================================================
   ۲۷) فاصله + ۲۸) جداکننده
   ================================================================ */
function WSpacer({ w }: WidgetRenderProps) {
  return <div style={{ height: w.props.height || "48px" }} aria-hidden />;
}
function WDivider({ w }: WidgetRenderProps) {
  const thickness = w.props.thickness || "1px";
  return (
    <div className="w-full flex items-center gap-3" style={{ padding: w.style.padding || "8px 0" }}>
      <span className="flex-1 bg-border block" style={{ height: thickness }} />
      {w.props.icon === "none" ? null : <span className="text-digi text-sm">{w.props.icon || "✦"}</span>}
      <span className="flex-1 bg-border block" style={{ height: thickness }} />
    </div>
  );
}

/* ================================================================
   نقشه رندر ویجت‌ها
   ================================================================ */
/* ================================================================
   هسته‌های پویا — ویجت‌های قالب صفحات سیستمی
   در حالت public نود سروری را که از dynamic می‌آید رندر می‌کنند؛
   در حالت edit (یا بدون داده) یک placeholder توضیحی نشان می‌دهند.
   ================================================================ */
import { Boxes, Layers3, MessageSquareText, Newspaper, PackageSearch, Store, SquareStack, Users2 } from "lucide-react";

function CorePlaceholder({
  icon: Icon, title, hint,
}: { icon: LucideIcon; title: string; hint: string }) {
  return (
    <div className="rounded-2xl border-2 border-dashed border-digi/40 bg-digi/5 p-6 sm:p-10 flex flex-col items-center justify-center text-center gap-3 min-h-40">
      <span className="w-12 h-12 rounded-2xl digi-gradient text-white grid place-items-center">
        <Icon className="w-6 h-6" />
      </span>
      <p className="font-extrabold text-sm text-foreground">{title}</p>
      <p className="text-xs text-muted-foreground leading-6 max-w-md">{hint}</p>
      <span className="text-[10px] font-bold text-digi bg-digi/10 rounded-full px-3 py-1">هسته پویا — با داده واقعی صفحه پر می‌شود</span>
    </div>
  );
}

function useCoreNode(p: WidgetRenderProps, pick: (d: DynamicCtx) => React.ReactNode | undefined): React.ReactNode | null {
  if (p.mode === "edit" || !p.dynamic) return null;
  return pick(p.dynamic) ?? null;
}

/* هسته محصول — گالری + اطلاعات + جعبه خرید */
function WCoreProductHero(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.product?.hero);
  if (p.mode === "edit") return <CorePlaceholder icon={Boxes} title="هسته صفحه محصول" hint="گالری تصاویر، عنوان و برند، ویژگی‌های کلیدی و جعبه خرید (رنگ/تعداد/سبد خرید/چت فروشنده) — به‌صورت خودکار از داده واقعی کالا پر می‌شود." />;
  return <>{node}</>;
}

/* هسته محصول — تب‌ها */
function WCoreProductTabs(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.product?.tabs);
  if (p.mode === "edit") return <CorePlaceholder icon={SquareStack} title="تب‌های کالا" hint="نقد و بررسی، مشخصات فنی، دیدگاه‌ها، پرسش و پاسخ و نظرسنجی — همه سروری و به‌صورت خودکار." />;
  return <>{node}</>;
}

/* هسته محصول — مشابه‌ها */
function WCoreProductRelated(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.product?.related);
  if (p.mode === "edit") return <CorePlaceholder icon={PackageSearch} title="کالاهای مشابه" hint="اسلایدر کالاهای مشابه همین دسته — خودکار از داده سرور." />;
  return <>{node}</>;
}

/* هسته دسته — لیست کالاها */
function WCoreCategoryListing(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.category?.listing);
  if (p.mode === "edit") return <CorePlaceholder icon={Layers3} title="هسته فروشگاه / دسته" hint="عنوان دسته + گرید کالاها با فیلتر برند/قیمت، مرتب‌سازی و صفحه‌بندی — روی همه دسته‌ها و صفحه فروشگاه اعمال می‌شود." />;
  return <>{node}</>;
}

/* هسته مجله — فهرست مطالب */
function WCoreBlogListing(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.blog?.listing);
  if (p.mode === "edit") return <CorePlaceholder icon={Newspaper} title="هسته مجله" hint="فهرست مطالب با فیلتر دسته، جستجو و صفحه‌بندی — خودکار." />;
  return <>{node}</>;
}

/* هسته مقاله — بدنه */
function WCorePostContent(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.post?.content);
  if (p.mode === "edit") return <CorePlaceholder icon={Newspaper} title="بدنه مقاله" hint="تیتر، نویسنده، کاور، متن کامل، نقاط قوت/ضعف و برچسب‌ها — خودکار از داده هر مطلب." />;
  return <>{node}</>;
}

/* هسته مقاله — دیدگاه‌ها */
function WCorePostComments(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.post?.comments);
  if (p.mode === "edit") return <CorePlaceholder icon={MessageSquareText} title="دیدگاه‌های مقاله" hint="فرم ثبت دیدگاه و فهرست دیدگاه‌ها با دکمه لایک." />;
  return <>{node}</>;
}

/* هسته مقاله — مرتبط‌ها */
function WCorePostRelated(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.post?.related);
  if (p.mode === "edit") return <CorePlaceholder icon={SquareStack} title="مطالب مرتبط" hint="ستون کناری مطالب مرتبط همین دسته + دکمه بازگشت به مجله." />;
  return <>{node}</>;
}

/* هسته فروشنده — پروفایل */
function WCoreSellerProfile(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.seller?.profile);
  if (p.mode === "edit") return <CorePlaceholder icon={Store} title="بنر فروشنده" hint="لوگو، توضیحات و آمار (رضایت/ارسال/تعداد کالا/زمان پاسخ) — خودکار برای هر فروشنده." />;
  return <>{node}</>;
}

/* هسته فروشنده — کالاها */
function WCoreSellerProducts(p: WidgetRenderProps) {
  const node = useCoreNode(p, (d) => d.seller?.products);
  if (p.mode === "edit") return <CorePlaceholder icon={Users2} title="کالاهای فروشنده" hint="گرید کالاهای این فروشنده با کارت‌های محصول." />;
  return <>{node}</>;
}

export const WIDGET_COMPONENTS: Record<string, (p: WidgetRenderProps) => React.ReactElement | null> = {
  heading: WHeading,
  "rich-text": WRichText,
  image: WImage,
  button: WButton,
  video: WVideo,
  "feature-box": WFeatureBox,
  html: WHtml,
  "hero-slider": WHeroSlider,
  "amazing-offers": WAmazing,
  "product-carousel": WCarousel,
  "product-grid": WProductGrid,
  "category-circles": WCategoryCircles,
  "category-cards": WCategoryCards,
  "banner-duo": WBannerDuo,
  "banner-grid": WBannerGrid,
  "digi-plus": WDigiPlus,
  cta: WCta,
  countdown: WCountdown,
  brands: WBrands,
  "game-banner": WGameBanner,
  "services-bar": WServices,
  "magazine-teaser": WMagazine,
  testimonials: WTestimonials,
  faq: WFaq,
  stats: WStats,
  newsletter: WNewsletter,
  spacer: WSpacer,
  divider: WDivider,
  "core-product-hero": WCoreProductHero,
  "core-product-tabs": WCoreProductTabs,
  "core-product-related": WCoreProductRelated,
  "core-category-listing": WCoreCategoryListing,
  "core-blog-listing": WCoreBlogListing,
  "core-post-content": WCorePostContent,
  "core-post-comments": WCorePostComments,
  "core-post-related": WCorePostRelated,
  "core-seller-profile": WCoreSellerProfile,
  "core-seller-products": WCoreSellerProducts,
};

/** رندر یک ویجت با احترام به hidden */
export function renderWidget(p: WidgetRenderProps): React.ReactElement | null {
  if (p.w.hidden) return null;
  const Comp = WIDGET_COMPONENTS[p.w.type];
  if (!Comp) return <div className="p-4 rounded-xl bg-rose-500/10 text-rose-600 text-xs">ویجت ناشناخته: {p.w.type}</div>;
  return <Comp {...p} />;
}
