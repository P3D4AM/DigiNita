"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import {
  BadgeCheck, Clock, CreditCard, Eye, Flame, Images, LayoutGrid, LayoutPanelTop, Link2, MousePointerClick,
  Newspaper, Package2, RotateCcw, Sparkles, TrendingUp, Trophy, Truck, Type, Zap, Timer, MoveVertical, Rows3, Star,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useApp } from "@/store/useApp";
import { fa, formatPrice } from "@/lib/persian";
import { sanitizeHtml } from "@/lib/sanitize";
import type { Category, Product } from "@/lib/types";
import { HeroSlider, DEFAULT_SLIDES, type HeroSlide } from "./HeroSlider";
import { AmazingOffers, ProductCarousel } from "./AmazingOffers";

/* ================================================================
   پلاگین صفحه‌ساز دیجی‌استور — بلوک‌های صفحه اصلی
   هر بلوک: یک کامپوننت + متادیتای کتابخانه + شِمای تنظیمات برای ادمین
   ================================================================ */

export interface PageBlock {
  id: string;
  type: string;
  visible: boolean;
  props: Record<string, any>;
}

export interface BlockContext {
  categories: Category[];
  amazingProducts: Product[];
  bestSellers: Product[];
  mostViewed: Product[];
  newest: Product[];
  allProducts: Product[];
}

export function blockId() {
  return `b-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/* ---------- انیمیشن ورود هنگام اسکرول (مشترک) ---------- */
export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 26 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "-36px" }}
      transition={{ duration: 0.55, delay, ease: "easeOut" }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* ---------- نوار خدمات ---------- */
const SERVICE_ICONS: Record<string, LucideIcon> = { Package2, BadgeCheck, CreditCard, RotateCcw, Truck };
const DEFAULT_SERVICE_ITEMS = [
  { icon: "Package2", text: "امکان تحویل اکسپرس" },
  { icon: "BadgeCheck", text: "۲۴ ساعته، ۷ روز هفته" },
  { icon: "CreditCard", text: "پرداخت در محل و کارت به کارت" },
  { icon: "RotateCcw", text: "۷ روز ضمانت بازگشت کالا" },
  { icon: "BadgeCheck", text: "ضمانت اصل بودن کالا" },
];

function ServiceStripBlock({ items }: { items?: { icon: string; text: string }[] }) {
  const list = items?.length ? items : DEFAULT_SERVICE_ITEMS;
  return (
    <Reveal>
      <section className="bg-card rounded-xl px-4 py-4 flex items-center justify-between flex-wrap gap-y-4 overflow-hidden">
        {list.map((it, i) => {
          const Icon = SERVICE_ICONS[it.icon] || BadgeCheck;
          return (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.07, duration: 0.4 }}
              whileHover={{ y: -3 }}
              className="flex items-center gap-2.5 text-xs sm:text-[13px] text-foreground/80"
            >
              <motion.span
                className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center"
                whileHover={{ rotate: [0, -10, 10, 0] }}
                transition={{ duration: 0.45 }}
              >
                <Icon className="w-4.5 h-4.5 text-digi" />
              </motion.span>
              {it.text}
            </motion.div>
          );
        })}
      </section>
    </Reveal>
  );
}

/* ---------- بنر گیمیفیکیشن ---------- */
function GamifyBannerBlock({ title, subtitle }: { title?: string; subtitle?: string }) {
  const navigate = useApp((s) => s.navigate);
  return (
    <Reveal>
      <section className="relative overflow-hidden rounded-2xl border border-violet-500/20 bg-gradient-to-l from-violet-500/15 via-fuchsia-500/10 to-amber-500/10 p-4 sm:p-5">
        <motion.div
          aria-hidden
          className="absolute -top-10 -left-10 w-40 h-40 rounded-full bg-violet-500/10 blur-2xl"
          animate={{ scale: [1, 1.4, 1], opacity: [0.5, 0.9, 0.5] }}
          transition={{ repeat: Infinity, duration: 8 }}
        />
        <div className="relative flex flex-wrap items-center gap-4">
          <motion.span
            className="text-4xl flame-pulse shrink-0"
            aria-hidden
            animate={{ rotate: [0, -6, 6, 0], scale: [1, 1.08, 1] }}
            transition={{ repeat: Infinity, duration: 3.5, ease: "easeInOut" }}
          >🎡</motion.span>
          <div className="flex-1 min-w-52">
            <h3 className="font-extrabold text-sm sm:text-base text-foreground flex items-center gap-2">
              {title || "بازی کنید، برنده شوید!"}
              <span className="text-[10px] font-bold text-violet-600 dark:text-violet-400 bg-violet-500/10 rounded-full px-2 py-0.5">جدید</span>
            </h3>
            <p className="text-[11px] sm:text-xs text-muted-foreground mt-1 leading-5">
              {subtitle || "هر روز حضور ثبت کنید، ماموریت‌ها را کامل کنید، نشان جمع کنید و با گردونه شانس تا ۵۰۰ امتیاز برنده شوید!"}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => navigate({ type: "gamification" })}
              className="h-10 px-4 rounded-xl bg-gradient-to-l from-violet-600 to-fuchsia-600 text-white text-xs font-extrabold flex items-center gap-1.5 shadow-lg shadow-violet-500/25"
            >
              <Trophy className="w-4 h-4" />
              ورود به دنیای بازی
            </motion.button>
            <motion.button
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              onClick={() => navigate({ type: "loyalty" })}
              className="h-10 px-4 rounded-xl border border-border bg-card text-xs font-bold flex items-center gap-1.5 hover:border-violet-500/40 transition-colors"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              باشگاه مشتریان
            </motion.button>
          </div>
        </div>
      </section>
    </Reveal>
  );
}

/* ---------- دایره‌های دسته‌بندی ---------- */
function CategoryCirclesBlock({ title, categories }: { title?: string; categories: Category[] }) {
  const navigate = useApp((s) => s.navigate);
  return (
    <Reveal>
      <section className="bg-card rounded-xl p-4 sm:p-5" aria-label={title || "دسته‌بندی‌های منتخب"}>
        <h2 className="text-base sm:text-lg font-bold text-foreground mb-4">{title || "خرید بر اساس دسته‌بندی"}</h2>
        <div className="grid grid-cols-3 sm:grid-cols-5 lg:grid-cols-8 gap-3 sm:gap-4">
          {categories.map((c, i) => (
            <motion.button
              key={c.id}
              initial={{ opacity: 0, scale: 0.7 }}
              whileInView={{ opacity: 1, scale: 1 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.05, type: "spring", stiffness: 260, damping: 18 }}
              onClick={() => navigate({ type: "category", categoryId: c.id, title: c.title })}
              className="flex flex-col items-center gap-2 group"
            >
              <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden border-2 border-transparent group-hover:border-digi/40 bg-secondary transition-all group-hover:scale-105">
                {c.image ? (
                  <Image src={c.image} alt={c.title} fill className="object-cover" unoptimized />
                ) : (
                  <span className="absolute inset-0 flex items-center justify-center text-xl font-bold text-digi/60">
                    {c.title.slice(0, 2)}
                  </span>
                )}
              </div>
              <span className="text-[11px] sm:text-xs text-foreground/80 group-hover:text-digi transition-colors text-center leading-4 line-clamp-2">
                {c.title}
              </span>
            </motion.button>
          ))}
        </div>
      </section>
    </Reveal>
  );
}

/* ---------- کاروسل محصول ---------- */
const CAROUSEL_ICONS: Record<string, LucideIcon> = { TrendingUp, Eye, Clock, Zap, Flame, Star };
function ProductCarouselBlock(
  { title, source, icon, ctx }: { title?: string; source?: string; icon?: string; ctx: BlockContext },
) {
  const navigate = useApp((s) => s.navigate);
  const src = source || "bestseller";
  const products =
    src === "mostviewed" ? ctx.mostViewed : src === "newest" ? ctx.newest : src === "amazing" ? ctx.amazingProducts : ctx.bestSellers;
  if (!products || products.length === 0) return null;
  const Icon = CAROUSEL_ICONS[icon || "TrendingUp"] || TrendingUp;
  const moreTarget =
    src === "mostviewed" ? { categoryId: "mostviewed", title: "محبوب‌ترین‌ها" }
    : src === "newest" ? { categoryId: "newest", title: "جدیدترین‌ها" }
    : src === "amazing" ? { categoryId: "amazing", title: "پیشنهاد شگفت‌انگیز" }
    : { categoryId: "bestseller", title: "پرفروش‌ترین‌ها" };
  return (
    <Reveal>
      <ProductCarousel
        title={title || "پرفروش‌ترین کالاها"}
        icon={<Icon className="w-5 h-5 text-digi" />}
        products={products}
        more="مشاهده همه"
        onMore={() => navigate({ type: "category", ...moreTarget })}
      />
    </Reveal>
  );
}

/* ---------- بنر دوتایی ---------- */
export const GRADIENT_PRESETS = [
  { value: "from-[#ef4056] to-[#c92d43]", label: "قرمز دیجی‌استور" },
  { value: "from-[#1e1b4b] to-[#312e81]", label: "سرمه‌ای شب" },
  { value: "from-[#064e3b] to-[#047857]", label: "سبز زمرد" },
  { value: "from-[#7c2d12] to-[#ea580c]", label: "نارنجی آتشین" },
  { value: "from-[#7c3aed] to-[#a78bfa]", label: "بنفش سلطنتی" },
  { value: "from-[#ef4056] to-[#ff7a8a]", label: "صورتی گرادیان" },
];

function BannerDuoBlock({ banners }: { banners?: { title: string; subtitle: string; cta: string; categoryId: string; gradient: string }[] }) {
  const navigate = useApp((s) => s.navigate);
  const list = banners?.length ? banners : [
    { title: "دنیای دیجیتال", subtitle: "جدیدترین گجت‌ها با قیمت باورنکردنی", cta: "مشاهده محصولات", categoryId: "digital", gradient: "from-[#ef4056] to-[#ff7a8a]" },
    { title: "زیبایی و مراقبت", subtitle: "محصولات اورجینال آرایشی و بهداشتی", cta: "مشاهده محصولات", categoryId: "beauty-health", gradient: "from-[#7c3aed] to-[#a78bfa]" },
  ];
  return (
    <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {list.map((b, i) => (
        <Reveal key={i} delay={i * 0.12}>
          <motion.button
            whileHover={{ y: -6, scale: 1.015 }}
            whileTap={{ scale: 0.985 }}
            transition={{ type: "spring", stiffness: 300, damping: 22 }}
            onClick={() => navigate({ type: "category", categoryId: b.categoryId, title: b.title })}
            className={`relative w-full h-32 sm:h-40 rounded-xl overflow-hidden bg-gradient-to-l ${b.gradient} p-5 text-right group banner-shimmer block w-full`}
          >
            <motion.span
              aria-hidden
              className="absolute -bottom-10 -left-6 w-32 h-32 rounded-full bg-white/10 blur-2xl"
              animate={{ y: [0, -14, 0] }}
              transition={{ repeat: Infinity, duration: 5 + i, ease: "easeInOut" }}
            />
            <div className="relative z-10">
              <h3 className="text-white font-extrabold text-lg sm:text-xl mb-1">{b.title}</h3>
              <p className="text-white/80 text-xs sm:text-sm mb-3">{b.subtitle}</p>
              <motion.span
                className="inline-flex items-center gap-1 text-white text-xs font-bold bg-white/20 rounded-lg px-3 py-1.5 backdrop-blur-sm"
                whileHover={{ gap: "0.5rem" }}
              >
                {b.cta} ←
              </motion.span>
            </div>
          </motion.button>
        </Reveal>
      ))}
    </section>
  );
}

/* ---------- تیزر بلاگ ---------- */
function BlogTeaserBlock({ title }: { title?: string }) {
  const navigate = useApp((s) => s.navigate);
  const [posts, setPosts] = useState<
    { id: string; title: string; slug: string; coverImage: string; views: number; readingMinutes: number; reviewScore: number | null; category: { title: string; color: string } | null }[]
  >([]);
  useEffect(() => {
    fetch("/api/posts?perPage=4").then((r) => r.json()).then((d) => setPosts(d.posts || [])).catch(() => {});
  }, []);
  if (posts.length === 0) return null;
  return (
    <Reveal>
      <section className="bg-card rounded-xl p-4 sm:p-5" aria-label={title || "آخرین مطالب مجله"}>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-extrabold flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-digi" />
            {title || "آخرین مطالب مجله"}
          </h3>
          <button onClick={() => navigate({ type: "blog" })} className="text-digi text-[13px] font-bold flex items-center gap-1 hover:gap-2 transition-all">
            مشاهده همه
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {posts.map((p, i) => (
            <motion.button
              key={p.id}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: i * 0.08, duration: 0.45 }}
              whileHover={{ y: -5 }}
              onClick={() => navigate({ type: "post", slug: p.slug })}
              className="group text-right rounded-xl border border-border overflow-hidden hover:shadow-md"
            >
              <div className="relative aspect-[16/9] overflow-hidden bg-secondary">
                {p.coverImage && <img src={p.coverImage} alt={p.title} loading="lazy" className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" />}
                {p.reviewScore != null && (
                  <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-emerald-500 text-white text-[10px] font-black">{fa(p.reviewScore)}</span>
                )}
              </div>
              <div className="p-3">
                <span className="block text-[10px] font-bold min-h-3.5" style={{ color: p.category?.color || "var(--muted-foreground)" }}>{p.category?.title || "مجله دیجی‌استور"}</span>
                <h4 className="text-[13px] font-bold leading-6 line-clamp-2 min-h-12 mt-1 group-hover:text-digi transition-colors">{p.title}</h4>
                <span className="text-[11px] text-muted-foreground flex items-center gap-1 mt-2">
                  <Clock className="w-3 h-3" /> {fa(p.readingMinutes)} دقیقه <span>·</span> <Eye className="w-3 h-3" /> {fa(p.views)}
                </span>
              </div>
            </motion.button>
          ))}
        </div>
      </section>
    </Reveal>
  );
}

/* ---------- نوار دعوت به اقدام (حراج) ---------- */
function CtaStripBlock({ title, subtitle, cta, categoryId }: { title?: string; subtitle?: string; cta?: string; categoryId?: string }) {
  const navigate = useApp((s) => s.navigate);
  return (
    <Reveal>
      <section className="digi-gradient-anim rounded-xl p-6 sm:p-8 text-center relative overflow-hidden">
        <motion.span aria-hidden className="absolute -top-12 right-[15%] w-36 h-36 rounded-full bg-white/10 blur-2xl" animate={{ scale: [1, 1.5, 1] }} transition={{ repeat: Infinity, duration: 6 }} />
        <div className="relative z-10 max-w-lg mx-auto">
          <h3 className="text-white text-xl sm:text-2xl font-extrabold mb-2 flex items-center justify-center gap-2">
            <motion.span animate={{ rotate: [0, -12, 12, 0] }} transition={{ repeat: Infinity, duration: 2.2 }}>
              <Flame className="w-6 h-6" />
            </motion.span>
            {title || "حراج پایان فصل دیجی‌استور"}
          </h3>
          <p className="text-white/80 text-sm mb-4">{subtitle || "بیش از ۵۰۰ کالا با تخفیف‌های باورنکردنی — فقط تا پایان هفته"}</p>
          <motion.button
            whileHover={{ scale: 1.06 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => navigate({ type: "category", categoryId: categoryId || "amazing", title: "پیشنهاد شگفت‌انگیز" })}
            className="bg-white text-digi font-bold text-sm rounded-lg px-6 py-2.5 shadow-xl"
          >
            {cta || "مشاهده همه تخفیف‌ها"}
          </motion.button>
        </div>
      </section>
    </Reveal>
  );
}

/* ---------- شمارش معکوس پیشنهاد ویژه ---------- */
function CountdownBlock({ title, subtitle, cta, categoryId, endsAt }: { title?: string; subtitle?: string; cta?: string; categoryId?: string; endsAt?: string }) {
  const navigate = useApp((s) => s.navigate);
  const target = useMemo(() => {
    if (endsAt) {
      const d = new Date(endsAt);
      if (!isNaN(d.getTime()) && d.getTime() > Date.now()) return d.getTime();
    }
    /* پیش‌فرض: ۲ روز آینده */
    return Date.now() + 2 * 24 * 3600 * 1000 + 5 * 3600 * 1000;
  }, [endsAt]);
  const [now, setNow] = useState(Date.now());
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const diff = Math.max(0, target - now);
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const cells = [
    { v: d, label: "روز" },
    { v: h, label: "ساعت" },
    { v: m, label: "دقیقه" },
    { v: s, label: "ثانیه" },
  ];
  return (
    <Reveal>
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-l from-[#1e1b4b] via-[#312e81] to-[#4338ca] p-5 sm:p-7">
        <motion.span aria-hidden className="absolute -top-14 -left-10 w-48 h-48 rounded-full bg-fuchsia-500/20 blur-3xl" animate={{ scale: [1, 1.4, 1], opacity: [0.4, 0.8, 0.4] }} transition={{ repeat: Infinity, duration: 7 }} />
        <div className="relative z-10 flex flex-col lg:flex-row items-center justify-between gap-5">
          <div className="text-center lg:text-right">
            <h3 className="text-white text-lg sm:text-xl font-extrabold flex items-center gap-2 justify-center lg:justify-start">
              <Timer className="w-5 h-5 text-fuchsia-300" />
              {title || "پیشنهاد شگفت‌انگیز محدود"}
            </h3>
            <p className="text-white/70 text-xs sm:text-sm mt-1.5">{subtitle || "تا پایان کمپین فرصت دارید — بعد از آن قیمت‌ها به حالت عادی برمی‌گردند"}</p>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-3" dir="ltr">
            {cells.map((c, i) => (
              <div key={c.label} className="flex items-center gap-2.5 sm:gap-3">
                <div className="text-center">
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-white/10 backdrop-blur-sm border border-white/20 flex items-center justify-center relative overflow-hidden">
                    <AnimatePresence mode="popLayout" initial={false}>
                      <motion.span
                        key={mounted ? `${c.label}-${c.v}` : `${c.label}-0`}
                        initial={{ y: -18, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: 18, opacity: 0 }}
                        transition={{ duration: 0.28 }}
                        className="text-white text-xl sm:text-2xl font-black tnum"
                      >
                        {formatPrice(c.v)}
                      </motion.span>
                    </AnimatePresence>
                  </div>
                  <span className="text-[10px] text-white/70 mt-1 block">{c.label}</span>
                </div>
                {i < cells.length - 1 && <span className="text-white/40 font-black text-lg animate-pulse">:</span>}
              </div>
            ))}
          </div>
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => navigate({ type: "category", categoryId: categoryId || "amazing", title: "پیشنهاد شگفت‌انگیز" })}
            className="bg-white text-digi font-extrabold text-xs sm:text-sm rounded-xl px-5 py-3 shadow-xl shrink-0"
          >
            {cta || "خرید کن"}
          </motion.button>
        </div>
      </section>
    </Reveal>
  );
}

/* ---------- بلوک متن آزاد (HTML از ویرایشگر غنی) ---------- */
function RichTextBlock({ title, html }: { title?: string; html?: string }) {
  if (!html) return null;
  return (
    <Reveal>
      <section className="bg-card rounded-xl p-4 sm:p-6 overflow-hidden">
        {title && <h3 className="font-extrabold text-base sm:text-lg mb-3">{title}</h3>}
        <div className="blog-content text-sm" dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }} />
      </section>
    </Reveal>
  );
}

/* ---------- فاصله عمودی ---------- */
function SpacerBlock({ height }: { height?: number }) {
  return <div style={{ height: Math.max(8, Math.min(200, Number(height) || 32)) }} aria-hidden />;
}

/* ================================================================
   رندرر اصلی — لیست بلوک‌ها را به ترتیب رندر می‌کند
   ================================================================ */
export function BlockRenderer({ block, ctx }: { block: PageBlock; ctx: BlockContext }) {
  const p = block.props || {};
  switch (block.type) {
    case "hero-slider":
      return <HeroSlider slides={(p.slides as HeroSlide[]) || DEFAULT_SLIDES} />;
    case "gamify-banner":
      return <GamifyBannerBlock title={p.title} subtitle={p.subtitle} />;
    case "service-strip":
      return <ServiceStripBlock items={p.items} />;
    case "amazing-offers":
      return <AmazingOffers products={ctx.amazingProducts} />;
    case "category-circles":
      return <CategoryCirclesBlock title={p.title} categories={ctx.categories} />;
    case "product-carousel":
      return <ProductCarouselBlock title={p.title} source={p.source} icon={p.icon} ctx={ctx} />;
    case "banner-duo":
      return <BannerDuoBlock banners={p.banners} />;
    case "blog-teaser":
      return <BlogTeaserBlock title={p.title} />;
    case "cta-strip":
      return <CtaStripBlock title={p.title} subtitle={p.subtitle} cta={p.cta} categoryId={p.categoryId} />;
    case "countdown":
      return <CountdownBlock title={p.title} subtitle={p.subtitle} cta={p.cta} categoryId={p.categoryId} endsAt={p.endsAt} />;
    case "rich-text":
      return <RichTextBlock title={p.title} html={p.html} />;
    case "spacer":
      return <SpacerBlock height={p.height} />;
    default:
      return null;
  }
}

export function BlockList({ blocks, ctx }: { blocks: PageBlock[]; ctx: BlockContext }) {
  return (
    <div className="space-y-4 sm:space-y-5">
      {blocks.filter((b) => b.visible !== false).map((b) => (
        <BlockRenderer key={b.id} block={b} ctx={ctx} />
      ))}
    </div>
  );
}

/* ================================================================
   چیدمان پیش‌فرض صفحه خانه — نقطه شروع صفحه‌ساز
   ================================================================ */
export const DEFAULT_HOME_BLOCKS: PageBlock[] = [
  { id: "def-hero", type: "hero-slider", visible: true, props: { slides: DEFAULT_SLIDES } },
  { id: "def-gamify", type: "gamify-banner", visible: true, props: {} },
  { id: "def-service", type: "service-strip", visible: true, props: {} },
  { id: "def-amazing", type: "amazing-offers", visible: true, props: {} },
  { id: "def-cats", type: "category-circles", visible: true, props: {} },
  { id: "def-best", type: "product-carousel", visible: true, props: { title: "پرفروش‌ترین کالاها", source: "bestseller", icon: "TrendingUp" } },
  { id: "def-viewed", type: "product-carousel", visible: true, props: { title: "محبوب‌ترین کالاها", source: "mostviewed", icon: "Eye" } },
  { id: "def-duo", type: "banner-duo", visible: true, props: {} },
  { id: "def-new", type: "product-carousel", visible: true, props: { title: "جدیدترین کالاها", source: "newest", icon: "Clock" } },
  { id: "def-blog", type: "blog-teaser", visible: true, props: {} },
  { id: "def-cta", type: "cta-strip", visible: true, props: {} },
];

/* ================================================================
   چیدمان پیش‌فرض v2 — بازطراحی‌شده بر اساس دیجی‌کالای ۱۴۰۵
   ترتیب: اسلایدر → خدمات → دسته‌ها → شگفت‌انگیز → بنرها →
   پرفروش‌ها → اشتراک ویژه → جدیدترین‌ها → برندها → مجله
   شناسه‌ها قطعی‌اند تا SSR و hydration یکی باشند.
   ================================================================ */
import type { PageDoc, SectionNode } from "./builder/types";

function dkSection(id: string, widgets: { id: string; type: string; props?: Record<string, any> }[], first = false): SectionNode {
  return {
    id,
    columns: [{ id: `${id}-c`, span: 12, widgets: widgets.map((w) => ({ id: w.id, type: w.type, props: w.props || {}, style: {} })), style: {} }],
    style: first ? {} : { margin: "24px 0 0 0" },
    width: "boxed",
    boxedMax: "1320px",
  };
}

export const DEFAULT_HOME_DOC: PageDoc = {
  version: 2,
  sections: [
    dkSection("dk-hero", [{ id: "dk-hero-w", type: "hero-slider", props: { slides: DEFAULT_SLIDES } }], true),
    dkSection("dk-services", [{
      id: "dk-services-w", type: "services-bar",
      props: { items: [
        { icon: "Package2", text: "امکان تحویل اکسپرس" },
        { icon: "CreditCard", text: "امکان پرداخت در محل" },
        { icon: "BadgeCheck", text: "۷ روز هفته، ۲۴ ساعته" },
        { icon: "RotateCcw", text: "۷ روز ضمانت بازگشت کالا" },
        { icon: "BadgeCheck", text: "ضمانت اصل بودن کالا" },
      ] },
    }]),
    dkSection("dk-cats", [{ id: "dk-cats-w", type: "category-circles", props: { title: "خرید بر اساس دسته‌بندی" } }]),
    dkSection("dk-amazing", [{ id: "dk-amazing-w", type: "amazing-offers", props: {} }]),
    dkSection("dk-banners", [{
      id: "dk-banners-w", type: "banner-grid",
      props: { banners: [
        { badge: "۲۵٪ تخفیف", title: "جاروبرقی رباتیک", link: { kind: "search", target: "جاروبرقی" } },
        { badge: "۴۰٪ تخفیف", title: "محصولات آرایشی و بهداشتی", link: { kind: "search", target: "آرایشی" } },
        { badge: "پیشنهاد ویژه", title: "گجت‌های هوشمند", link: { kind: "category", target: "amazing" } },
        { badge: "جدیدترین‌ها", title: "لوازم خانگی", link: { kind: "search", target: "خانگی" } },
      ] },
    }]),
    dkSection("dk-best", [{ id: "dk-best-w", type: "product-carousel", props: { title: "پرفروش‌ترین کالاها", source: "bestseller", icon: "TrendingUp" } }]),
    dkSection("dk-plus", [{ id: "dk-plus-w", type: "digi-plus", props: {} }]),
    dkSection("dk-new", [{ id: "dk-new-w", type: "product-carousel", props: { title: "جدیدترین کالاها", source: "newest", icon: "Star" } }]),
    dkSection("dk-brands", [{ id: "dk-brands-w", type: "brands", props: { title: "برندهای محبوب" } }]),
    dkSection("dk-mag", [{ id: "dk-mag-w", type: "magazine-teaser", props: { title: "مجله دیجی‌استور", count: 4 } }]),
  ],
};

/* ================================================================
   کتابخانه بلوک + شِمای تنظیمات (برای پنل ادمین صفحه‌ساز)
   ================================================================ */
export interface BlockSetting {
  key: string;
  label: string;
  type: "text" | "textarea" | "number" | "select" | "slides" | "banners" | "items" | "html" | "datetime";
  options?: { value: string; label: string }[];
  hint?: string;
}

export interface BlockDef {
  type: string;
  title: string;
  icon: LucideIcon;
  description: string;
  defaultProps: Record<string, any>;
  settings: BlockSetting[];
  accent: string;
}

export const BLOCK_LIBRARY: BlockDef[] = [
  {
    type: "hero-slider", title: "اسلایدر بنر اصلی", icon: Images, accent: "bg-rose-500/10 text-rose-500",
    description: "اسلایدر تمام‌عرض بالای سایت با انیمیشن و دکمه اقدام",
    defaultProps: { slides: DEFAULT_SLIDES },
    settings: [{ key: "slides", label: "اسلایدها", type: "slides" }],
  },
  {
    type: "countdown", title: "شمارش معکوس تخفیف", icon: Timer, accent: "bg-indigo-500/10 text-indigo-500",
    description: "بنر کمپین با تایمر زنده روز/ساعت/دقیقه/ثانیه",
    defaultProps: { title: "پیشنهاد شگفت‌انگیز محدود", subtitle: "تا پایان کمپین فرصت دارید — بعد از آن قیمت‌ها به حالت عادی برمی‌گردند", cta: "خرید کن", categoryId: "amazing", endsAt: "" },
    settings: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
      { key: "cta", label: "متن دکمه", type: "text" },
      { key: "categoryId", label: "مقصد دکمه (شناسه دسته)", type: "text", hint: "مثل amazing یا mobile — خالی = پیشنهاد شگفت‌انگیز" },
      { key: "endsAt", label: "زمان پایان (میلادی)", type: "datetime", hint: "مثال: 2026-10-01T18:00 — خالی = ۲ روز از الان" },
    ],
  },
  {
    type: "amazing-offers", title: "پیشنهاد شگفت‌انگیز", icon: Zap, accent: "bg-red-500/10 text-red-500",
    description: "ردیف محصولات تخفیف‌دار با استایل دیجی‌کالا",
    defaultProps: {}, settings: [],
  },
  {
    type: "product-carousel", title: "کاروسل محصولات", icon: Rows3, accent: "bg-emerald-500/10 text-emerald-500",
    description: "اسلایدر افقی محصولات (پرفروش، محبوب، جدید یا شگفت‌انگیز)",
    defaultProps: { title: "پرفروش‌ترین کالاها", source: "bestseller", icon: "TrendingUp" },
    settings: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "source", label: "منبع محصولات", type: "select", options: [
        { value: "bestseller", label: "پرفروش‌ترین‌ها" },
        { value: "mostviewed", label: "محبوب‌ترین‌ها (بازدید)" },
        { value: "newest", label: "جدیدترین‌ها" },
        { value: "amazing", label: "تخفیف‌دارها" },
      ] },
      { key: "icon", label: "آیکن", type: "select", options: [
        { value: "TrendingUp", label: "روند صعودی" }, { value: "Eye", label: "چشم" },
        { value: "Clock", label: "ساعت" }, { value: "Zap", label: "رعد" }, { value: "Flame", label: "شعله" }, { value: "Star", label: "ستاره" },
      ] },
    ],
  },
  {
    type: "category-circles", title: "دایره‌های دسته‌بندی", icon: LayoutGrid, accent: "bg-amber-500/10 text-amber-500",
    description: "شبکه دایره‌ای دسته‌بندی‌ها با تصویر",
    defaultProps: { title: "خرید بر اساس دسته‌بندی" },
    settings: [{ key: "title", label: "عنوان", type: "text" }],
  },
  {
    type: "banner-duo", title: "بنرهای دوتایی", icon: LayoutPanelTop, accent: "bg-fuchsia-500/10 text-fuchsia-500",
    description: "دو بنر تبلیغاتی کنار هم با افکت شاین و شناور",
    defaultProps: { banners: [] },
    settings: [{ key: "banners", label: "بنرها", type: "banners" }],
  },
  {
    type: "cta-strip", title: "نوار دعوت به اقدام", icon: MousePointerClick, accent: "bg-rose-500/10 text-rose-500",
    description: "بنر تمام‌عرض گرادیان متحرک با یک دکمه",
    defaultProps: { title: "حراج پایان فصل دیجی‌استور", subtitle: "بیش از ۵۰۰ کالا با تخفیف‌های باورنکردنی — فقط تا پایان هفته", cta: "مشاهده همه تخفیف‌ها", categoryId: "amazing" },
    settings: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
      { key: "cta", label: "متن دکمه", type: "text" },
      { key: "categoryId", label: "مقصد دکمه (شناسه دسته)", type: "text" },
    ],
  },
  {
    type: "gamify-banner", title: "بنر باشگاه و بازی", icon: Trophy, accent: "bg-violet-500/10 text-violet-500",
    description: "بنر گردونه شانس و باشگاه مشتریان",
    defaultProps: { title: "بازی کنید، برنده شوید!", subtitle: "هر روز حضور ثبت کنید، ماموریت‌ها را کامل کنید، نشان جمع کنید و با گردونه شانس تا ۵۰۰ امتیاز برنده شوید!" },
    settings: [
      { key: "title", label: "عنوان", type: "text" },
      { key: "subtitle", label: "توضیح", type: "textarea" },
    ],
  },
  {
    type: "service-strip", title: "نوار خدمات", icon: BadgeCheck, accent: "bg-teal-500/10 text-teal-500",
    description: "نوار امکانات فروشگاه (ارسال، ضمانت، پرداخت…)",
    defaultProps: { items: DEFAULT_SERVICE_ITEMS },
    settings: [{ key: "items", label: "خدمات", type: "items" }],
  },
  {
    type: "blog-teaser", title: "تیزر مجله", icon: Newspaper, accent: "bg-sky-500/10 text-sky-500",
    description: "آخرین ۴ نوشته بلاگ",
    defaultProps: { title: "آخرین مطالب مجله" },
    settings: [{ key: "title", label: "عنوان", type: "text" }],
  },
  {
    type: "rich-text", title: "متن و محتوای آزاد", icon: Type, accent: "bg-stone-500/10 text-stone-600",
    description: "بلوک HTML با ویرایشگر غنی — متن، جدول، تصویر",
    defaultProps: { title: "", html: "<p>متن خود را اینجا بنویسید…</p>" },
    settings: [
      { key: "title", label: "عنوان (اختیاری)", type: "text" },
      { key: "html", label: "محتوا", type: "html" },
    ],
  },
  {
    type: "spacer", title: "فاصله عمودی", icon: MoveVertical, accent: "bg-muted text-muted-foreground",
    description: "فضای خالی بین بلوک‌ها",
    defaultProps: { height: 32 },
    settings: [{ key: "height", label: "ارتفاع (پیکسل)", type: "number" }],
  },
];
