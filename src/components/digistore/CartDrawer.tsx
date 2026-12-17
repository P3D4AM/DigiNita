"use client";

import Image from "next/image";
import { ChevronLeft, Minus, Plus, ShoppingCart, Trash2, X } from "lucide-react";
import { useApp } from "@/store/useApp";
import { useCart, cartPayable } from "@/store/useCart";
import { formatPrice } from "@/lib/persian";
import { Button } from "@/components/ui/button";

export function CartDrawer() {
  const open = useApp((s) => s.cartOpen);
  const setOpen = useApp((s) => s.setCartOpen);
  const navigate = useApp((s) => s.navigate);
  const items = useCart((s) => s.items);
  const updateQty = useCart((s) => s.updateQty);
  const removeFromCart = useCart((s) => s.removeFromCart);
  const payable = cartPayable(items);
  const count = items.reduce((s, i) => s + i.qty, 0);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70]" role="dialog" aria-label="سبد خرید سریع">
      <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
      <div className="absolute top-0 left-0 bottom-0 w-full max-w-md bg-popover shadow-2xl flex flex-col animate-in slide-in-from-left duration-300">
        {/* header */}
        <div className="flex items-center justify-between p-4 border-b border-border">
          <h3 className="flex items-center gap-2 font-bold text-foreground">
            <ShoppingCart className="w-5 h-5 text-digi" />
            سبد خرید
            <span className="text-xs font-normal text-muted-foreground">({formatPrice(count)} کالا)</span>
          </h3>
          <button onClick={() => setOpen(false)} aria-label="بستن" className="p-1.5 hover:bg-secondary rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* items */}
        {items.length ? (
          <>
            <div className="flex-1 overflow-y-auto custom-scroll p-4 space-y-4">
              {items.map((item) => (
                <div key={`${item.productId}__${item.color?.name || ""}`} className="flex gap-3 pb-4 border-b border-border/50 last:border-0">
                  <button
                    onClick={() => { setOpen(false); navigate({ type: "product", productId: item.productId }); }}
                    className="relative w-20 h-20 rounded-lg overflow-hidden bg-secondary/60 shrink-0 border border-border/40"
                  >
                    <Image src={item.image} alt={item.title} fill className="object-contain p-1.5" unoptimized />
                  </button>
                  <div className="flex-1 min-w-0 flex flex-col">
                    <p className="text-xs text-foreground line-clamp-2 leading-5">{item.title}</p>
                    {item.color && (
                      <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-1">
                        <span className="w-3 h-3 rounded-full border border-black/10 inline-block" style={{ backgroundColor: item.color.hex }} />
                        {item.color.name}
                      </p>
                    )}
                    <div className="flex items-center justify-between mt-auto">
                      <div className="flex items-center gap-0.5 border border-border rounded-lg h-8 px-0.5">
                        <button
                          onClick={() => updateQty(item.productId, item.qty + 1, item.color?.name)}
                          disabled={item.qty >= item.stock}
                          className="w-6 h-6 flex items-center justify-center rounded hover:bg-secondary disabled:opacity-40"
                          aria-label="افزایش"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <span className="w-5 text-center text-xs font-bold tnum">{formatPrice(item.qty)}</span>
                        <button
                          onClick={() => updateQty(item.productId, item.qty - 1, item.color?.name)}
                          className="w-6 h-6 flex items-center justify-center rounded hover:bg-secondary"
                          aria-label="کاهش"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <button
                          onClick={() => removeFromCart(item.productId, item.color?.name)}
                          className="w-6 h-6 flex items-center justify-center rounded hover:bg-digi/10 text-muted-foreground hover:text-digi ms-1"
                          aria-label="حذف"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-baseline gap-0.5">
                        <span className="text-xs font-bold tnum">
                          {formatPrice(
                            (item.discount
                              ? Math.round((item.price * (100 - item.discount)) / 100 / 1000) * 1000
                              : item.price) * item.qty
                          )}
                        </span>
                        <span className="text-[9px] text-muted-foreground">تومان</span>
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* footer */}
            <div className="p-4 border-t border-border bg-popover">
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm text-muted-foreground">مبلغ قابل پرداخت</span>
                <div className="flex items-baseline gap-1">
                  <span className="text-lg font-extrabold text-digi tnum">{formatPrice(payable)}</span>
                  <span className="text-[10px] text-muted-foreground">تومان</span>
                </div>
              </div>
              <Button
                onClick={() => navigate({ type: "cart" })}
                className="w-full digi-gradient text-white hover:opacity-90 font-bold"
              >
                مشاهده سبد خرید و تسویه
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8">
            <span className="w-24 h-24 rounded-full bg-secondary flex items-center justify-center mb-4">
              <ShoppingCart className="w-10 h-10 text-muted-foreground/50" />
            </span>
            <h4 className="font-bold text-foreground mb-1">سبد خرید خالی است</h4>
            <p className="text-xs text-muted-foreground mb-5">کالاهای مورد علاقه‌تان را اضافه کنید</p>
            <Button
              onClick={() => { setOpen(false); navigate({ type: "home" }); }}
              className="digi-gradient text-white hover:opacity-90 text-sm"
            >
              مشاهده محصولات
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
