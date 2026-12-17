"use client";

import { useState } from "react";
import { BadgePercent, Loader2, X } from "lucide-react";
import { useCart, cartPayable } from "@/store/useCart";
import { formatPrice } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

/**
 * Discount-code input box — validates via /api/coupons and
 * persists the applied coupon on the cart store.
 */
export function CouponBox({ compact = false }: { compact?: boolean }) {
  const items = useCart((s) => s.items);
  const coupon = useCart((s) => s.coupon);
  const setCoupon = useCart((s) => s.setCoupon);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const payable = cartPayable(items);

  const apply = async () => {
    if (!code.trim()) return;
    setLoading(true);
    try {
      const res = await fetch("/api/coupons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code, amount: payable }),
      });
      const d = await res.json();
      if (d.coupon) {
        setCoupon(d.coupon);
        setCode("");
        toast({
          title: "کد تخفیف اعمال شد 🎉",
          description: `${d.coupon.title} — ${formatPrice(d.coupon.discount)} تومان تخفیف`,
        });
      } else {
        toast({ title: d.error || "کد نامعتبر است", variant: "destructive" });
      }
    } catch {
      toast({ title: "خطا در بررسی کد تخفیف", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (coupon) {
    return (
      <div className={cn("rounded-xl border border-digi/30 bg-digi/5 p-3.5", compact && "p-3")}>
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-full digi-gradient flex items-center justify-center text-white shrink-0">
            <BadgePercent className="w-4.5 h-4.5" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-foreground flex items-center gap-2">
              کد <span className="text-digi" dir="ltr">{coupon.code}</span> فعال است
            </p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {coupon.title} • تخفیف {formatPrice(coupon.discount)} تومان
            </p>
          </div>
          <button
            onClick={() => { setCoupon(null); toast({ title: "کد تخفیف حذف شد" }); }}
            className="p-1.5 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi transition-colors shrink-0"
            aria-label="حذف کد تخفیف"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <BadgePercent className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === "Enter" && apply()}
            placeholder="کد تخفیف (مثلاً DIGI15)"
            className="h-11 text-sm text-left pr-9 placeholder:text-right placeholder:text-muted-foreground/70"
          />
        </div>
        <Button
          onClick={apply}
          disabled={loading || !code.trim()}
          variant="outline"
          className="h-11 px-4 text-xs font-bold border-digi/40 text-digi hover:bg-digi/5 hover:text-digi shrink-0"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "اعمال"}
        </Button>
      </div>
      <p className="text-[10px] text-muted-foreground mt-2 leading-4">
        کدهای فعال آزمایشی: <span dir="ltr" className="font-mono">DIGI15</span>،
        <span dir="ltr" className="font-mono"> WELCOME100</span>،
        <span dir="ltr" className="font-mono"> DIGI30</span>
      </p>
    </div>
  );
}
