"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  CheckCircle2, ChevronDown, Clock, CreditCard, Heart, Package, PackageSearch, RotateCcw,
  Truck, Loader2, Calendar,
} from "lucide-react";
import { useApp, useAuth, useWishlist } from "@/store/useApp";
import { authFetch } from "@/lib/apiClient";
import { formatPrice, formatDate } from "@/lib/persian";
import { SHIPPING_METHOD_LABELS, getSlotLabel, CARRIERS } from "@/lib/shipping";
import { GATEWAYS } from "@/lib/gateways";
import { toast } from "@/hooks/use-toast";
import type { OrderRecord, Product, ShipmentRecord } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ProductCard } from "./ProductCard";
import { PaymentDialog } from "./PaymentDialog";
import { cn } from "@/lib/utils";

const STATUS_MAP: Record<string, { label: string; color: string; icon: any }> = {
  awaiting_payment: { label: "در انتظار پرداخت", color: "text-slate-500 bg-slate-500/10", icon: CreditCard },
  processing: { label: "در حال پردازش", color: "text-amber-rating bg-amber-rating/10", icon: Clock },
  paid: { label: "پرداخت‌شده", color: "text-violet-500 bg-violet-500/10", icon: CheckCircle2 },
  shipped: { label: "ارسال شده", color: "text-blue-500 bg-blue-500/10", icon: Truck },
  delivered: { label: "تحویل شده", color: "text-success bg-success/10", icon: CheckCircle2 },
  cancelled: { label: "لغو شده", color: "text-digi bg-digi/10", icon: PackageSearch },
};

export function OrdersView() {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const navigate = useApp((s) => s.navigate);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(true);
  // نشست پرداخت مجدد سفارش awaiting_payment (Phase 3)
  const [paySession, setPaySession] = useState<{
    orderId: string; paymentId: string; authority: string; gatewayId: string; amount: number;
  } | null>(null);

  const loadOrders = useCallback(() => {
    authFetch("/api/orders")
      .then((r) => r.json())
      .then((d) => setOrders(d.orders || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    authFetch("/api/orders")
      .then((r) => r.json())
      .then((d) => { if (!cancelled) setOrders(d.orders || []); })
      .catch(() => {})
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [user, loadOrders]);

  /** شروع مجدد پرداخت سفارش در انتظار پرداخت (POST /api/payments) */
  const startPayment = async (order: OrderRecord) => {
    try {
      const res = await authFetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, gateway: order.gateway || GATEWAYS[0].id }),
      });
      const d = await res.json();
      if (d.payment?.authority) {
        if (d.payment.mode === "redirect" && d.payment.redirectUrl) {
          window.location.assign(d.payment.redirectUrl);
          return;
        }
        setPaySession({
          orderId: order.id,
          paymentId: d.payment.id,
          authority: d.payment.authority,
          gatewayId: d.payment.gateway,
          amount: d.payment.amount,
        });
      } else {
        toast({ title: d.error || "صدور نشست پرداخت ناموفق بود", variant: "destructive" });
      }
    } catch {
      toast({ title: "خطا در ارتباط با درگاه", variant: "destructive" });
    }
  };

  if (!user) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <Package className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-2">برای مشاهده سفارش‌ها وارد حساب شوید</h3>
        <Button onClick={() => setAuthOpen(true)} className="digi-gradient text-white hover:opacity-90">
          ورود | ثبت‌نام
        </Button>
      </div>
    );
  }

  return (
    <div>
      <h1 className="text-lg font-bold text-foreground mb-5">سفارش‌های من</h1>
      {loading ? (
        <div className="space-y-4">
          {[...Array(2)].map((_, i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : orders.length ? (
        <div className="space-y-4">
          {orders.map((o) => (
            <OrderCard
              key={o.id}
              order={o}
              onReturn={() => navigate({ type: "returns" })}
              onPay={() => startPayment(o)}
            />
          ))}
        </div>
      ) : (
        <div className="bg-card rounded-xl py-16 text-center">
          <PackageSearch className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
          <h3 className="font-bold text-foreground mb-1">سفارشی ثبت نشده است</h3>
          <p className="text-sm text-muted-foreground mb-5">اولین خرید خود را از دیجی‌استور تجربه کنید</p>
          <Button onClick={() => navigate({ type: "home" })} className="digi-gradient text-white hover:opacity-90">
            شروع خرید
          </Button>
        </div>
      )}

      {/* صفحه بانک برای پرداخت مجدد سفارش در انتظار پرداخت */}
      {paySession && (
        <PaymentDialog
          gateway={GATEWAYS.find((g) => g.id === paySession.gatewayId) || GATEWAYS[0]}
          amount={paySession.amount}
          authority={paySession.authority}
          onCancel={() => setPaySession(null)}
          onResult={(ok) => {
            setPaySession(null);
            loadOrders();
            if (ok) {
              toast({ title: "پرداخت با موفقیت انجام شد ✅ سفارش نهایی شد" });
            } else {
              toast({ title: "پرداخت ناموفق بود — دوباره تلاش کنید", variant: "destructive" });
            }
          }}
        />
      )}
    </div>
  );
}

/* ================================================================ */
/* کارت سفارش + رهگیری مرسوله                                       */
/* ================================================================ */
function OrderCard({ order, onReturn, onPay }: { order: OrderRecord; onReturn: () => void; onPay: () => void }) {
  const navigate = useApp((s) => s.navigate);
  const st = STATUS_MAP[order.status] || STATUS_MAP.processing;
  const [shipment, setShipment] = useState<ShipmentRecord | null>(null);
  const [trackOpen, setTrackOpen] = useState(false);
  const [trackLoading, setTrackLoading] = useState(false);

  // سفارش‌های ارسال‌شده/تحویل‌شده قابل رهگیری و مرجوعی هستند
  const canTrack = ["paid", "shipped", "delivered"].includes(order.status);
  const canReturn = order.status === "delivered" &&
    (Date.now() - new Date(order.createdAt).getTime()) / 86400000 <= 7;
  const canPay = order.status === "awaiting_payment";

  const loadShipment = async () => {
    setTrackOpen(!trackOpen);
    if (shipment || trackLoading) return;
    setTrackLoading(true);
    try {
      const d = await authFetch(`/api/shipments?orderId=${order.id}`).then((r) => r.json());
      setShipment(d.shipments?.[0] || null);
    } catch {
      setShipment(null);
    } finally {
      setTrackLoading(false);
    }
  };

  const carrier = shipment ? CARRIERS.find((c) => c.id === shipment.carrierId) : null;
  const methodLabel = SHIPPING_METHOD_LABELS[order.shippingMethod || "standard"] || "ارسال عادی";

  return (
    <article className="bg-card rounded-xl overflow-hidden border border-border/60">
      <div className="flex items-center justify-between flex-wrap gap-2 p-4 border-b border-border/60 bg-secondary/30">
        <div className="flex items-center gap-3 flex-wrap">
          <span className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold", st.color)}>
            <st.icon className="w-3.5 h-3.5" />
            {st.label}
          </span>
          <span className="text-xs text-muted-foreground">{formatDate(order.createdAt)}</span>
          <span className="text-[11px] text-muted-foreground hidden sm:flex items-center gap-1">
            <Truck className="w-3.5 h-3.5" />
            {methodLabel}
          </span>
        </div>
        <span className="text-[11px] text-muted-foreground">
          شماره سفارش: <span dir="ltr" className="font-medium text-foreground">{order.id.slice(-8)}</span>
        </span>
      </div>

      <div className="p-4 space-y-3">
        {order.items.map((item, i) => (
          <button
            key={i}
            onClick={() => navigate({ type: "product", productId: item.productId })}
            className="w-full flex items-center gap-3 text-right hover:bg-secondary/40 rounded-lg p-2 -mx-2 transition-colors"
          >
            <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-secondary/60 shrink-0 border border-border/40">
              <Image src={item.image} alt={item.title} fill className="object-contain p-1" unoptimized />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-foreground line-clamp-1">{item.title}</p>
              <p className="text-[10px] text-muted-foreground mt-1">
                {item.color?.name ? `${item.color.name} • ` : ""}{formatPrice(item.qty)} عدد
                {item.sellerName ? ` • فروشنده: ${item.sellerName}` : ""}
              </p>
            </div>
          </button>
        ))}

        {/* زمان تحویل انتخابی */}
        {order.deliveryDate && (
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground bg-secondary/40 rounded-lg px-3 py-2">
            <Calendar className="w-3.5 h-3.5 text-digi shrink-0" />
            بازه تحویل انتخابی:
            <span className="font-bold text-foreground">
              {new Intl.DateTimeFormat("fa-IR", { weekday: "long", day: "numeric", month: "long" }).format(new Date(order.deliveryDate))}
              {order.deliverySlot ? ` — ساعت ${getSlotLabel(order.deliverySlot)}` : ""}
            </span>
          </div>
        )}

        {/* اکشن‌ها */}
        {canPay && (
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={onPay}
              className="flex items-center gap-1.5 text-[11px] font-bold text-white digi-gradient hover:opacity-90 rounded-lg px-4 py-2 transition-opacity"
            >
              <CreditCard className="w-3.5 h-3.5" />
              پرداخت و تکمیل سفارش
            </button>
            <span className="text-[11px] text-muted-foreground">
              مبلغ: <span className="tnum font-bold text-foreground">{formatPrice(order.payable)}</span> تومان
            </span>
          </div>
        )}
        {canTrack && (
          <div className="flex items-center gap-2 pt-1">
            <button
              onClick={loadShipment}
              className="flex items-center gap-1.5 text-[11px] font-bold text-blue-500 hover:text-blue-600 bg-blue-500/10 hover:bg-blue-500/15 rounded-lg px-3 py-2 transition-colors"
            >
              <Truck className="w-3.5 h-3.5" />
              رهگیری مرسوله
              <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", trackOpen && "rotate-180")} />
            </button>
            {canReturn && (
              <button
                onClick={onReturn}
                className="flex items-center gap-1.5 text-[11px] font-bold text-violet-600 dark:text-violet-400 hover:opacity-80 bg-violet-500/10 rounded-lg px-3 py-2 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                مرجوعی کالا
              </button>
            )}
          </div>
        )}

        {/* پنل رهگیری مرسوله */}
        {trackOpen && (
          <div className="border border-border/60 rounded-xl p-4 bg-secondary/20 animate-in fade-in slide-in-from-top-1 duration-150">
            {trackLoading ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                در حال دریافت اطلاعات مرسوله…
              </div>
            ) : shipment ? (
              <ShipmentTimeline shipment={shipment} carrierName={carrier?.name || shipment.carrierId} />
            ) : (
              <p className="text-[11px] text-muted-foreground text-center py-4 leading-6">
                هنوز مرسوله‌ای برای این سفارش ثبت نشده است.
                پس از آماده‌سازی، کد رهگیری از طریق اعلان و پیامک ارسال می‌شود.
              </p>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between flex-wrap gap-2 px-4 py-3 border-t border-border/60 text-xs">
        <div className="flex items-center gap-3">
          <span className="text-muted-foreground">مبلغ پرداخت‌شده:</span>
          <div className="flex items-baseline gap-1">
            <span className="font-extrabold text-foreground tnum">{formatPrice(order.payable)}</span>
            <span className="text-[10px] text-muted-foreground">تومان</span>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {(order.shippingCost ?? 0) > 0 && (
            <span className="text-[10px] text-muted-foreground">
              (ارسال: {formatPrice(order.shippingCost!)} تومان)
            </span>
          )}
          {order.discountTotal > 0 && (
            <span className="text-digi text-[10px]">(سود شما: {formatPrice(order.discountTotal)} تومان)</span>
          )}
        </div>
      </div>
    </article>
  );
}

/* ---------- تایم‌لاین مرسوله ---------- */
function ShipmentTimeline({ shipment, carrierName }: { shipment: ShipmentRecord; carrierName: string }) {
  const events = [...shipment.events].reverse(); // جدیدترین اول
  const delivered = shipment.status === "delivered";

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-bold">{carrierName}</span>
          <span className="text-muted-foreground">|</span>
          <span className="text-muted-foreground">کد رهگیری:</span>
          <span dir="ltr" className="font-mono font-bold text-blue-500">{shipment.trackingCode}</span>
        </div>
        {shipment.estimatedFrom && !delivered && (
          <span className="text-[10px] text-muted-foreground">
            تحویل تقریبی: {formatDate(shipment.estimatedFrom)}
            {shipment.estimatedTo ? ` تا ${formatDate(shipment.estimatedTo)}` : ""}
          </span>
        )}
      </div>

      <ol className="relative border-s-2 border-border ms-3 space-y-4">
        {events.map((ev, i) => (
          <li key={i} className="ps-5 relative">
            <span
              className={cn(
                "absolute -start-[9px] top-0.5 w-4 h-4 rounded-full border-2 border-card",
                i === 0
                  ? delivered
                    ? "bg-success"
                    : "bg-digi animate-pulse"
                  : "bg-muted-foreground/40"
              )}
            />
            <div className="flex items-center gap-2 flex-wrap">
              <span className={cn("text-xs font-bold", i === 0 ? "text-foreground" : "text-muted-foreground")}>
                {ev.label}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {new Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(ev.at))}
              </span>
            </div>
            {ev.note && <p className="text-[10px] text-muted-foreground mt-0.5 leading-5">{ev.note}</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function WishlistView() {
  const navigate = useApp((s) => s.navigate);
  const wishlist = useWishlist();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!wishlist.ids.length) return;
    let cancelled = false;
    Promise.all(
      wishlist.ids.map((id) =>
        fetch(`/api/products/${id}`)
          .then((r) => r.json())
          .then((d) => d.product)
          .catch(() => null)
      )
    ).then((list) => {
      if (!cancelled) {
        setProducts(list.filter(Boolean));
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
  }, [wishlist.ids]);

  return (
    <div>
      <div className="flex items-center gap-2 mb-5">
        <Heart className="w-5 h-5 text-digi fill-digi" />
        <h1 className="text-lg font-bold text-foreground">علاقه‌مندی‌ها</h1>
        {products.length > 0 && (
          <span className="text-xs text-muted-foreground">({formatPrice(products.length)} کالا)</span>
        )}
      </div>
      {!wishlist.ids.length ? (
        <div className="bg-card rounded-xl py-16 text-center">
          <Heart className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
          <h3 className="font-bold text-foreground mb-1">لیست علاقه‌مندی‌های شما خالی است</h3>
          <p className="text-sm text-muted-foreground mb-5">
            با کلیک روی آیکون قلب، کالاهای مورد علاقه‌تان را ذخیره کنید
          </p>
          <Button onClick={() => navigate({ type: "home" })} className="digi-gradient text-white hover:opacity-90">
            مشاهده محصولات
          </Button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="aspect-[3/4] rounded-xl" />
          ))}
        </div>
      ) : products.length ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      ) : (
        <div className="bg-card rounded-xl py-16 text-center">
          <Heart className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
          <h3 className="font-bold text-foreground mb-1">کالاهای علاقه‌مندی شما یافت نشد</h3>
          <Button onClick={() => navigate({ type: "home" })} className="digi-gradient text-white hover:opacity-90">
            مشاهده محصولات
          </Button>
        </div>
      )}
    </div>
  );
}
