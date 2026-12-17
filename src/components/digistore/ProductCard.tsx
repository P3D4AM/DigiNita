"use client";

import Image from "next/image";
import { Heart, Scale, Star, Truck, Zap } from "lucide-react";
import { useWishlist, useAuth } from "@/store/useApp";
import { useCompare } from "@/store/useCompare";
import { useGamify } from "@/store/useGamify";
import { formatPrice } from "@/lib/persian";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

export function ProductCard({
  product,
  amazing = false,
  priority = false,
}: {
  product: Product;
  amazing?: boolean;
  /** برای اولین کارت‌های قابل‌مشاهده — بهبود LCP (Core Web Vitals) */
  priority?: boolean;
}) {
  const wishlist = useWishlist();
  const liked = wishlist.ids.includes(product.id);
  const compare = useCompare();
  const inCompare = compare.ids.includes(product.id);
  const user = useAuth((s) => s.user);
  const track = useGamify((s) => s.track);
  /* Phase 5 — لینک واقعی به صفحه محصول سروری (خزشی + قابل اشتراک) */
  const productHref = `/product/${encodeURIComponent(product.id)}`;

  return (
    <div
      className={cn(
        "group relative flex flex-col bg-card rounded-lg border border-border/60 p-3 transition-all duration-200 hover:shadow-lg hover:border-border hover:-translate-y-0.5",
        amazing && "bg-white dark:bg-card"
      )}
    >
      <a href={productHref} aria-label={product.title} className="flex flex-col flex-1 cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring/40 rounded-md">
      {/* discount badge */}
      {product.discount > 0 && (
        <span className="absolute top-2 left-2 z-10 bg-digi text-white text-xs font-bold rounded-full px-2 py-0.5">
          ٪{formatPrice(product.discount)}
        </span>
      )}
      {/* wishlist */}
      <button
        type="button"
        aria-label={liked ? "حذف از علاقه‌مندی‌ها" : "افزودن به علاقه‌مندی‌ها"}
        onClick={(e) => {
          e.stopPropagation();
          wishlist.toggle(product.id);
        }}
        className="absolute top-2 right-2 z-10 p-1.5 rounded-full bg-background/70 backdrop-blur-sm opacity-80 hover:opacity-100 transition-opacity"
      >
        <Heart
          className={cn("w-4 h-4 text-muted-foreground", liked && "fill-digi text-digi")}
        />
      </button>

      {/* compare */}
      <button
        type="button"
        aria-label={inCompare ? "حذف از مقایسه" : "افزودن به مقایسه"}
        title={inCompare ? "حذف از مقایسه" : "افزودن به مقایسه"}
        onClick={(e) => {
          e.stopPropagation();
          const res = compare.toggle(product.id);
          if (!res.ok) {
            toast({ title: res.message || "امکان افزودن نیست", variant: "destructive" });
          } else {
            if (res.added && user?.id) track(user.id, "compare");
            toast({
              title: res.added ? "به لیست مقایسه اضافه شد" : "از لیست مقایسه حذف شد",
              description: res.added ? product.title.slice(0, 40) : undefined,
            });
          }
        }}
        className={cn(
          "absolute top-2 right-11 z-10 p-1.5 rounded-full bg-background/70 backdrop-blur-sm opacity-80 hover:opacity-100 transition-opacity",
          inCompare && "opacity-100"
        )}
      >
        <Scale className={cn("w-4 h-4 text-muted-foreground", inCompare && "text-digi")} />
      </button>

      {/* image */}
      <div className="relative w-full aspect-square mb-3 overflow-hidden rounded-md">
        <Image
          src={product.images[0] || "/placeholder.svg"}
          alt={product.title}
          fill
          sizes="(max-width: 768px) 50vw, 220px"
          className="object-contain p-2 transition-transform duration-300 group-hover:scale-105"
          unoptimized
          loading={priority ? "eager" : "lazy"}
        />
      </div>

      {/* title */}
      <h3 className="text-xs sm:text-[13px] leading-5 text-foreground/90 line-clamp-2 mb-2 min-h-10">
        {product.title}
      </h3>

      {/* rating + shipping — همیشه ارتفاع ثابت تا کارت‌های هم‌ردیف هم‌تراز بمانند */}
      <div className="flex items-center gap-2 mb-2 text-[11px] text-muted-foreground min-h-4">
        {product.rating > 0 ? (
          <span className="flex items-center gap-0.5 text-amber-rating font-medium">
            <Star className="w-3.5 h-3.5 fill-amber-rating" />
            {formatPrice(product.rating)}
          </span>
        ) : (
          <span className="flex items-center gap-0.5 text-muted-foreground/60" aria-hidden>
            <Star className="w-3.5 h-3.5" />
            جدید
          </span>
        )}
        {product.freeShipping && (
          <span className="flex items-center gap-0.5 text-success">
            <Truck className="w-3.5 h-3.5" />
            ارسال رایگان
          </span>
        )}
      </div>

      {/* price */}
      <div className="mt-auto flex flex-col items-end gap-0.5">
        {product.discount > 0 && (
          <span className="text-[11px] text-muted-foreground line-through">
            {formatPrice(product.price)}
          </span>
        )}
        <div className="flex items-baseline gap-1">
          <span className="text-sm sm:text-base font-bold text-foreground">
            {formatPrice(product.finalPrice)}
          </span>
          <span className="text-[10px] text-muted-foreground">تومان</span>
        </div>
      </div>

      {/* amazing progress — جای ثابت رزرو می‌شود تا همه کارت‌های شگفت‌انگیز هم‌قد باشند */}
      {amazing && (
        <div className="mt-2 min-h-[35px] flex flex-col justify-end">
          {product.stock <= 10 ? (
            <>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground mb-1">
                <span className="flex items-center gap-1">
                  <Zap className="w-3 h-3 fill-digi text-digi" />
                  {formatPrice(product.stock)} عدد باقی‌مانده
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full digi-gradient rounded-full"
                  style={{ width: `${Math.max(15, (product.stock / 20) * 100)}%` }}
                />
              </div>
            </>
          ) : (
            <div className="flex items-center gap-1 text-[10px] text-muted-foreground/70" aria-hidden>
              <Zap className="w-3 h-3 text-digi" />
              تخفیف ویژه امروز
            </div>
          )}
        </div>
      )}
      </a>
    </div>
  );
}
