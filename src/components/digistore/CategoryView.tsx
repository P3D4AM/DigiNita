"use client";

/* ================================================================
   CategoryView — فیلتر محصولات در سطح بهترین‌های روز دنیا
   الگوبرداری دقیق از دیجی‌کالا ۲۰۲۵ + امکانات فراتر:
   • سایدبار چسبان با آکاردئون‌های چندگانه
   • برند: جستجو + چندانتخابی + شمارش نتایج + نمایش بیشتر
   • قیمت: اسلایدر دوطرفه + ورودی از/تا + بازه‌های آماده + اعمال
   • رنگ: نمونه‌ رنگی (سواچ) با شمارش
   • امتیاز، تخفیف، موجودی، تحویل سریع، ارسال رایگان، شگفت‌انگیز
   • مشخصات فنی داینامیک per-دسته (رم/حافظه/باتری/…) با شمارش
   • چیپ‌های فیلتر فعال با حذف تکی/کلی
   • ۱۰ حالت مرتب‌سازی مثل دیجی‌کالا (روی قیمت نهایی)
   • شیت موبایل با دکمه اعمال و شمارش زنده نتایج
   • Facets سمت سرور: شمارش هر گزینه «بدون بُعد خودش»
   ================================================================ */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BadgePercent, ChevronDown, ChevronLeft, PackageCheck, PackageSearch, Palette,
  Search, SlidersHorizontal, Star, Truck, X, Zap,
} from "lucide-react";
import { useApp } from "@/store/useApp";
import { fa, formatPrice } from "@/lib/persian";
import type { Product } from "@/lib/types";
import { ProductCard } from "./ProductCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Slider } from "@/components/ui/slider";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";

/* ---------- مرتب‌سازی — همان ۹ گزینه دیجی‌کالا + تخفیف ---------- */
const SORTS = [
  { id: "relevant", label: "مرتبط‌ترین" },
  { id: "viewed", label: "پربازدیدترین" },
  { id: "newest", label: "جدیدترین" },
  { id: "bestselling", label: "پرفروش‌ترین" },
  { id: "cheapest", label: "ارزان‌ترین" },
  { id: "expensive", label: "گران‌ترین" },
  { id: "fastest", label: "سریع‌ترین ارسال" },
  { id: "buyers", label: "پیشنهاد خریداران" },
  { id: "featured", label: "منتخب" },
  { id: "discount", label: "بیشترین تخفیف" },
] as const;

const RATING_OPTIONS = [4, 3, 2];
const DISCOUNT_OPTIONS = [10, 30, 50];
const MAX_SPEC_SECTIONS = 8;

interface FacetOption { value: string; count: number; hex?: string }
interface Facets {
  brands: FacetOption[];
  colors: FacetOption[];
  specs: { key: string; options: FacetOption[] }[];
  price: { min: number; max: number };
  totalAll: number;
}

interface Filters {
  brands: string[];
  colors: string[];
  price: [number, number] | null;
  minRating: number;
  minDiscount: number;
  onlyAvailable: boolean;
  onlyAmazing: boolean;
  freeShipping: boolean;
  fastDelivery: boolean;
  specs: Record<string, string[]>;
}

const EMPTY_FILTERS: Filters = {
  brands: [], colors: [], price: null,
  minRating: 0, minDiscount: 0,
  onlyAvailable: false, onlyAmazing: false,
  freeShipping: false, fastDelivery: false,
  specs: {},
};

function countActive(f: Filters): number {
  return (
    f.brands.length + f.colors.length +
    (f.price ? 1 : 0) +
    (f.minRating > 0 ? 1 : 0) + (f.minDiscount > 0 ? 1 : 0) +
    (f.onlyAvailable ? 1 : 0) + (f.onlyAmazing ? 1 : 0) +
    (f.freeShipping ? 1 : 0) + (f.fastDelivery ? 1 : 0) +
    Object.values(f.specs).reduce((a, v) => a + v.length, 0)
  );
}

/** ۱۲,۵۵۰,۰۰۰ → «۱۲.۵ میلیون» — برای برچسب‌های اسلایدر */
function compact(n: number): string {
  if (n >= 1_000_000_000) return fa((n / 1_000_000_000).toFixed(1).replace(/\.0$/, "")) + " میلیارد";
  if (n >= 1_000_000) return fa((n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")) + " میلیون";
  if (n >= 1000) return fa(Math.round(n / 1000)) + " هزار";
  return formatPrice(n);
}

/* ================================================================ */

export interface CategoryInitial {
  products: Product[];
  total: number;
  pages: number;
  page: number;
  sort: string;
}

export function CategoryView({ categoryId, title, subtitle, search, initial }: {
  categoryId: string;
  title?: string;
  subtitle?: string;
  search?: string;
  /** داده اولیه SSR — ازSkeleton جلوگیری می‌کند (صفحات سروری) */
  initial?: CategoryInitial;
}) {
  const [products, setProducts] = useState<Product[]>(initial?.products || []);
  const [facets, setFacets] = useState<Facets | null>(null);
  const [total, setTotal] = useState(initial?.total || 0);
  const [pages, setPages] = useState(initial?.pages || 1);
  const [page, setPage] = useState(initial?.page || 1);
  const [loading, setLoading] = useState(!initial);
  const [sort, setSort] = useState<string>(initial?.sort || "newest");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const isVirtual = !search && ["amazing", "bestseller", "mostviewed", "newest"].includes(categoryId);
  const effectiveSort =
    categoryId === "bestseller" ? "bestselling"
    : categoryId === "mostviewed" ? "viewed"
    : categoryId === "newest" ? "newest"
    : sort;
  const effectiveAmazing = categoryId === "amazing" ? true : filters.onlyAmazing;

  const heading =
    title ||
    (search ? `نتایج جستجوی «${search}»`
    : categoryId === "amazing" ? "پیشنهاد شگفت‌انگیز"
    : categoryId === "bestseller" ? "پرفروش‌ترین‌ها"
    : categoryId === "mostviewed" ? "محبوب‌ترین‌ها"
    : "محصولات");

  /* ---------- واکشی با debounce کوتاه (کلیک‌های سریع ادغام می‌شوند) ---------- */
  const load = useCallback(async (silent = false) => {
    setLoading(!silent);
    try {
      const sp = new URLSearchParams();
      if (search) sp.set("q", search);
      else if (!isVirtual) sp.set("category", categoryId);
      sp.set("sort", effectiveSort);
      if (effectiveAmazing) sp.set("amazing", "true");
      if (filters.brands.length) sp.set("brands", filters.brands.join(","));
      if (filters.colors.length) sp.set("colors", filters.colors.join(","));
      if (filters.price) {
        sp.set("minPrice", String(filters.price[0]));
        sp.set("maxPrice", String(filters.price[1]));
      }
      if (filters.minRating) sp.set("minRating", String(filters.minRating));
      if (filters.minDiscount) sp.set("minDiscount", String(filters.minDiscount));
      if (filters.onlyAvailable) sp.set("available", "true");
      if (filters.freeShipping) sp.set("freeShipping", "true");
      if (filters.fastDelivery) sp.set("fastDelivery", "true");
      if (Object.keys(filters.specs).length) sp.set("specs", JSON.stringify(filters.specs));
      sp.set("facets", "1");
      sp.set("page", String(page));
      sp.set("perPage", "24");
      const res = await fetch(`/api/products?${sp.toString()}`);
      const data = await res.json();
      setProducts(data.products || []);
      setTotal(data.total || 0);
      setPages(data.pages || 1);
      setFacets(data.facets || null);
    } catch {
      setProducts([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [categoryId, search, effectiveSort, effectiveAmazing, filters, page, isVirtual]);

  /* اثر واکشی: mount فوری (با SSR بی‌Skeleton)، تغییرات بعدی با debounce —
     وقتی تغییر دسته + ریست فیلتر در یک commit رخ دهد، تایمر قبلی
     پاک می‌شود و فقط وضعیت نهایی واکشی می‌شود (بدون race) */
  const silentRef = useRef(!!initial);
  const firstRun = useRef(true);
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false;
      load(silentRef.current);
      silentRef.current = false;
      return;
    }
    const t = setTimeout(() => load(false), 220);
    return () => clearTimeout(t);
  }, [categoryId, search, filters, effectiveSort, page]);

  /* ریست فیلترها هنگام تغییر مقصد */
  useEffect(() => {
    setFilters(EMPTY_FILTERS);
    setPage(1);
    setSort("newest");
  }, [categoryId, search]);

  const setF = useCallback((patch: Partial<Filters>) => {
    setPage(1);
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const toggleIn = (key: "brands" | "colors", v: string) => {
    const cur = filters[key];
    setF({ [key]: cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v] } as Partial<Filters>);
  };

  const toggleSpec = (key: string, v: string) => {
    const cur = filters.specs[key] || [];
    const next = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
    const specs = { ...filters.specs };
    if (next.length) specs[key] = next;
    else delete specs[key];
    setF({ specs });
  };

  const clearAll = () => setFilters(EMPTY_FILTERS);

  /* ---------- مشخصات داینامیک: مفیدترین کلیدها (متنوع‌ترین) ---------- */
  const specSections = useMemo(() => {
    if (!facets) return [];
    return facets.specs
      .filter((s) => s.options.length >= 2)
      .slice(0, MAX_SPEC_SECTIONS);
  }, [facets]);

  const priceBounds = facets?.price;
  const activeCount = countActive(filters);

  /* ================================================================
     محتوای سایدبار فیلتر — مشترک دسکتاپ و شیت موبایل
     ================================================================ */
  const filterPanel = (
    <div className="divide-y divide-border">
      {/* ===== تاگل‌های سریع (بالا — مثل دیجی‌کالا) ===== */}
      <div className="pb-4 space-y-2.5">
        <QuickToggle
          active={filters.fastDelivery}
          onClick={() => setF({ fastDelivery: !filters.fastDelivery })}
          icon={<Truck className="w-4 h-4" />}
          label="تحویل سریع"
        />
        <QuickToggle
          active={filters.onlyAvailable}
          onClick={() => setF({ onlyAvailable: !filters.onlyAvailable })}
          icon={<PackageCheck className="w-4 h-4" />}
          label="فقط کالاهای موجود"
        />
        {!isVirtual && (
          <QuickToggle
            active={filters.onlyAmazing}
            onClick={() => setF({ onlyAmazing: !filters.onlyAmazing })}
            icon={<Zap className="w-4 h-4" />}
            label="فقط شگفت‌انگیزها"
          />
        )}
        <QuickToggle
          active={filters.freeShipping}
          onClick={() => setF({ freeShipping: !filters.freeShipping })}
          icon={<Truck className="w-4 h-4" />}
          label="ارسال رایگان"
        />
      </div>

      {/* ===== برند ===== */}
      {facets && facets.brands.length > 0 && (
        <BrandFilter
          facets={facets.brands}
          selected={filters.brands}
          onToggle={(b) => toggleIn("brands", b)}
        />
      )}

      {/* ===== محدوده قیمت ===== */}
      {priceBounds && priceBounds.max > priceBounds.min && (
        <PriceFilter
          key={`${priceBounds.min}-${priceBounds.max}`}
          bounds={priceBounds}
          applied={filters.price}
          onApply={(p) => setF({ price: p })}
        />
      )}

      {/* ===== رنگ ===== */}
      {facets && facets.colors.length > 1 && (
        <ColorFilter
          facets={facets.colors}
          selected={filters.colors}
          onToggle={(c) => toggleIn("colors", c)}
        />
      )}

      {/* ===== حداقل امتیاز ===== */}
      <Accordion type="multiple" className="border-b-0">
        <AccordionItem value="rating" className="border-b-0">
          <AccordionTrigger className="py-3.5 text-[13px] font-bold hover:no-underline">
            <span className="flex items-center gap-1.5">
              <Star className="w-4 h-4 text-amber-rating fill-amber-rating" />
              حداقل امتیاز
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4 space-y-2.5">
            {RATING_OPTIONS.map((r) => (
              <div
                key={r}
                role="button"
                tabIndex={0}
                onClick={() => setF({ minRating: filters.minRating === r ? 0 : r })}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setF({ minRating: filters.minRating === r ? 0 : r }); } }}
                className="flex items-center gap-2 cursor-pointer select-none text-[13px] text-foreground/80 hover:text-foreground"
              >
                <Checkbox
                  checked={filters.minRating === r}
                  onCheckedChange={() => setF({ minRating: filters.minRating === r ? 0 : r })}
                  tabIndex={-1}
                />
                {fa(r)} و بالاتر
                <Star className="w-3.5 h-3.5 text-amber-rating fill-amber-rating" />
              </div>
            ))}
          </AccordionContent>
        </AccordionItem>

        {/* ===== حداقل تخفیف ===== */}
        <AccordionItem value="discount" className="border-b-0">
          <AccordionTrigger className="py-3.5 text-[13px] font-bold hover:no-underline">
            <span className="flex items-center gap-1.5">
              <BadgePercent className="w-4 h-4 text-digi" />
              حداقل تخفیف
            </span>
          </AccordionTrigger>
          <AccordionContent className="pb-4">
            <div className="flex flex-wrap gap-2">
              {DISCOUNT_OPTIONS.map((d) => (
                <button
                  key={d}
                  onClick={() => setF({ minDiscount: filters.minDiscount === d ? 0 : d })}
                  className={cn(
                    "text-xs px-3 py-1.5 rounded-lg border transition-colors",
                    filters.minDiscount === d
                      ? "bg-digi text-white border-digi font-bold"
                      : "border-border text-foreground/70 hover:border-digi/50"
                  )}
                >
                  {fa(d)}٪ و بیشتر
                </button>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      {/* ===== مشخصات فنی داینامیک ===== */}
      {specSections.map((s) => (
        <SpecFilter
          key={s.key}
          specKey={s.key}
          options={s.options}
          selected={filters.specs[s.key] || []}
          onToggle={(v) => toggleSpec(s.key, v)}
        />
      ))}

      {activeCount > 0 && (
        <div className="pt-4">
          <Button variant="outline" size="sm" className="w-full h-9 text-xs" onClick={clearAll}>
            حذف همه فیلترها
          </Button>
        </div>
      )}
    </div>
  );

  /* ================================================================
     چیپ‌های فیلتر فعال
     ================================================================ */
  const chips: { label: string; onRemove: () => void; dot?: string }[] = [];
  filters.brands.forEach((b) => chips.push({ label: b, onRemove: () => toggleIn("brands", b) }));
  filters.colors.forEach((c) => {
    const hex = facets?.colors.find((x) => x.value === c)?.hex;
    chips.push({ label: c, onRemove: () => toggleIn("colors", c), dot: hex });
  });
  Object.entries(filters.specs).forEach(([k, vs]) =>
    vs.forEach((v) => chips.push({ label: `${k}: ${fa(v)}`, onRemove: () => toggleSpec(k, v) }))
  );
  if (filters.price) chips.push({
    label: `از ${compact(filters.price[0])} تا ${compact(filters.price[1])} تومان`,
    onRemove: () => setF({ price: null }),
  });
  if (filters.minRating) chips.push({
    label: `امتیاز ${fa(filters.minRating)}+`,
    onRemove: () => setF({ minRating: 0 }),
  });
  if (filters.minDiscount) chips.push({
    label: `تخفیف ${fa(filters.minDiscount)}٪+`,
    onRemove: () => setF({ minDiscount: 0 }),
  });
  if (filters.fastDelivery) chips.push({ label: "تحویل سریع", onRemove: () => setF({ fastDelivery: false }) });
  if (filters.onlyAvailable) chips.push({ label: "فقط موجود", onRemove: () => setF({ onlyAvailable: false }) });
  if (filters.onlyAmazing && !isVirtual) chips.push({ label: "شگفت‌انگیز", onRemove: () => setF({ onlyAmazing: false }) });
  if (filters.freeShipping) chips.push({ label: "ارسال رایگان", onRemove: () => setF({ freeShipping: false }) });

  /* ================================================================ */
  return (
    <div>
      {/* هدر دسته + مرتب‌سازی */}
      <div className="bg-card rounded-xl p-4 mb-4">
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <h1 className="text-base sm:text-lg font-bold text-foreground">{heading}</h1>
            {!loading && (
              <span className="text-xs text-muted-foreground">({formatPrice(total)} کالا)</span>
            )}
          </div>
          <button
            onClick={() => setFiltersOpen(true)}
            className="lg:hidden relative flex items-center gap-1.5 text-xs border border-border rounded-lg px-3 py-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" /> فیلترها
            {activeCount > 0 && (
              <span className="absolute -top-1.5 -right-1.5 w-4.5 h-4.5 min-w-[18px] px-0.5 rounded-full bg-digi text-white text-[10px] font-bold flex items-center justify-center">
                {fa(activeCount)}
              </span>
            )}
          </button>
        </div>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-2 leading-6">{subtitle}</p>
        )}
        <div className="flex items-center gap-1.5 mt-4 overflow-x-auto no-scrollbar">
          <span className="shrink-0 text-[11px] text-muted-foreground hidden sm:block ps-1">مرتب‌سازی:</span>
          {SORTS.map((s) => (
            <button
              key={s.id}
              onClick={() => { setPage(1); setSort(s.id); }}
              className={cn(
                "shrink-0 text-xs px-3 py-1.5 rounded-full border transition-colors",
                effectiveSort === s.id
                  ? "bg-digi/10 border-digi text-digi font-medium"
                  : "border-border text-foreground/70 hover:border-digi/40"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* چیپ‌های فعال */}
      {chips.length > 0 && (
        <div className="flex items-center gap-2 mb-4 overflow-x-auto no-scrollbar bg-card rounded-xl p-3">
          {chips.map((c, i) => (
            <button
              key={i}
              onClick={c.onRemove}
              className="shrink-0 group flex items-center gap-1.5 bg-secondary/70 hover:bg-secondary text-foreground/80 text-xs rounded-lg px-2.5 py-1.5 transition-colors"
              title={`حذف ${c.label}`}
            >
              {c.dot && (
                <span className="w-3 h-3 rounded-full border border-border" style={{ background: c.dot }} />
              )}
              <span className="max-w-40 truncate">{c.label}</span>
              <X className="w-3.5 h-3.5 text-muted-foreground group-hover:text-digi" />
            </button>
          ))}
          <button onClick={clearAll} className="shrink-0 text-xs text-digi hover:underline px-1">
            حذف همه
          </button>
        </div>
      )}

      <div className="flex gap-5">
        {/* سایدبار دسکتاپ */}
        <aside
          className="hidden lg:block w-[270px] shrink-0 bg-card rounded-xl p-4 h-fit sticky top-24 max-h-[calc(100vh-120px)] overflow-y-auto custom-scroll"
          aria-label="فیلترها"
        >
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground mb-3 pb-3 border-b border-border">
            <SlidersHorizontal className="w-4 h-4 text-digi" />
            فیلترها
            {activeCount > 0 && (
              <span className="bg-digi text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">
                {fa(activeCount)}
              </span>
            )}
          </h3>
          {filterPanel}
        </aside>

        {/* گرید اصلی */}
        <div className="flex-1 min-w-0">
          {loading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
              {[...Array(12)].map((_, i) => (
                <div key={i} className="bg-card rounded-lg p-3">
                  <Skeleton className="aspect-square rounded-md mb-3" />
                  <Skeleton className="h-3.5 w-full mb-2" />
                  <Skeleton className="h-3.5 w-2/3 mb-3" />
                  <Skeleton className="h-4 w-20 ms-auto" />
                </div>
              ))}
            </div>
          ) : products.length ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {products.map((p, i) => (
                  <ProductCard key={p.id} product={p} priority={i < 4} />
                ))}
              </div>

              {pages > 1 && (
                <div className="flex items-center justify-center gap-2 mt-6">
                  <Button
                    variant="outline" size="icon" className="w-8 h-8"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    aria-label="صفحه قبل"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </Button>
                  {Array.from({ length: Math.min(5, pages) }, (_, i) => {
                    const start = Math.max(1, Math.min(page - 2, pages - 4));
                    const n = start + i;
                    if (n > pages) return null;
                    return (
                      <button
                        key={n}
                        onClick={() => setPage(n)}
                        className={cn(
                          "w-8 h-8 rounded-lg text-xs transition-colors",
                          n === page ? "bg-digi text-white font-bold" : "border border-border text-foreground/70 hover:border-digi/40"
                        )}
                      >
                        {fa(n)}
                      </button>
                    );
                  })}
                  <Button
                    variant="outline" size="icon" className="w-8 h-8"
                    disabled={page >= pages}
                    onClick={() => setPage((p) => p + 1)}
                    aria-label="صفحه بعد"
                  >
                    <ChevronLeft className="w-4 h-4 rotate-180" />
                  </Button>
                </div>
              )}
            </>
          ) : (
            <div className="bg-card rounded-xl py-16 flex flex-col items-center text-center">
              <PackageSearch className="w-14 h-14 text-muted-foreground/40 mb-4" />
              <h3 className="font-bold text-foreground mb-1">کالایی یافت نشد</h3>
              <p className="text-sm text-muted-foreground mb-4">فیلترها را تغییر دهید یا عبارت دیگری جستجو کنید</p>
              <Button variant="outline" onClick={clearAll} className="text-xs">
                حذف فیلترها
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* شیت فیلتر موبایل */}
      {filtersOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setFiltersOpen(false)} />
          <div className="absolute bottom-0 inset-x-0 top-14 flex flex-col bg-popover rounded-t-2xl overflow-hidden">
            <div className="flex items-center justify-between p-4 border-b border-border shrink-0">
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <SlidersHorizontal className="w-4 h-4 text-digi" /> فیلترها
                {activeCount > 0 && (
                  <span className="bg-digi text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">
                    {fa(activeCount)}
                  </span>
                )}
              </h3>
              <div className="flex items-center gap-3">
                {activeCount > 0 && (
                  <button onClick={clearAll} className="text-xs text-digi">حذف همه</button>
                )}
                <button onClick={() => setFiltersOpen(false)} aria-label="بستن">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto custom-scroll p-4">
              {filterPanel}
            </div>
            <div className="p-3 border-t border-border shrink-0 bg-popover">
              <Button className="w-full h-11" onClick={() => setFiltersOpen(false)}>
                {loading ? "در حال به‌روزرسانی…" : `مشاهده ${formatPrice(total)} کالا`}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================================================================
   زیرکامپوننت‌های فیلتر
   ================================================================ */

/** ردیف چک‌باکس + متن + شمارش — الگوی مقاوم در برابر دوبار toggle شدن:
 *  کلیک روی متن → toggle توسط خود ردیف؛ کلیک روی خود چک‌باکس → toggle توسط
 *  Radix؛ هر دو هرگز هم‌زمان فعال نمی‌شوند (کلیک روی button ردیف را دور می‌زند) */
function CheckRow({ label, count, checked, onToggle }: {
  label: string; count?: number; checked: boolean; onToggle: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={(e) => { if (!(e.target as HTMLElement).closest("button")) onToggle(); }}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onToggle(); } }}
      className="flex items-center justify-between gap-2 cursor-pointer select-none text-[13px] text-foreground/80 hover:text-foreground"
    >
      <span className="flex items-center gap-2.5 min-w-0">
        <Checkbox checked={checked} onCheckedChange={onToggle} tabIndex={-1} />
        <span className="truncate">{label}</span>
      </span>
      {count !== undefined && (
        <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">{fa(count)}</span>
      )}
    </div>
  );
}

function QuickToggle({ active, onClick, icon, label }: {
  active: boolean; onClick: () => void; icon: React.ReactNode; label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "flex items-center gap-2.5 w-full text-[13px] rounded-lg border px-3 py-2.5 transition-colors",
        active
          ? "bg-digi/5 border-digi text-digi font-medium"
          : "border-border text-foreground/75 hover:border-digi/40"
      )}
    >
      <span className={cn(active ? "text-digi" : "text-muted-foreground")}>{icon}</span>
      {label}
      {active && <span className="ms-auto w-2 h-2 rounded-full bg-digi" aria-hidden />}
    </button>
  );
}

function BrandFilter({ facets, selected, onToggle }: {
  facets: FacetOption[]; selected: string[]; onToggle: (b: string) => void;
}) {
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState(false);
  const visibleCount = 6;

  const list = useMemo(() => {
    const needle = q.trim();
    const src = needle
      ? facets.filter((f) => f.value.toLowerCase().includes(needle.toLowerCase()))
      : facets;
    return expanded || needle ? src : src.slice(0, visibleCount);
  }, [facets, q, expanded]);

  return (
    <Accordion type="multiple" defaultValue={["brand"]} className="border-b-0">
      <AccordionItem value="brand" className="border-b-0">
        <AccordionTrigger className="py-3.5 text-[13px] font-bold hover:no-underline">
          برند
          {selected.length > 0 && (
            <span className="ms-1.5 bg-digi text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">
              {fa(selected.length)}
            </span>
          )}
        </AccordionTrigger>
        <AccordionContent className="pb-4">
          {facets.length > visibleCount && (
            <div className="relative mb-3">
              <Search className="w-3.5 h-3.5 absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="جستجوی برند"
                className="h-8 text-xs bg-secondary/50 border-0 pe-2.5 ps-2.5"
              />
            </div>
          )}
          <div className="space-y-2 max-h-64 overflow-y-auto custom-scroll pe-1">
            {list.map((b) => (
              <CheckRow
                key={b.value}
                label={b.value}
                count={b.count}
                checked={selected.includes(b.value)}
                onToggle={() => onToggle(b.value)}
              />
            ))}
            {!list.length && (
              <p className="text-xs text-muted-foreground text-center py-3">برندی یافت نشد</p>
            )}
          </div>
          {facets.length > visibleCount && !q && (
            <button
              onClick={() => setExpanded((e) => !e)}
              className="flex items-center gap-1 text-xs text-digi mt-3"
            >
              {expanded ? "نمایش کمتر" : `نمایش همه (${fa(facets.length)})`}
              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", expanded && "rotate-180")} />
            </button>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function PriceFilter({ bounds, applied, onApply }: {
  bounds: { min: number; max: number };
  applied: [number, number] | null;
  onApply: (p: [number, number] | null) => void;
}) {
  /* گرد کردن به هزار تومان برای اسلایدر روان */
  const min = Math.floor(bounds.min / 1000) * 1000;
  const max = Math.ceil(bounds.max / 1000) * 1000;
  const step = Math.max(1000, Math.round((max - min) / 200 / 1000) * 1000);

  const [draft, setDraft] = useState<[number, number]>(applied || [min, max]);

  const dirty = applied ? draft[0] !== applied[0] || draft[1] !== applied[1] : draft[0] !== min || draft[1] !== max;

  /* بازه‌های آماده — تطبیقی با دامنه قیمت همین دسته */
  const presets = useMemo(() => {
    const q1 = Math.round((min + (max - min) * 0.25) / step) * step;
    const q2 = Math.round((min + (max - min) * 0.5) / step) * step;
    const q3 = Math.round((min + (max - min) * 0.75) / step) * step;
    return [
      { label: `تا ${compact(q1)}`, value: [min, q1] as [number, number] },
      { label: `${compact(q1)} تا ${compact(q2)}`, value: [q1, q2] as [number, number] },
      { label: `${compact(q2)} تا ${compact(q3)}`, value: [q2, q3] as [number, number] },
      { label: `${compact(q3)} به بالا`, value: [q3, max] as [number, number] },
    ];
  }, [min, max, step]);

  return (
    <Accordion type="multiple" defaultValue={["price"]} className="border-b-0">
      <AccordionItem value="price" className="border-b-0">
        <AccordionTrigger className="py-3.5 text-[13px] font-bold hover:no-underline">
          محدوده قیمت
          {applied && (
            <span className="ms-1.5 bg-digi text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">
              ۱
            </span>
          )}
        </AccordionTrigger>
        <AccordionContent className="pb-4">
          <div className="px-1.5">
            <Slider
              dir="ltr"
              value={[draft[0], draft[1]]}
              min={min}
              max={max}
              step={step}
              onValueChange={(v) => setDraft([v[0], v[1]])}
              onValueCommit={(v) => onApply([v[0], v[1]])}
              className="mb-3"
              aria-label="محدوده قیمت"
            />
            <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-3" dir="ltr">
              <span>{compact(min)}</span>
              <span>{compact(max)}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 mb-3">
            <Input
              type="number" dir="ltr" placeholder="از" min={min} max={max}
              value={draft[0] ? String(draft[0]) : ""}
              onChange={(e) => setDraft([Math.max(min, Number(e.target.value) || min), draft[1]])}
              onBlur={() => onApply(draft)}
              onKeyDown={(e) => e.key === "Enter" && onApply(draft)}
              className="h-8 text-xs tabular-nums"
            />
            <span className="text-muted-foreground text-xs">تا</span>
            <Input
              type="number" dir="ltr" placeholder="تا" min={min} max={max}
              value={draft[1] ? String(draft[1]) : ""}
              onChange={(e) => setDraft([draft[0], Math.min(max, Number(e.target.value) || max)])}
              onBlur={() => onApply(draft)}
              onKeyDown={(e) => e.key === "Enter" && onApply(draft)}
              className="h-8 text-xs tabular-nums"
            />
          </div>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {presets.map((p) => (
              <button
                key={p.label}
                onClick={() => { setDraft(p.value); onApply(p.value); }}
                className={cn(
                  "text-[11px] px-2.5 py-1 rounded-lg border transition-colors",
                  applied && applied[0] === p.value[0] && applied[1] === p.value[1]
                    ? "border-digi text-digi bg-digi/5 font-medium"
                    : "border-border text-foreground/70 hover:border-digi/50"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              className="flex-1 h-8 text-xs"
              disabled={!dirty}
              onClick={() => onApply(draft)}
            >
              اعمال
            </Button>
            {applied && (
              <Button
                size="sm" variant="outline"
                className="h-8 text-xs"
                onClick={() => { setDraft([min, max]); onApply(null); }}
              >
                حذف
              </Button>
            )}
          </div>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function ColorFilter({ facets, selected, onToggle }: {
  facets: FacetOption[]; selected: string[]; onToggle: (c: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const list = expanded ? facets : facets.slice(0, 8);
  return (
    <Accordion type="multiple" className="border-b-0">
      <AccordionItem value="color" className="border-b-0">
        <AccordionTrigger className="py-3.5 text-[13px] font-bold hover:no-underline">
          <span className="flex items-center gap-1.5">
            <Palette className="w-4 h-4 text-sky-500" />
            رنگ
          </span>
          {selected.length > 0 && (
            <span className="ms-1.5 bg-digi text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">
              {fa(selected.length)}
            </span>
          )}
        </AccordionTrigger>
        <AccordionContent className="pb-4">
          <div className="grid grid-cols-2 gap-2">
            {list.map((c) => {
              const active = selected.includes(c.value);
              return (
                <button
                  key={c.value}
                  onClick={() => onToggle(c.value)}
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2 py-1.5 text-[12px] transition-colors text-right",
                    active ? "border-digi bg-digi/5 text-digi font-medium" : "border-border text-foreground/75 hover:border-digi/40"
                  )}
                >
                  <span
                    className={cn(
                      "w-[18px] h-[18px] rounded-full border shrink-0",
                      active ? "border-digi ring-1 ring-digi/40" : "border-border"
                    )}
                    style={{ background: c.hex || "#888" }}
                    aria-hidden
                  />
                  <span className="truncate flex-1">{c.value}</span>
                  <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">{fa(c.count)}</span>
                </button>
              );
            })}
          </div>
          {facets.length > 8 && (
            <button
              onClick={() => setExpanded((e) => !e)}
              className="flex items-center gap-1 text-xs text-digi mt-3"
            >
              {expanded ? "نمایش کمتر" : `نمایش همه (${fa(facets.length)})`}
              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", expanded && "rotate-180")} />
            </button>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

function SpecFilter({ specKey, options, selected, onToggle }: {
  specKey: string;
  options: FacetOption[];
  selected: string[];
  onToggle: (v: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? options : options.slice(0, 5);
  return (
    <Accordion type="multiple" className="border-b-0">
      <AccordionItem value={specKey} className="border-b-0">
        <AccordionTrigger className="py-3.5 text-[13px] font-bold hover:no-underline">
          {specKey}
          {selected.length > 0 && (
            <span className="ms-1.5 bg-digi text-white text-[10px] font-bold rounded-full px-1.5 py-0.5">
              {fa(selected.length)}
            </span>
          )}
        </AccordionTrigger>
        <AccordionContent className="pb-4">
          <div className="space-y-2 max-h-60 overflow-y-auto custom-scroll pe-1">
            {visible.map((o) => (
              <CheckRow
                key={o.value}
                label={fa(o.value)}
                count={o.count}
                checked={selected.includes(o.value)}
                onToggle={() => onToggle(o.value)}
              />
            ))}
          </div>
          {options.length > 5 && (
            <button
              onClick={() => setExpanded((e) => !e)}
              className="flex items-center gap-1 text-xs text-digi mt-3"
            >
              {expanded ? "نمایش کمتر" : `نمایش همه (${fa(options.length)})`}
              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", expanded && "rotate-180")} />
            </button>
          )}
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
