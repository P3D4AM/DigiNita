import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifyApiKey } from "@/lib/authGuards";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   GET /api/products — جستجوی پیشرفته + فیلترهای چندبعدی + Facets
   پارامترها:
     category, q, ids, sellerId, page, perPage  (پایه)
     sort: relevant|newest|viewed|bestselling|cheapest|expensive|
           popular|fastest|discount|buyers|featured
     amazing, available, brand, brands, minPrice, maxPrice,
     colors, minRating, minDiscount, freeShipping, fastDelivery,
     specs (JSON: {"حافظه داخلی":["256 گیگابایت"]})
   خروجی: products, total, pages, brands (سازگار قدیم), facets
   ================================================================ */

type SpecMap = Record<string, string[]>;

interface FacetOption { value: string; count: number; hex?: string }
interface Facets {
  brands: FacetOption[];
  colors: FacetOption[];
  specs: { key: string; options: FacetOption[] }[];
  price: { min: number; max: number };
  totalAll: number; /* تعداد کالا بدون فیلتر همین بعد‌ها */
}

function finalPriceOf(p: { price: number; discount: number }): number {
  return p.discount ? Math.round((p.price * (100 - p.discount)) / 100 / 1000) * 1000 : p.price;
}

function serializeProduct(p: any, category?: any) {
  return {
    id: p.id,
    title: p.title,
    titleEn: p.titleEn,
    brand: p.brand,
    description: p.description,
    price: p.price,
    discount: p.discount,
    finalPrice: finalPriceOf(p),
    rating: p.rating,
    reviewCount: p.reviewCount,
    stock: p.stock,
    sold: p.sold,
    viewed: p.viewed,
    images: JSON.parse(p.images || "[]"),
    colors: p.colors ? JSON.parse(p.colors) : [],
    specs: p.specs ? JSON.parse(p.specs) : [],
    isAmazing: p.isAmazing,
    freeShipping: p.freeShipping,
    categoryId: p.categoryId,
    category: category
      ? { id: category.id, title: category.title, slug: category.slug, parentId: category.parentId }
      : undefined,
    /* ===== فروشندگان و زمان ارسال ===== */
    sellerId: p.sellerId || null,
    sellerName: p.seller?.name || null,
    sellerIsMarketplace: p.seller?.isMarketplace ?? false,
    sellerActive: p.sellerId ? (p.seller?.active ?? true) : true,
    preparationDays: p.preparationDays || 0,
  };
}

/** شناسه فروشندگان غیرفعال — کالاهایشان در فروشگاه نمایش داده نمی‌شود */
async function inactiveSellerIds(): Promise<string[]> {
  const sellers = await db.seller.findMany({ where: { active: false }, select: { id: true } });
  return sellers.map((s) => s.id);
}

export async function GET(req: NextRequest) {
  // API Key (X-API-Key) — نرم‌افزارهای خارجی؛ کلید نامعتبر رد می‌شود
  const apiKey = req.headers.get("x-api-key");
  if (apiKey) {
    const k = await verifyApiKey(req);
    if (!k.ok) {
      return NextResponse.json({ error: "API Key نامعتبر یا غیرفعال است", code: "INVALID_API_KEY" }, { status: 401 });
    }
  }
  try {
    const sp = req.nextUrl.searchParams;
    const category = sp.get("category");
    const search = sp.get("q");
    const sort = sp.get("sort") || "newest";
    const idsParam = sp.get("ids");
    const sellerId = sp.get("sellerId");
    const page = Math.max(1, Number(sp.get("page") || 1));
    const perPage = Math.min(48, Number(sp.get("perPage") || 24));

    /* ---------- واکشی مستقیم با ids (مقایسه کالا) ---------- */
    if (idsParam) {
      const ids = idsParam.split(",").filter(Boolean).slice(0, 4);
      const products = await db.product.findMany({
        where: { id: { in: ids } },
        include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
      });
      const map = new Map(products.map((p) => [p.id, p]));
      const ordered = ids
        .map((id) => map.get(id))
        .filter((p): p is NonNullable<typeof p> => Boolean(p));
      return NextResponse.json({
        products: ordered.map((p) => serializeProduct(p, p.category)),
        total: ordered.length,
        page: 1,
        perPage: ordered.length,
        pages: 1,
        brands: [],
      });
    }

    /* ---------- پارامترهای فیلتر ---------- */
    const amazing = sp.get("amazing") === "true";
    const onlyAvailable = sp.get("available") === "true" || sp.get("inStock") === "true";
    const freeShipping = sp.get("freeShipping") === "true";
    const fastDelivery = sp.get("fastDelivery") === "true";
    const minRating = Number(sp.get("minRating") || 0);
    const minDiscount = Number(sp.get("minDiscount") || 0);
    const minPrice = sp.get("minPrice") ? Number(sp.get("minPrice")) : null;
    const maxPrice = sp.get("maxPrice") ? Number(sp.get("maxPrice")) : null;

    /* برند: هم brand قدیمی (تکی) هم brands جدید (چندگانه با کاما) */
    const brandsParam = sp.get("brands");
    const brandList = (
      brandsParam ? brandsParam.split(",").map((b) => b.trim()).filter(Boolean)
      : sp.get("brand") ? [sp.get("brand")!]
      : []
    );

    const colorsParam = sp.get("colors");
    const colorList = colorsParam ? colorsParam.split(",").map((c) => c.trim()).filter(Boolean) : [];

    /* مشخصات فنی: JSON {"حافظه داخلی":["256 گیگابایت","512 گیگابایت"]} */
    let specFilter: SpecMap = {};
    const specsParam = sp.get("specs");
    if (specsParam) {
      try {
        const parsed = JSON.parse(specsParam);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          for (const [k, v] of Object.entries(parsed)) {
            if (Array.isArray(v) && v.length) specFilter[k] = v.map(String);
          }
        }
      } catch { /* specs نامعتبر نادیده گرفته می‌شود */ }
    }

    /* ================================================================
       ۱) «جهان» کالاها — فیلترهای SQL: دسته/جستجو/فروشنده/شگفت‌انگیز اجباری
       بقیه ابعاد در JS اعمال می‌شوند تا Facets بتوانند هر بُعد را
       «بدون خودش» بشمارند (رفتار استاندارد فیلترهای دیجی‌کالا/آمازون).
       ================================================================ */
    const universe: any = {};
    if (category) {
      /* پذیرش هم id و هم slug — مثل صفحات سروری */
      const cat = (await db.category.findUnique({ where: { id: category } }))
        || (await db.category.findFirst({ where: { slug: category } }));
      const catId = cat ? cat.id : category;
      const children = await db.category.findMany({ where: { parentId: catId } });
      const catIds = [catId, ...children.map((c) => c.id)];
      universe.categoryId = { in: catIds };
    }
    if (search) {
      const synonyms: Record<string, string> = {
        "ایفون": "iphone", "آیفون": "iphone", "ايفون": "iphone",
        "گلکسی": "galaxy", "گلکسى": "galaxy",
        "سونی": "sony", "سامسونگ": "samsung",
        "مک بوک": "macbook", "مک‌بوک": "macbook",
      };
      const terms = [search];
      const norm = search.replace(/‌/g, " ").trim();
      for (const [fa, en] of Object.entries(synonyms)) {
        if (norm.includes(fa)) terms.push(en);
      }
      universe.OR = [];
      for (const t of terms) {
        universe.OR.push(
          { title: { contains: t } },
          { titleEn: { contains: t } },
          { brand: { contains: t } },
          { description: { contains: t } }
        );
      }
    }
    /* شگفت‌انگیزِ «اجباری صفحه» — همه facetها هم باید تحتش باشند */
    if (amazing) universe.isAmazing = true;
    /* کالاهای فروشندگان غیرفعال هرگز نمایش داده نمی‌شوند */
    const inactive = await inactiveSellerIds();
    if (inactive.length > 0) {
      universe.sellerId = sellerId ? sellerId : { notIn: inactive };
      if (sellerId && inactive.includes(sellerId)) universe.sellerId = "__none__";
    } else if (sellerId) {
      universe.sellerId = sellerId;
    }

    const rows = await db.product.findMany({
      where: universe,
      include: { category: true, seller: { select: { id: true, name: true, isMarketplace: true, active: true } } },
    });

    /* پرچم‌های از پیش محاسبه‌شده برای فیلتر/مرتب‌سازی سریع */
    const items = rows.map((r: any) => ({
      row: r,
      fp: finalPriceOf(r),
      specsArr: safeParse(r.specs) as { key: string; value: string }[],
      colorsArr: safeParse(r.colors) as { name: string; hex: string }[],
    }));

    /* ================================================================
       ۲) اعمال ابعاد JS — با قابلیت «رد کردن یک بُعد» برای Facet
       ================================================================ */
    function applyDims(skip?: "brand" | "price" | "color" | "specs" | "misc") {
      return items.filter((it) => {
        const r = it.row;
        if (skip !== "misc") {
          if (onlyAvailable && !(r.stock > 0)) return false;
          if (freeShipping && !r.freeShipping) return false;
          if (fastDelivery && !(r.preparationDays === 0 && r.stock > 0)) return false;
          if (minRating > 0 && r.rating < minRating) return false;
          if (minDiscount > 0 && r.discount < minDiscount) return false;
        }
        if (skip !== "brand" && brandList.length && !brandList.includes(r.brand)) return false;
        if (skip !== "price") {
          if (minPrice != null && it.fp < minPrice) return false;
          if (maxPrice != null && it.fp > maxPrice) return false;
        }
        if (skip !== "color" && colorList.length) {
          if (!it.colorsArr.some((c) => colorList.includes(c.name))) return false;
        }
        if (skip !== "specs") {
          /* هر کلید مستقل اعمال می‌شود: انتخاب «حافظه» نباید facet رم را صفر کند */
          for (const [key, vals] of Object.entries(specFilter)) {
            if (!it.specsArr.some((s) => s.key === key && vals.includes(s.value))) return false;
          }
        }
        return true;
      });
    }

    const filtered = applyDims();
    const base = filtered.length;

    /* ================================================================
       ۳) Facets — شمارش هر گزینه «بدون فیلتر بُعد خودش»
       ================================================================ */
    let facets: Facets | undefined;
    const wantFacets = sp.get("facets") !== "0";
    if (wantFacets) {
      const forBrands = applyDims("brand");
      const forColors = applyDims("color");
      const forSpecs = applyDims("specs");
      const forPrice = applyDims("price");

      const brandCounts = new Map<string, number>();
      for (const it of forBrands) brandCounts.set(it.row.brand, (brandCounts.get(it.row.brand) || 0) + 1);

      const colorCounts = new Map<string, { count: number; hex: string }>();
      for (const it of forColors) {
        for (const c of it.colorsArr) {
          const cur = colorCounts.get(c.name);
          colorCounts.set(c.name, { count: (cur?.count || 0) + 1, hex: cur?.hex || c.hex });
        }
      }

      /* specs: برای هر کلید، شمارش گزینه‌ها «بدون فیلتر همان کلید» (سایر کلیدها اعمال می‌شوند) */
      const specKeys = new Map<string, Map<string, number>>();
      for (const key of Object.keys(specFilter)) {
        const partial = { ...specFilter };
        delete partial[key];
        const set = applySpecsPartial(forSpecs, partial);
        const m = new Map<string, number>();
        for (const it of set) {
          const s = it.specsArr.find((x) => x.key === key);
          if (s) m.set(s.value, (m.get(s.value) || 0) + 1);
        }
        if (m.size) specKeys.set(key, m);
      }
      /* کلیدهای بدون انتخاب فعلی — از مجموعه کامل */
      {
        const m2 = new Map<string, Map<string, number>>();
        for (const it of forSpecs) {
          for (const s of it.specsArr) {
            if (specFilter[s.key]) continue; /* کلیدهای فعال بالا محاسبه شدند */
            if (!m2.has(s.key)) m2.set(s.key, new Map());
            const m = m2.get(s.key)!;
            m.set(s.value, (m.get(s.value) || 0) + 1);
          }
        }
        for (const [k, m] of m2) if (!specKeys.has(k)) specKeys.set(k, m);
      }

      const prices = forPrice.map((it) => it.fp);
      facets = {
        brands: [...brandCounts.entries()]
          .map(([value, count]) => ({ value, count }))
          .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "fa")),
        colors: [...colorCounts.entries()]
          .map(([value, v]) => ({ value, count: v.count, hex: v.hex }))
          .sort((a, b) => b.count - a.count),
        specs: [...specKeys.entries()]
          .map(([key, m]) => ({
            key,
            options: [...m.entries()].map(([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count),
          }))
          /* بیشترین تنوع/اهمیت بالاتر — مثل فیلترهای دیجی‌کالا */
          .sort((a, b) => b.options.length - a.options.length || a.key.localeCompare(b.key, "fa")),
        price: {
          min: prices.length ? Math.min(...prices) : 0,
          max: prices.length ? Math.max(...prices) : 0,
        },
        totalAll: items.length,
      };
    }

    /* ================================================================
       ۴) مرتب‌سازی — روی قیمت نهایی (مثل دیجی‌کالا)
       ================================================================ */
    const score = (it: (typeof items)[number]) =>
      it.row.rating * 40 + it.row.sold * 0.6 + it.row.viewed * 0.02 + (it.row.isAmazing ? 60 : 0);
    const cmp: Record<string, (a: (typeof items)[number], b: (typeof items)[number]) => number> = {
      relevant: (a, b) => score(b) - score(a),
      newest: (a, b) => +new Date(b.row.createdAt) - +new Date(a.row.createdAt),
      viewed: (a, b) => b.row.viewed - a.row.viewed,
      bestselling: (a, b) => b.row.sold - a.row.sold,
      cheapest: (a, b) => a.fp - b.fp,
      expensive: (a, b) => b.fp - a.fp,
      popular: (a, b) => b.row.rating - a.row.rating,
      fastest: (a, b) => a.row.preparationDays - b.row.preparationDays || b.row.stock - a.row.stock,
      discount: (a, b) => b.row.discount - a.row.discount,
      buyers: (a, b) => b.row.rating * Math.log10(1 + b.row.reviewCount) - a.row.rating * Math.log10(1 + a.row.reviewCount),
      featured: (a, b) => Number(b.row.isAmazing) - Number(a.row.isAmazing) || b.row.rating - a.row.rating,
    };
    filtered.sort(cmp[sort] || cmp.newest);

    /* ================================================================
       ۵) صفحه‌بندی + خروجی
       ================================================================ */
    const total = filtered.length;
    const start = (page - 1) * perPage;
    const paged = filtered.slice(start, start + perPage);

    return NextResponse.json({
      products: paged.map((it) => serializeProduct(it.row, it.row.category)),
      total,
      page,
      perPage,
      pages: Math.ceil(total / perPage),
      brands: facets ? facets.brands.map((b) => b.value) : [],
      facets,
    });
  } catch (e) {
    logRouteError("/api/products", e);
    return NextResponse.json({ error: "خطا در دریافت محصولات" }, { status: 500 });
  }
}

/* ---------- ابزار ---------- */
function safeParse(s: string | null | undefined): any[] {
  if (!s) return [];
  try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; }
}

/** اعمال فیلتر مشخصات «جزئی» روی مجموعه از پیش فیلترشده */
function applySpecsPartial(
  set: { row: any; fp: number; specsArr: { key: string; value: string }[]; colorsArr: { name: string; hex: string }[] }[],
  partial: SpecMap
) {
  const keys = Object.entries(partial);
  if (!keys.length) return set;
  return set.filter((it) =>
    keys.every(([key, vals]) => it.specsArr.some((s) => s.key === key && vals.includes(s.value)))
  );
}
