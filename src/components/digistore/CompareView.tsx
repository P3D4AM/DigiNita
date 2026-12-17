"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  Check, Minus, Scale, ShoppingCart, Star, Trash2, X, Zap,
} from "lucide-react";
import { useApp } from "@/store/useApp";
import { useCart } from "@/store/useCart";
import { useCompare, MAX_COMPARE } from "@/store/useCompare";
import { formatPrice } from "@/lib/persian";
import type { Product } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

/**
 * Product comparison page — side-by-side table of up to 4 products.
 * Highlights the best price and rating. Spec rows are the union of all specs.
 */
export function CompareView() {
  const navigate = useApp((s) => s.navigate);
  const ids = useCompare((s) => s.ids);
  const remove = useCompare((s) => s.remove);
  const clear = useCompare((s) => s.clear);
  const addToCart = useCart((s) => s.addToCart);
  const idsKey = ids.join(",");
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!idsKey) return; // empty list → derived below, no state updates needed
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/products?ids=${idsKey}`);
        const d = await r.json();
        if (!cancelled) setProducts(d.products || []);
      } catch {
        if (!cancelled) setProducts([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [idsKey]);

  const list = idsKey ? products : [];

  /* ---------- empty ---------- */
  if (!loading && !list.length) {
    return (
      <div className="bg-card rounded-xl py-16 px-4 text-center">
        <span className="w-24 h-24 rounded-full bg-secondary flex items-center justify-center mx-auto mb-5">
          <Scale className="w-10 h-10 text-muted-foreground/50" />
        </span>
        <h1 className="text-lg font-extrabold text-foreground mb-2">لیست مقایسه خالی است</h1>
        <p className="text-sm text-muted-foreground mb-6 leading-6 max-w-md mx-auto">
          روی هر کالا، آیکون
          <Scale className="w-4 h-4 inline mx-1 -mt-0.5 text-digi" />
          را بزنید تا به لیست مقایسه اضافه شود. می‌توانید حداکثر {formatPrice(MAX_COMPARE)} کالا را
          به‌صورت هم‌زمان مقایسه کنید.
        </p>
        <Button onClick={() => navigate({ type: "home" })} className="digi-gradient text-white hover:opacity-90">
          مشاهده محصولات
        </Button>
      </div>
    );
  }

  /* ---------- best values ---------- */
  const minPrice = list.length ? Math.min(...list.map((p) => p.finalPrice)) : 0;
  const maxRating = list.length ? Math.max(...list.map((p) => p.rating)) : 0;
  const maxDiscount = list.length ? Math.max(...list.map((p) => p.discount)) : 0;

  const specKeys: string[] = [];
  for (const p of list) {
    for (const s of p.specs || []) {
      if (!specKeys.includes(s.key)) specKeys.push(s.key);
    }
  }
  const specOf = (p: Product, key: string) => p.specs?.find((s) => s.key === key)?.value;

  const renderLabelCell = (text: string) => (
    <td className="p-3 w-32 sm:w-40 text-xs text-muted-foreground font-medium align-middle">
      {text}
    </td>
  );

  return (
    <div>
      {/* header */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
        <h1 className="flex items-center gap-2 text-lg font-bold text-foreground">
          <Scale className="w-5 h-5 text-digi" />
          مقایسه کالاها
          <span className="text-sm font-normal text-muted-foreground">
            ({formatPrice(list.length)} از {formatPrice(MAX_COMPARE)})
          </span>
        </h1>
        {list.length > 0 && (
          <button
            onClick={clear}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-digi transition-colors"
          >
            <Trash2 className="w-4 h-4" />
            پاک کردن لیست
          </button>
        )}
      </div>

      {loading ? (
        <div className="bg-card rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[...Array(Math.max(2, ids.length))].map((_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="aspect-square rounded-xl" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-card rounded-xl overflow-hidden">
          {/* overflow wrapper for mobile */}
          <div className="overflow-x-auto custom-scroll">
            <table className="w-full min-w-[640px] border-collapse">
              <tbody>
                {/* product header row */}
                <tr className="border-b border-border">
                  <td className="p-3 w-32 sm:w-40 text-xs text-muted-foreground font-bold align-top">
                    کالا
                  </td>
                  {list.map((p) => (
                    <td key={p.id} className="p-3 align-top min-w-40">
                      <div className="flex flex-col items-center text-center">
                        <button
                          onClick={() => navigate({ type: "product", productId: p.id })}
                          className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-secondary/60 border border-border/50 mb-2 hover:border-digi/40 transition-colors"
                          aria-label={p.title}
                        >
                          <Image src={p.images[0] || "/placeholder.svg"} alt={p.title} fill className="object-contain p-2" unoptimized />
                        </button>
                        <button
                          onClick={() => navigate({ type: "product", productId: p.id })}
                          className="text-[11px] sm:text-xs text-foreground line-clamp-2 leading-5 hover:text-digi transition-colors text-right min-h-10"
                        >
                          {p.title}
                        </button>
                      </div>
                    </td>
                  ))}
                </tr>

                {/* remove row */}
                <tr className="border-b border-border/60">
                  {renderLabelCell(" ")}
                  {list.map((p) => (
                    <td key={p.id} className="p-2 text-center">
                      <button
                        onClick={() => remove(p.id)}
                        className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-digi transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                        حذف
                      </button>
                    </td>
                  ))}
                </tr>

                {/* price row */}
                <tr className="border-b border-border/60 bg-secondary/30">
                  {renderLabelCell("قیمت")}
                  {list.map((p) => (
                    <td key={p.id} className="p-3 text-center">
                      {p.finalPrice === minPrice && products.length > 1 && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-success font-bold mb-1">
                          <Zap className="w-3 h-3 fill-success" />
                          ارزان‌ترین
                        </span>
                      )}
                      {p.discount > 0 && (
                        <span className="block text-[11px] text-muted-foreground line-through tnum">
                          {formatPrice(p.price)}
                        </span>
                      )}
                      <span className={cn("font-extrabold tnum", p.finalPrice === minPrice && products.length > 1 ? "text-success" : "text-foreground")}>
                        {formatPrice(p.finalPrice)}
                      </span>
                      <span className="text-[10px] text-muted-foreground ms-1">تومان</span>
                    </td>
                  ))}
                </tr>

                {/* discount row */}
                <tr className="border-b border-border/60">
                  {renderLabelCell("درصد تخفیف")}
                  {list.map((p) => (
                    <td key={p.id} className="p-3 text-center">
                      {p.discount > 0 ? (
                        <span
                          className={cn(
                            "inline-block text-xs font-bold rounded-full px-2.5 py-1 tnum",
                            p.discount === maxDiscount && products.length > 1
                              ? "bg-digi text-white"
                              : "bg-digi/10 text-digi"
                          )}
                        >
                          ٪{formatPrice(p.discount)}
                        </span>
                      ) : (
                        <Minus className="w-4 h-4 text-muted-foreground/40 inline" />
                      )}
                    </td>
                  ))}
                </tr>

                {/* rating row */}
                <tr className="border-b border-border/60">
                  {renderLabelCell("امتیاز کاربران")}
                  {list.map((p) => (
                    <td key={p.id} className="p-3 text-center">
                      {p.rating > 0 ? (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-sm font-bold tnum",
                            p.rating === maxRating && products.length > 1 ? "text-amber-rating" : "text-foreground"
                          )}
                        >
                          <Star className={cn("w-4 h-4", p.rating === maxRating && products.length > 1 ? "fill-amber-rating text-amber-rating" : "fill-amber-rating/60 text-amber-rating/60")} />
                          {formatPrice(p.rating)}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">بدون امتیاز</span>
                      )}
                    </td>
                  ))}
                </tr>

                {/* brand row */}
                <tr className="border-b border-border/60 bg-secondary/30">
                  {renderLabelCell("برند")}
                  {list.map((p) => (
                    <td key={p.id} className="p-3 text-center text-xs sm:text-sm font-medium">
                      {p.brand}
                    </td>
                  ))}
                </tr>

                {/* stock row */}
                <tr className="border-b border-border/60">
                  {renderLabelCell("موجودی")}
                  {list.map((p) => (
                    <td key={p.id} className="p-3 text-center">
                      {p.stock > 0 ? (
                        <span className={cn("text-xs font-bold", p.stock <= 5 ? "text-amber-600" : "text-success")}>
                          {p.stock <= 5 ? `تنها ${formatPrice(p.stock)} عدد` : "موجود در انبار"}
                        </span>
                      ) : (
                        <span className="text-xs text-digi font-bold">ناموجود</span>
                      )}
                    </td>
                  ))}
                </tr>

                {/* shipping row */}
                <tr className="border-b border-border/60 bg-secondary/30">
                  {renderLabelCell("ارسال")}
                  {list.map((p) => (
                    <td key={p.id} className="p-3 text-center">
                      {p.freeShipping ? (
                        <span className="inline-flex items-center gap-1 text-xs text-success font-bold">
                          <Check className="w-3.5 h-3.5" />
                          ارسال رایگان
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">استاندارد</span>
                      )}
                    </td>
                  ))}
                </tr>

                {/* specs rows (union) */}
                {specKeys.map((key, idx) => (
                  <tr key={key} className={cn("border-b border-border/60", idx % 2 === 1 && "bg-secondary/30")}>
                    {renderLabelCell(key)}
                    {products.map((p) => {
                      const v = specOf(p, key);
                      return (
                        <td key={p.id} className="p-3 text-center text-xs sm:text-sm">
                          {v ? (
                            <span className="text-foreground/85">{v}</span>
                          ) : (
                            <Minus className="w-4 h-4 text-muted-foreground/40 inline" />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}

                {/* buy row */}
                <tr>
                  {renderLabelCell(" ")}
                  {list.map((p) => (
                    <td key={p.id} className="p-3 text-center">
                      <Button
                        size="sm"
                        disabled={p.stock <= 0}
                        onClick={() => {
                          const ok = addToCart({
                            productId: p.id,
                            title: p.title,
                            image: p.images[0] || "",
                            brand: p.brand,
                            price: p.price,
                            discount: p.discount,
                            color: undefined,
                            stock: p.stock,
                          });
                          if (ok) toast({ title: "به سبد خرید اضافه شد" });
                          else toast({ title: "موجودی کافی نیست", variant: "destructive" });
                        }}
                        className="digi-gradient text-white hover:opacity-90 text-xs h-9 px-4 gap-1.5"
                      >
                        <ShoppingCart className="w-3.5 h-3.5" />
                        {p.stock > 0 ? "افزودن به سبد" : "ناموجود"}
                      </Button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="text-[11px] text-muted-foreground mt-3 leading-5">
        ردیف‌های مشخصات از ترکیب ویژگی‌های همه کالاهای انتخابی ساخته می‌شوند. بهترین قیمت با رنگ سبز و
        بیشترین امتیاز با ستاره طلایی مشخص شده است.
      </p>
    </div>
  );
}
