"use client";

import { useState } from "react";
import {
  BadgeCheck, Clock, Heart, MessageCircle, Minus, Plus, RotateCcw, Share2, ShieldCheck,
  ShoppingCart, Store, Truck, X, Zap,
} from "lucide-react";
import { useApp, useAuth, useWishlist } from "@/store/useApp";
import { useCart } from "@/store/useCart";
import { useGamify } from "@/store/useGamify";
import { formatPrice } from "@/lib/persian";
import type { ProductColor } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import { SellerChatDialog } from "@/components/digistore/ChatView";

/* ================================================================
   جزیره جعبه خرید (Phase 5.2) — تنها بخش تعاملی ستون خرید:
   انتخاب رنگ + تعداد + افزودن به سبد + علاقه‌مندی + اشتراک‌گذاری
   + گفتگو با فروشنده. بقیه صفحه سمت سرور رندر شده است.
   ================================================================ */

export interface BuyBoxProduct {
  id: string;
  title: string;
  price: number;
  discount: number;
  finalPrice: number;
  stock: number;
  images: string[];
  colors: ProductColor[];
  brand: string;
  sellerId?: string | null;
  sellerName?: string | null;
  sellerIsMarketplace?: boolean;
  sellerActive?: boolean;
  preparationDays?: number;
  freeShipping: boolean;
  warranty?: string | null;
  image0?: string;
}

export function ProductBuyBox({ product }: { product: BuyBoxProduct }) {
  const setCartOpen = useApp((s) => s.setCartOpen);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const user = useAuth((s) => s.user);
  const wishlist = useWishlist();
  const addToCart = useCart((s) => s.addToCart);
  const track = useGamify((s) => s.track);
  const [color, setColor] = useState<ProductColor | null>(null);
  const [qty, setQty] = useState(1);
  const [chatOpen, setChatOpen] = useState(false);

  const liked = wishlist.ids.includes(product.id);
  const inStock = product.stock > 0;
  const firstImage = product.image0 ?? product.images?.[0] ?? "";

  const handleAdd = () => {
    if (product.sellerId && product.sellerActive === false) {
      toast({
        title: "این فروشنده موقتاً غیرفعال است",
        description: "امکان ثبت سفارش برای کالای این فروشنده وجود ندارد.",
        variant: "destructive",
      });
      return;
    }
    const ok = addToCart(
      {
        productId: product.id,
        title: product.title,
        image: firstImage,
        brand: product.brand,
        price: product.price,
        discount: product.discount,
        color: color || undefined,
        stock: product.stock,
        sellerId: product.sellerId || null,
        sellerName: product.sellerName || null,
        preparationDays: product.preparationDays || 0,
      },
      qty
    );
    if (ok) {
      setCartOpen(true);
      if (user?.id) track(user.id, "add_to_cart");
    } else {
      toast({ title: "حداکثر موجودی به سبد اضافه شده است", variant: "destructive" });
    }
  };

  return (
    <>
      {/* colors */}
      {product.colors?.length > 0 && (
        <div className="mb-5">
          <p className="text-sm font-medium text-foreground mb-2.5">
            رنگ: <span className="text-muted-foreground font-normal">{color?.name || "انتخاب کنید"}</span>
          </p>
          <div className="flex items-center gap-2.5 flex-wrap">
            {product.colors.map((c) => (
              <button
                key={c.name}
                onClick={() => setColor(c)}
                className={cn(
                  "flex items-center gap-2 border rounded-lg px-3 py-1.5 text-xs transition-all",
                  color?.name === c.name ? "border-digi bg-digi/5 font-medium" : "border-border hover:border-digi/40"
                )}
                aria-label={`رنگ ${c.name}`}
              >
                <span
                  className="w-4 h-4 rounded-full border border-black/10 shadow-inner"
                  style={{ backgroundColor: c.hex }}
                />
                {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* seller box */}
      <div className="rounded-xl border border-border p-4 bg-secondary/30">
        <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground flex-wrap">
          <ShieldCheck className="w-4 h-4 text-success" />
          فروشنده و گارانتی:
          <span className="text-foreground font-medium">{product.sellerName || "دیجی‌استور"}</span>
          <BadgeCheck className="w-4 h-4 text-digi" />
          <span className="text-success">عملکرد عالی</span>
        </div>
        {product.sellerIsMarketplace && (
          <div className="flex items-center gap-2 mb-3 rounded-lg bg-digi/[0.06] border border-digi/15 px-3 py-2">
            <Store className="w-4 h-4 text-digi shrink-0" />
            <p className="text-[10px] leading-5 text-muted-foreground flex-1">
              این کالا توسط فروشنده دیگر ارسال می‌شود؛ پرداخت و ضمانت با دیجی‌استور است.
            </p>
            <span className="text-[10px] font-bold text-digi shrink-0">فروشنده دیگر</span>
          </div>
        )}
        {product.sellerId && product.sellerActive === false && (
          <div className="flex items-center gap-2 mb-3 rounded-lg bg-amber-500/[0.08] border border-amber-500/25 px-3 py-2">
            <Clock className="w-4 h-4 text-amber-500 shrink-0" />
            <p className="text-[10px] leading-5 text-amber-600 dark:text-amber-400 flex-1">
              این فروشنده موقتاً غیرفعال است؛ امکان ثبت سفارش برای این کالا وجود ندارد.
            </p>
          </div>
        )}
        {product.sellerId && (
          <button
            onClick={() => {
              if (!user) { setAuthOpen(true); return; }
              setChatOpen(true);
            }}
            className="w-full flex items-center justify-center gap-1.5 mb-3 rounded-lg border border-digi/25 bg-digi/5 hover:bg-digi/10 text-digi text-xs font-bold py-2.5 transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            گفتگو با فروشنده
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
          </button>
        )}
        <div className="flex items-center gap-2 mb-3 rounded-lg bg-blue-500/[0.06] border border-blue-500/15 px-3 py-2">
          <Clock className="w-4 h-4 text-blue-500 shrink-0" />
          <p className="text-[10px] leading-5 text-muted-foreground flex-1">
            {product.preparationDays && product.preparationDays > 0
              ? `آماده‌سازی ${formatPrice(product.preparationDays)} روز کاری + ارسال ۲ تا ۴ روز کاری`
              : "آماده‌سازی و ارسال از انبار دیجی‌استور — ۲ تا ۴ روز کاری"}
          </p>
        </div>
        {product.stock > 0 && product.stock <= 5 && (
          <p className="flex items-center gap-1.5 text-xs text-digi font-medium mb-3">
            <Zap className="w-3.5 h-3.5 fill-digi" />
            تنها {formatPrice(product.stock)} عدد در انبار باقی مانده!
          </p>
        )}
        {product.freeShipping && (
          <p className="flex items-center gap-1.5 text-xs text-success mb-3">
            <Truck className="w-3.5 h-3.5" />
            ارسال رایگان برای این کالا
          </p>
        )}

        {/* price + qty + add-to-cart */}
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div className="flex flex-col items-end gap-1">
            {product.discount > 0 && (
              <div className="flex items-center gap-2">
                <span className="bg-digi text-white text-[11px] font-bold rounded-full px-2 py-0.5">
                  ٪{formatPrice(product.discount)}
                </span>
                <span className="text-xs text-muted-foreground line-through">
                  {formatPrice(product.price)}
                </span>
              </div>
            )}
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold text-foreground tnum">
                {formatPrice(product.finalPrice)}
              </span>
              <span className="text-xs text-muted-foreground">تومان</span>
            </div>
          </div>

          {inStock ? (
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 border border-border rounded-lg h-10 px-1 bg-background">
                <button
                  onClick={() => setQty((q) => Math.min(q + 1, Math.min(product.stock, 5)))}
                  className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-secondary"
                  aria-label="افزایش"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <span className="w-6 text-center text-sm font-bold tnum">{formatPrice(qty)}</span>
                <button
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-secondary"
                  aria-label="کاهش"
                >
                  <Minus className="w-4 h-4" />
                </button>
              </div>
              <Button
                onClick={handleAdd}
                className="h-10 px-6 digi-gradient hover:opacity-90 text-white font-bold"
              >
                <ShoppingCart className="w-4 h-4 ml-1" />
                افزودن به سبد
              </Button>
            </div>
          ) : (
            <div className="text-sm text-muted-foreground font-medium flex items-center gap-2">
              <X className="w-4 h-4 text-digi" />
              این کالا موجود نیست
            </div>
          )}
        </div>
      </div>

      {/* services */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-5">
        {[
          { icon: ShieldCheck, t: product.warranty || "۱۸ ماه گارانتی" },
          { icon: RotateCcw, t: "۷ روز مرجوعی" },
          { icon: BadgeCheck, t: "اصل بودن کالا" },
          { icon: Truck, t: "ارسال سریع" },
        ].map((s, i) => (
          <div key={i} className="flex items-center gap-2 text-[11px] text-muted-foreground bg-secondary/40 rounded-lg px-3 py-2.5">
            <s.icon className="w-4 h-4 text-digi shrink-0" />
            {s.t}
          </div>
        ))}
      </div>

      {/* دیالوگ چت زنده با فروشنده */}
      {product.sellerId && (
        <SellerChatDialog
          open={chatOpen}
          onOpenChange={setChatOpen}
          sellerId={product.sellerId}
          sellerName={product.sellerName || "فروشنده"}
          sellerLogo="🏬"
          productId={product.id}
          productTitle={product.title}
        />
      )}
    </>
  );
}

/** دکمه‌های علاقه‌مندی/اشتراک — جزیره کوچک کنار عنوان */
export function ProductHeaderActions({ productId }: { productId: string }) {
  const wishlist = useWishlist();
  const liked = wishlist.ids.includes(productId);
  return (
    <div className="flex items-center gap-1 shrink-0">
      <button
        onClick={() => wishlist.toggle(productId)}
        className="p-2 rounded-lg border border-border hover:border-digi/50 transition-colors"
        aria-label="علاقه‌مندی"
      >
        <Heart className={cn("w-4.5 h-4.5 text-muted-foreground", liked && "fill-digi text-digi")} />
      </button>
      <button
        onClick={() => {
          navigator.clipboard?.writeText(window.location.href).catch(() => {});
          toast({ title: "لینک کپی شد" });
        }}
        className="p-2 rounded-lg border border-border hover:border-digi/50 transition-colors"
        aria-label="اشتراک‌گذاری"
      >
        <Share2 className="w-4.5 h-4.5 text-muted-foreground" />
      </button>
    </div>
  );
}
