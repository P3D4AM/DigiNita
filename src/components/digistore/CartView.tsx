"use client";

import Image from "next/image";
import { ChevronLeft, Minus, Plus, ShoppingCart, Store, Trash2, Truck } from "lucide-react";
import { useApp } from "@/store/useApp";
import { useCart, cartPayable, cartTotal } from "@/store/useCart";
import { formatPrice } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CouponBox } from "./CouponBox";

function EmptyCart() {
  const navigate = useApp((s) => s.navigate);
  return (
    <div className="bg-card rounded-xl py-20 flex flex-col items-center text-center">
      <span className="w-24 h-24 rounded-full bg-secondary flex items-center justify-center mb-5">
        <ShoppingCart className="w-10 h-10 text-muted-foreground/50" />
      </span>
      <h3 className="font-bold text-foreground mb-1.5">سبد خرید شما خالی است!</h3>
      <p className="text-sm text-muted-foreground mb-5">می‌توانید برای مشاهده محصولات بیشتر به صفحات زیر بروید</p>
      <Button onClick={() => navigate({ type: "home" })} className="digi-gradient text-white hover:opacity-90">
        بازگشت به صفحه اصلی
      </Button>
    </div>
  );
}

export function CartView() {
  const navigate = useApp((s) => s.navigate);
  const items = useCart((s) => s.items);
  const updateQty = useCart((s) => s.updateQty);
  const removeFromCart = useCart((s) => s.removeFromCart);
  const coupon = useCart((s) => s.coupon);
  const setCoupon = useCart((s) => s.setCoupon);

  if (!items.length) return <EmptyCart />;

  const total = cartTotal(items);
  const payable = cartPayable(items);
  const discountTotal = total - payable;
  const couponDiscount = coupon ? Math.min(coupon.discount, payable) : 0;
  const afterCoupon = payable - couponDiscount;
  const freeShipping = afterCoupon >= 5000000;

  /* گروه‌بندی اقلام بر اساس فروشنده (فروشندگان) */
  const groups: { sellerName: string; sellerId: string | null | undefined; items: typeof items }[] = [];
  for (const item of items) {
    const name = item.sellerName || "دیجی‌استور";
    const g = groups.find((x) => x.sellerName === name);
    if (g) g.items.push(item);
    else groups.push({ sellerName: name, sellerId: item.sellerId, items: [item] });
  }

  return (
    <div>
      <h1 className="text-lg font-bold text-foreground mb-5">سبد خرید</h1>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5 items-start">
        {/* items — گروه‌بندی بر اساس فروشنده */}
        {groups.map((group, gi) => (
          <div key={group.sellerName + gi} className="bg-card rounded-xl overflow-hidden border border-border/60 mb-4 last:mb-0">
            {groups.length > 1 && (
              <div className="flex items-center gap-2 px-4 py-2.5 bg-secondary/40 border-b border-border/60 text-xs">
                <Store className="w-4 h-4 text-digi" />
                <span className="font-bold">{group.sellerName}</span>
                {group.sellerId && (
                  <span className="text-[10px] text-muted-foreground">— ارسال مستقیم توسط فروشنده دیگر</span>
                )}
                <span className="text-[10px] text-muted-foreground ms-auto">{formatPrice(group.items.length)} قلم کالا</span>
              </div>
            )}
            {group.items.map((item, idx) => (
            <div
              key={`${item.productId}__${item.color?.name || ""}`}
              className={cn("flex gap-4 p-4", idx > 0 && "border-t border-border/50")}
            >
              <button
                onClick={() => navigate({ type: "product", productId: item.productId })}
                className="relative w-24 h-24 sm:w-28 sm:h-28 shrink-0 rounded-xl overflow-hidden bg-secondary/60 border border-border/50"
                aria-label={item.title}
              >
                <Image src={item.image} alt={item.title} fill className="object-contain p-2" unoptimized />
              </button>
              <div className="flex-1 min-w-0 flex flex-col">
                <button
                  onClick={() => navigate({ type: "product", productId: item.productId })}
                  className="text-right text-xs sm:text-sm font-medium text-foreground line-clamp-2 leading-6 hover:text-digi transition-colors"
                >
                  {item.title}
                </button>
                {item.color && (
                  <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
                    رنگ:
                    <span className="w-3.5 h-3.5 rounded-full border border-black/10 inline-block" style={{ backgroundColor: item.color.hex }} />
                    {item.color.name}
                  </p>
                )}
                <p className="text-[11px] text-success mt-1 flex items-center gap-1">
                  <Truck className="w-3.5 h-3.5" />
                  {item.freeShipping ? "ارسال رایگان" : "ارسال از انبار دیجی‌استور"}
                </p>
                <div className="flex items-center justify-between mt-auto pt-2 flex-wrap gap-2">
                  <div className="flex items-center gap-1 border border-border rounded-lg h-9 px-1">
                    <button
                      onClick={() => updateQty(item.productId, item.qty + 1, item.color?.name)}
                      disabled={item.qty >= item.stock}
                      className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-secondary disabled:opacity-40"
                      aria-label="افزایش"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-sm font-bold tnum">{formatPrice(item.qty)}</span>
                    <button
                      onClick={() => updateQty(item.productId, item.qty - 1, item.color?.name)}
                      className="w-7 h-7 flex items-center justify-center rounded-md hover:bg-secondary"
                      aria-label="کاهش"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <button
                    onClick={() => removeFromCart(item.productId, item.color?.name)}
                    className="flex items-center gap-1 text-xs text-muted-foreground hover:text-digi transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    حذف
                  </button>
                  <div className="flex flex-col items-end">
                    {item.discount > 0 && (
                      <span className="text-[11px] text-muted-foreground line-through">
                        {formatPrice(item.price * item.qty)}
                      </span>
                    )}
                    <div className="flex items-baseline gap-1">
                      <span className="text-sm font-bold tnum">
                        {formatPrice(
                          (item.discount
                            ? Math.round((item.price * (100 - item.discount)) / 100 / 1000) * 1000
                            : item.price) * item.qty
                        )}
                      </span>
                      <span className="text-[10px] text-muted-foreground">تومان</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            ))}
          </div>
        ))}

        {/* summary */}
        <aside className="bg-card rounded-xl p-5 sticky top-32" aria-label="خلاصه سفارش">
          <h3 className="text-sm font-bold text-foreground mb-4 pb-3 border-b border-border">اطلاعات پرداخت</h3>
          {/* discount code */}
          <div className="mb-4">
            <CouponBox />
          </div>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">قیمت کالاها ({formatPrice(items.reduce((s, i) => s + i.qty, 0))} عدد)</span>
              <span className="tnum">{formatPrice(total)}</span>
            </div>
            {discountTotal > 0 && (
              <div className="flex items-center justify-between text-digi">
                <span>تخفیف کالاها</span>
                <span className="tnum">{formatPrice(discountTotal)}</span>
              </div>
            )}
            {coupon && couponDiscount > 0 && (
              <div className="flex items-center justify-between text-digi">
                <span className="flex items-center gap-1">
                  کد تخفیف
                  <span dir="ltr" className="text-[10px] font-mono bg-digi/10 rounded px-1.5 py-0.5">{coupon.code}</span>
                </span>
                <span className="tnum">−{formatPrice(couponDiscount)}</span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">هزینه ارسال</span>
              <span className={cn("tnum", freeShipping ? "text-success font-medium" : "")}>
                {freeShipping ? "رایگان" : formatPrice(49000)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">مالیات بر ارزش افزوده</span>
              <span className="text-success">معاف</span>
            </div>
          </div>
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-border">
            <span className="font-bold">مبلغ قابل پرداخت</span>
            <div className="flex items-baseline gap-1">
              <span className="text-lg font-extrabold text-digi tnum">
                {formatPrice(afterCoupon + (freeShipping ? 0 : 49000))}
              </span>
              <span className="text-[10px] text-muted-foreground">تومان</span>
            </div>
          </div>
          <Button
            onClick={() => { if (!coupon) setCoupon(null); navigate({ type: "checkout" }); }}
            className="w-full mt-5 digi-gradient text-white hover:opacity-90 font-bold"
          >
            ثبت سفارش
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <p className="text-[11px] text-muted-foreground text-center mt-3 leading-5">
            هزینه ارسال در مرحله بعد بر اساس آدرس محاسبه می‌شود
          </p>
        </aside>
      </div>
    </div>
  );
}
