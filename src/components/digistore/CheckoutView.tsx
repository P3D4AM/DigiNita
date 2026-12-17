"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  Award, BadgePercent, Check, CheckCircle2, ChevronLeft, CreditCard, Home, Landmark,
  MapPin, Receipt, ShieldCheck, Sparkles, Truck, Wallet,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { useCart, cartPayable, cartTotal } from "@/store/useCart";
import { useGamify } from "@/store/useGamify";
import { authFetch } from "@/lib/apiClient";
import { formatPrice, IRAN_PROVINCES, fa } from "@/lib/persian";
import { GATEWAYS } from "@/lib/gateways";
import {
  SHIPPING_METHODS, computeShippingCost, estimateDelivery, nextDeliveryDates, DELIVERY_SLOTS,
} from "@/lib/shipping";
import type { AddressInfo, LoyaltyData } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { PaymentDialog } from "./PaymentDialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

export function CheckoutView() {
  const navigate = useApp((s) => s.navigate);
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const items = useCart((s) => s.items);
  const clearCart = useCart((s) => s.clearCart);
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [address, setAddress] = useState<AddressInfo>({
    title: "خانه",
    receiver: user?.name || "",
    phone: user?.phone || "",
    province: "تهران",
    city: "تهران",
    address: "",
    postal: "",
  });
  const [paymentMethod, setPaymentMethod] = useState<"online" | "cod" | "wallet">("online");
  const [gateway, setGateway] = useState<string>(GATEWAYS[0].id);
  // نشست پرداخت آنلاین (Phase 3): سفارش ثبت شده و authority درگاه صادر شده
  const [paySession, setPaySession] = useState<{
    orderId: string; paymentId: string; authority: string; gatewayId: string; amount: number;
  } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const coupon = useCart((s) => s.coupon);

  /* ===== حمل و نقل پیشرفته: روش ارسال + زمان تحویل ===== */
  const [shippingMethod, setShippingMethod] = useState("standard");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [deliverySlot, setDeliverySlot] = useState("");

  /* ===== کیف پول و باشگاه مشتریان ===== */
  const [walletBalance, setWalletBalance] = useState(0);
  const [loyalty, setLoyalty] = useState<LoyaltyData | null>(null);
  const [usePoints, setUsePoints] = useState(false);

  useEffect(() => {
    if (!user) return;
    authFetch("/api/wallet")
      .then((r) => r.json())
      .then((d) => setWalletBalance(d.balance ?? 0))
      .catch(() => {});
    authFetch("/api/loyalty")
      .then((r) => r.json())
      .then((d) => { if (d.points !== undefined) setLoyalty(d); })
      .catch(() => {});
  }, [user]);

  // سبد خالی فقط وقتی نشست پرداخت فعال نیست (Phase 3):
  // بعد از ثبت سفارش آنلاین سبد خالی می‌شود اما دیالوگ درگاه باید باز بماند
  if (!items.length && !paySession) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <p className="text-sm text-muted-foreground mb-4">سبد خرید شما خالی است</p>
        <Button onClick={() => navigate({ type: "home" })}>بازگشت به فروشگاه</Button>
      </div>
    );
  }
  // نشست پرداخت فعال بدون سبد → فقط دیالوگ درگاه رندر می‌شود
  if (!items.length && paySession) {
    return (
      <div>
        <div className="bg-card rounded-xl py-14 text-center text-sm text-muted-foreground">
          سفارش شما ثبت شد — در حال اتصال به درگاه {GATEWAYS.find((g) => g.id === paySession.gatewayId)?.name || ""}…
        </div>
        <PaymentDialog
          gateway={GATEWAYS.find((g) => g.id === paySession.gatewayId) || GATEWAYS[0]}
          amount={paySession.amount}
          authority={paySession.authority}
          onCancel={() => {
            setPaySession(null);
            toast({
              title: "پرداخت لغو شد",
              description: "سفارش شما در «در انتظار پرداخت» است — از لیست سفارش‌ها می‌توانید دوباره پرداخت کنید",
            });
            navigate({ type: "orders" });
          }}
          onResult={(ok) => {
            const oid = paySession.orderId;
            setPaySession(null);
            if (ok) {
              navigate({ type: "order-success", orderId: oid });
            } else {
              toast({
                title: "پرداخت ناموفق بود",
                description: "سفارش در انتظار پرداخت باقی مانده — از لیست سفارش‌ها دوباره تلاش کنید",
                variant: "destructive",
              });
              navigate({ type: "orders" });
            }
          }}
        />
      </div>
    );
  }

  const total = cartTotal(items);
  const payable = cartPayable(items);
  const couponDiscount = coupon ? Math.min(coupon.discount, payable) : 0;
  const afterCoupon = payable - couponDiscount;

  /* ===== محاسبه امتیاز قابل استفاده (حداکثر ۲۰٪ مبلغ) ===== */
  const loyaltyRules = loyalty?.rules;
  const maxRedeemable = (() => {
    if (!loyalty || !loyaltyRules) return 0;
    const byPercent = Math.floor((afterCoupon * loyaltyRules.maxRedeemPercent) / 100 / loyaltyRules.pointValue);
    return Math.max(0, Math.min(loyalty.points, byPercent));
  })();
  const pointsToUse = usePoints ? maxRedeemable : 0;
  const pointsDiscount = pointsToUse * (loyaltyRules?.pointValue || 0);

  const afterPoints = Math.max(0, afterCoupon - pointsDiscount);
  /* ===== هزینه ارسال بر اساس روش انتخابی + استان ===== */
  const itemCount = items.reduce((s, i) => s + i.qty, 0);
  const maxPreparation = Math.max(0, ...items.map((i) => i.preparationDays || 0));
  const isTehran = address.province === "تهران" || !address.province;
  const shipping = computeShippingCost(shippingMethod, afterPoints, address.province, itemCount);
  const slotExtra = DELIVERY_SLOTS.find((s) => s.id === deliverySlot)?.extra || 0;
  const deliveryEstimate = estimateDelivery(shippingMethod, maxPreparation, address.province);
  const finalAmount = afterPoints + shipping + slotExtra;
  const walletInsufficient = walletBalance < finalAmount;
  const dateOptions = nextDeliveryDates(6);

  const validateAddress = () => {
    const e: Record<string, string> = {};
    if (!address.receiver.trim()) e.receiver = "نام گیرنده الزامی است";
    if (!/^09\d{9}$/.test(address.phone)) e.phone = "شماره موبایل معتبر وارد کنید (۰۹…)";
    if (!address.city.trim()) e.city = "نام شهر الزامی است";
    if (address.address.trim().length < 10) e.address = "نشانی دقیق پستی را وارد کنید";
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const placeOrder = async (method: "online" | "cod" | "wallet" = paymentMethod, gw?: string) => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    setSubmitting(true);
    // Phase 2.6 — کلید Idempotency یکتا برای این تلاش پرداخت؛
    // دوبار کلیک/قطع اینترنت = همان سفارش قبلی، نه سفارش دوباره
    const idempotencyKey =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `idem-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const res = await authFetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, qty: i.qty, color: i.color })),
          address,
          couponCode: coupon?.code || undefined,
          paymentMethod: method,
          gateway: method === "online" ? gw || gateway : undefined,
          usePoints: pointsToUse || undefined,
          shippingMethod,
          deliveryDate: deliveryDate || undefined,
          deliverySlot: deliverySlot || undefined,
        }),
      });
      const data = await res.json();
      if (data.order) {
        /* ===== جریان پرداخت آنلاین (Phase 3.3) =====
           سفارش با وضعیت awaiting_payment ثبت شده؛ سفارش فقط با
           Callback+verify سروری درگاه نهایی می‌شود — اینجا فقط
           نشست پرداخت به درگاه باز می‌شود. */
        if (method === "online" && data.payment?.authority) {
          clearCart();
          useGamify.getState().notifyGamify(data.gamify);
          // درگاه واقعی → هدایت مستقیم به بانک
          if (data.payment.mode === "redirect" && data.payment.redirectUrl) {
            window.location.href = data.payment.redirectUrl;
            return;
          }
          // بانک شبیه‌سازی‌شده → فرم درگاه داخل اپ
          setPaySession({
            orderId: data.order.id,
            paymentId: data.payment.id,
            authority: data.payment.authority,
            gatewayId: data.payment.gateway || gw || gateway,
            amount: data.payment.amount || finalAmount,
          });
          return;
        }
        clearCart();
        // توست‌های پاداش گیمیفیکیشن خرید (XP + ماموریت + نشان)
        useGamify.getState().notifyGamify(data.gamify);
        if (data.loyalty?.earned) {
          useGamify.getState().pushToast("points", `+${fa(data.loyalty.earned)} امتیاز باشگاه از این خرید`);
        }
        navigate({ type: "order-success", orderId: data.order.id });
      } else {
        // خطای درگاه بعد از ثبت سفارش — سفارش هست و از لیست سفارشات قابل پرداخت است
        if (data.order && data.code === "GATEWAY_CREATE_FAILED") {
          clearCart();
          toast({
            title: data.error || "صدور نشست پرداخت ناموفق بود",
            description: "سفارش شما ثبت شد — از لیست سفارش‌ها دوباره پرداخت کنید",
          });
          navigate({ type: "orders" });
          return;
        }
        toast({ title: data.error || "خطا در ثبت سفارش", variant: "destructive" });
      }
    } catch {
      toast({ title: "خطا در ارتباط با سرور", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const onPayClick = () => {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    // همه روش‌ها: ابتدا ثبت سفارش؛ درگاه آنلاین بعد از ثبت باز می‌شود
    if (validateAddress()) {
      placeOrder();
    } else {
      toast({ title: "ابتدا اطلاعات ارسال را کامل کنید", variant: "destructive" });
    }
  };

  const steps = ["اطلاعات ارسال", "پرداخت"];

  return (
    <div>
      {/* stepper */}
      <div className="flex items-center justify-center gap-2 mb-6 text-xs sm:text-sm">
        {steps.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <span
              className={cn(
                "w-7 h-7 rounded-full flex items-center justify-center font-bold transition-colors",
                step > i + 1 ? "bg-success text-white" : step === i + 1 ? "digi-gradient text-white" : "bg-secondary text-muted-foreground"
              )}
            >
              {step > i + 1 ? <CheckCircle2 className="w-4 h-4" /> : formatPrice(i + 1)}
            </span>
            <span className={cn(step === i + 1 ? "font-bold text-foreground" : "text-muted-foreground")}>{s}</span>
            {i < steps.length - 1 && <span className="w-8 sm:w-16 h-px bg-border mx-1" />}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5 items-start">
        <div className="bg-card rounded-xl p-5 sm:p-6">
          {step === 1 ? (
            <>
              <h2 className="flex items-center gap-2 font-bold text-foreground mb-5">
                <MapPin className="w-5 h-5 text-digi" />
                آدرس تحویل سفارش
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">نام و نام خانوادگی گیرنده *</label>
                  <Input
                    value={address.receiver}
                    onChange={(e) => setAddress((a) => ({ ...a, receiver: e.target.value }))}
                    placeholder="مثلاً علی محمدی"
                    className={cn("h-11 text-sm", errors.receiver && "border-digi")}
                  />
                  {errors.receiver && <p className="text-[11px] text-digi mt-1">{errors.receiver}</p>}
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">شماره موبایل *</label>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={address.phone}
                    onChange={(e) => setAddress((a) => ({ ...a, phone: e.target.value.replace(/\D/g, "").slice(0, 11) }))}
                    placeholder="09121234567"
                    className={cn("h-11 text-sm text-left", errors.phone && "border-digi")}
                  />
                  {errors.phone && <p className="text-[11px] text-digi mt-1">{errors.phone}</p>}
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">استان</label>
                  <Select
                    value={address.province}
                    onValueChange={(v) => setAddress((a) => ({ ...a, province: v }))}
                  >
                    <SelectTrigger className="h-11 text-sm w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IRAN_PROVINCES.map((p) => (
                        <SelectItem key={p} value={p}>{p}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">شهر *</label>
                  <Input
                    value={address.city}
                    onChange={(e) => setAddress((a) => ({ ...a, city: e.target.value }))}
                    placeholder="مثلاً تهران"
                    className={cn("h-11 text-sm", errors.city && "border-digi")}
                  />
                  {errors.city && <p className="text-[11px] text-digi mt-1">{errors.city}</p>}
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs text-muted-foreground mb-1.5 block">نشانی پستی *</label>
                  <Textarea
                    value={address.address}
                    onChange={(e) => setAddress((a) => ({ ...a, address: e.target.value }))}
                    placeholder="خیابان، کوچه، پلاک و واحد…"
                    rows={3}
                    className={cn("text-sm", errors.address && "border-digi")}
                  />
                  {errors.address && <p className="text-[11px] text-digi mt-1">{errors.address}</p>}
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">کد پستی (اختیاری)</label>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={address.postal}
                    onChange={(e) => setAddress((a) => ({ ...a, postal: e.target.value.replace(/\D/g, "").slice(0, 10) }))}
                    placeholder="1234567890"
                    className="h-11 text-sm text-left"
                  />
                </div>
              </div>

              {/* ===== روش ارسال (ماژول حمل و نقل پیشرفته) ===== */}
              <h3 className="flex items-center gap-2 font-bold text-foreground mt-8 mb-1.5">
                <Truck className="w-4.5 h-4.5 text-digi" />
                روش ارسال
              </h3>
              <p className="text-[11px] text-muted-foreground mb-3">
                {maxPreparation > 0
                  ? `این سفارش شامل کالاهایی با ${formatPrice(maxPreparation)} روز زمان آماده‌سازی است و زمان تحویل بر اساس آن محاسبه شده.`
                  : "زمان تحویل تخمینی بر اساس روش ارسال و مقصد شما محاسبه می‌شود."}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-4">
                {SHIPPING_METHODS.filter((m) => !m.tehranOnly || isTehran).map((m) => {
                  const cost = computeShippingCost(m.id, afterPoints, address.province, itemCount);
                  const est = estimateDelivery(m.id, maxPreparation, address.province);
                  return (
                    <button
                      key={m.id}
                      onClick={() => {
                        setShippingMethod(m.id);
                        if (m.id !== "express") setDeliverySlot("");
                      }}
                      className={cn(
                        "rounded-xl border p-3.5 text-right transition-all",
                        shippingMethod === m.id ? "border-digi bg-digi/5 shadow-sm" : "border-border hover:border-digi/40"
                      )}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="text-xl shrink-0">{m.icon}</span>
                          <span className="text-xs font-bold truncate">{m.title}</span>
                        </span>
                        <span className={cn("text-xs font-extrabold shrink-0 tnum", !cost ? "text-success" : "text-foreground")}>
                          {!cost ? "رایگان" : formatPrice(cost)}
                        </span>
                      </span>
                      <span className="block text-[10px] text-muted-foreground mt-1.5 leading-4">
                        {m.desc} — تحویل {est.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* ===== زمان تحویل دلخواه ===== */}
              <h3 className="flex items-center gap-2 font-bold text-foreground mt-6 mb-1.5">
                <Sparkles className="w-4.5 h-4.5 text-digi" />
                زمان تحویل دلخواه (اختیاری)
              </h3>
              <p className="text-[11px] text-muted-foreground mb-3">
                تاریخ و بازه ساعتی موردنظر خود را انتخاب کنید؛ در صورت امکان، مرسوله در همین بازه ارسال می‌شود.
              </p>
              <div className="flex items-center gap-2 mb-3 overflow-x-auto pb-1">
                {dateOptions.map((d) => (
                  <button
                    key={d.iso}
                    onClick={() => setDeliveryDate(deliveryDate === d.iso ? "" : d.iso)}
                    className={cn(
                      "shrink-0 rounded-xl border px-3.5 py-2.5 text-center transition-all min-w-[86px]",
                      deliveryDate === d.iso ? "border-digi bg-digi/5" : "border-border hover:border-digi/40"
                    )}
                  >
                    <span className="block text-[10px] text-muted-foreground">{d.weekday}</span>
                    <span className="block text-sm font-extrabold tnum mt-0.5">{d.dayLabel} {d.monthLabel}</span>
                  </button>
                ))}
              </div>
              {deliveryDate && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2 animate-in fade-in slide-in-from-top-1 duration-150">
                  {DELIVERY_SLOTS.map((s) => (
                    <button
                      key={s.id}
                      onClick={() => setDeliverySlot(deliverySlot === s.id ? "" : s.id)}
                      className={cn(
                        "rounded-lg border px-2 py-2.5 text-center transition-all",
                        deliverySlot === s.id ? "border-digi bg-digi/5" : "border-border hover:border-digi/40"
                      )}
                    >
                      <span className="block text-[11px] font-bold">{s.label}</span>
                      {s.extra > 0 && (
                        <span className="block text-[10px] text-digi mt-0.5 tnum">+{formatPrice(s.extra)} تومان</span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              <Button
                onClick={() => validateAddress() && setStep(2)}
                className="mt-6 digi-gradient text-white hover:opacity-90 font-bold px-8"
              >
                ادامه و انتخاب پرداخت
                <ChevronLeft className="w-4 h-4" />
              </Button>
            </>
          ) : (
            <>
              <h2 className="flex items-center gap-2 font-bold text-foreground mb-5">
                <CreditCard className="w-5 h-5 text-digi" />
                روش پرداخت
              </h2>
              <div className="space-y-3">
                {[
                  { id: "online", icon: CreditCard, title: "پرداخت اینترنتی", desc: "پرداخت امن از طریق درگاه بانکی" },
                  {
                    id: "wallet",
                    icon: Wallet,
                    title: "کیف پول دیجی‌استور",
                    desc: `موجودی فعلی: ${formatPrice(walletBalance)} تومان${walletInsufficient ? " — برای این سفارش کافی نیست" : ""}`,
                    disabled: walletBalance <= 0,
                  },
                  { id: "cod", icon: Truck, title: "پرداخت در محل", desc: "پرداخت هنگام تحویل کالا (فقط تهران)" },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => !m.disabled && setPaymentMethod(m.id as typeof paymentMethod)}
                    disabled={m.disabled}
                    className={cn(
                      "w-full flex items-center gap-4 rounded-xl border p-4 text-right transition-all",
                      paymentMethod === m.id ? "border-digi bg-digi/5" : "border-border hover:border-digi/40",
                      m.disabled && "opacity-50 cursor-not-allowed hover:border-border"
                    )}
                  >
                    <span className={cn(
                      "w-11 h-11 rounded-full flex items-center justify-center",
                      paymentMethod === m.id ? "digi-gradient text-white" : "bg-secondary text-muted-foreground"
                    )}>
                      <m.icon className="w-5 h-5" />
                    </span>
                    <span className="flex-1">
                      <span className="block text-sm font-bold text-foreground">{m.title}</span>
                      <span className="block text-xs text-muted-foreground mt-0.5">{m.desc}</span>
                    </span>
                    <span className={cn(
                      "w-5 h-5 rounded-full border-2 flex items-center justify-center",
                      paymentMethod === m.id ? "border-digi" : "border-border"
                    )}>
                      {paymentMethod === m.id && <span className="w-2.5 h-2.5 rounded-full bg-digi" />}
                    </span>
                  </button>
                ))}
              </div>

              {/* loyalty points redemption */}
              {loyalty && maxRedeemable > 0 && (
                <div className={cn(
                  "mt-4 rounded-xl border p-4 flex items-center gap-3 transition-all",
                  usePoints ? "border-digi bg-digi/5" : "border-border bg-secondary/30"
                )}>
                  <span className={cn(
                    "w-10 h-10 rounded-full grid place-items-center shrink-0",
                    usePoints ? "digi-gradient text-white" : "bg-amber-500/10 text-amber-500"
                  )}>
                    <Award className="w-5 h-5" />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-foreground">
                      استفاده از امتیاز باشگاه مشتریان
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-0.5 leading-5">
                      {formatPrice(maxRedeemable)} امتیاز از {formatPrice(loyalty.points)} امتیاز — معادل
                      <b className="text-digi tnum"> {formatPrice(maxRedeemable * (loyaltyRules?.pointValue || 100))} تومان </b>
                      تخفیف (حداکثر {formatPrice(loyaltyRules?.maxRedeemPercent || 20)}٪ مبلغ سفارش)
                    </p>
                  </div>
                  <button
                    onClick={() => setUsePoints(!usePoints)}
                    role="switch"
                    aria-checked={usePoints}
                    className={cn(
                      "relative w-11 h-6 rounded-full transition-colors shrink-0",
                      usePoints ? "bg-digi" : "bg-muted-foreground/30"
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all",
                        usePoints ? "right-0.5" : "right-[22px]"
                      )}
                    />
                  </button>
                </div>
              )}

              {/* gateway picker (online) */}
              {paymentMethod === "online" && (
                <div className="mt-5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-foreground mb-1">
                    <Landmark className="w-4 h-4 text-digi" />
                    انتخاب درگاه پرداخت
                  </h3>
                  <p className="text-[11px] text-muted-foreground mb-3">
                    تمامی درگاه‌ها از کارت‌های عضو شبکه شتاب پشتیبانی می‌کنند
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {GATEWAYS.map((g) => {
                      const selected = gateway === g.id;
                      return (
                        <button
                          key={g.id}
                          onClick={() => setGateway(g.id)}
                          className={cn(
                            "relative rounded-xl border p-3.5 text-right transition-all overflow-hidden group",
                            selected ? "border-digi shadow-sm" : "border-border hover:border-digi/40"
                          )}
                        >
                          <span
                            className="absolute inset-x-0 top-0 h-1"
                            style={{ background: `linear-gradient(270deg, ${g.color}, ${g.colorDark})` }}
                          />
                          <span className="flex items-center gap-2.5">
                            <span
                              className="w-9 h-9 rounded-lg grid place-items-center text-white shrink-0"
                              style={{ background: `linear-gradient(135deg, ${g.color}, ${g.colorDark})` }}
                            >
                              <Landmark className="w-4.5 h-4.5" />
                            </span>
                            <span className="min-w-0">
                              <span className="flex items-center gap-1.5">
                                <span className="text-xs font-bold text-foreground truncate">{g.name}</span>
                                {selected && <Check className="w-3.5 h-3.5 text-digi shrink-0" />}
                              </span>
                              <span className="block text-[10px] text-muted-foreground mt-0.5">کارمزد: {g.fee}</span>
                            </span>
                          </span>
                          <span className="block text-[10px] text-muted-foreground/80 mt-2.5 leading-4 line-clamp-2">
                            {g.desc}
                          </span>
                          {selected && (
                            <span className="absolute inset-0 rounded-xl ring-2 ring-digi/25 pointer-events-none" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* address review */}
              <div className="mt-6 rounded-xl bg-secondary/40 p-4 flex items-start gap-3">
                <Home className="w-5 h-5 text-digi shrink-0 mt-0.5" />
                <div className="text-xs text-foreground/80 leading-6">
                  <p className="font-bold text-foreground text-sm mb-1">{address.title} — {address.receiver}</p>
                  <p>{address.province}، {address.city}، {address.address}</p>
                  <p className="mt-1 text-muted-foreground" dir="ltr">{address.phone}</p>
                </div>
                <button
                  onClick={() => setStep(1)}
                  className="text-xs text-digi hover:underline ms-auto shrink-0"
                >
                  ویرایش
                </button>
              </div>

              {/* selected gateway + coupon summary chips */}
              <div className="mt-4 flex items-center flex-wrap gap-2">
                {paymentMethod === "online" && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] bg-secondary/60 border border-border rounded-full px-3 py-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-digi" />
                    درگاه:
                    <b className="text-foreground">{GATEWAYS.find((g) => g.id === gateway)?.name}</b>
                  </span>
                )}
                {coupon && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] bg-digi/5 border border-digi/20 text-digi rounded-full px-3 py-1.5">
                    <BadgePercent className="w-3.5 h-3.5" />
                    کد <b dir="ltr">{coupon.code}</b> — {formatPrice(couponDiscount)} تومان تخفیف
                  </span>
                )}
              </div>

              <Button
                onClick={onPayClick}
                disabled={submitting}
                className="mt-4 digi-gradient text-white hover:opacity-90 font-bold px-8 w-full sm:w-auto"
              >
                {submitting
                  ? "در حال ثبت سفارش…"
                  : paymentMethod === "online"
                    ? `پرداخت با درگاه ${GATEWAYS.find((g) => g.id === gateway)?.name} (${formatPrice(finalAmount)} تومان)`
                    : `ثبت سفارش (${formatPrice(finalAmount)} تومان)`}
              </Button>
            </>
          )}
        </div>

        {/* order summary */}
        <aside className="bg-card rounded-xl p-5 sticky top-32">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground mb-4 pb-3 border-b border-border">
            <Receipt className="w-4 h-4 text-digi" />
            خلاصه سفارش ({formatPrice(items.reduce((s, i) => s + i.qty, 0))} کالا)
          </h3>
          <div className="space-y-3 max-h-60 overflow-y-auto custom-scroll mb-4">
            {items.map((i) => (
              <div key={`${i.productId}__${i.color?.name || ""}`} className="flex items-center gap-3">
                <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-secondary/60 shrink-0 border border-border/40">
                  <Image src={i.image} alt={i.title} fill className="object-contain p-1" unoptimized />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] text-foreground line-clamp-1">{i.title}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">
                    {i.color?.name ? `${i.color.name} • ` : ""}{formatPrice(i.qty)} عدد
                  </p>
                </div>
                <span className="text-[11px] font-bold tnum shrink-0">
                  {formatPrice((i.discount ? Math.round((i.price * (100 - i.discount)) / 100 / 1000) * 1000 : i.price) * i.qty)}
                </span>
              </div>
            ))}
          </div>
          <div className="space-y-2.5 text-xs border-t border-border pt-4">
            <div className="flex justify-between">
              <span className="text-muted-foreground">قیمت کالاها</span>
              <span className="tnum">{formatPrice(total)}</span>
            </div>
            {total - payable > 0 && (
              <div className="flex justify-between text-digi">
                <span>تخفیف کالاها</span>
                <span className="tnum">{formatPrice(total - payable)}</span>
              </div>
            )}
            {coupon && couponDiscount > 0 && (
              <div className="flex justify-between text-digi">
                <span className="flex items-center gap-1">
                  <BadgePercent className="w-3.5 h-3.5" />
                  کد تخفیف ({coupon.code})
                </span>
                <span className="tnum">−{formatPrice(couponDiscount)}</span>
              </div>
            )}
            {pointsDiscount > 0 && (
              <div className="flex justify-between text-digi">
                <span className="flex items-center gap-1">
                  <Award className="w-3.5 h-3.5" />
                  امتیاز باشگاه ({formatPrice(pointsToUse)} امتیاز)
                </span>
                <span className="tnum">−{formatPrice(pointsDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground flex items-center gap-1">
                <Truck className="w-3.5 h-3.5" />
                ارسال ({SHIPPING_METHODS.find((m) => m.id === shippingMethod)?.title.split("(")[0]})
              </span>
              <span className={cn("tnum", !shipping && "text-success")}>
                {shipping ? formatPrice(shipping) : "رایگان"}
              </span>
            </div>
            {slotExtra > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">بسته تحویل خاص</span>
                <span className="tnum">{formatPrice(slotExtra)}</span>
              </div>
            )}
            {deliveryEstimate && (
              <p className="text-[10px] text-muted-foreground bg-secondary/40 rounded-lg px-2.5 py-2 leading-5 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-digi shrink-0" />
                تحویل تقریبی: {deliveryEstimate.label} پس از تأیید سفارش
              </p>
            )}
            <div className="flex justify-between pt-2.5 border-t border-border font-bold text-sm">
              <span>مبلغ قابل پرداخت</span>
              <span className="text-digi tnum">{formatPrice(finalAmount)}</span>
            </div>
          </div>
        </aside>
      </div>

      {/* صفحه بانک (شبیه‌سازی‌شده) — Phase 3: سفارش قبلاً ثبت شده و
          فقط با verify سروری درگاه نهایی می‌شود */}
      {paySession && (
        <PaymentDialog
          gateway={GATEWAYS.find((g) => g.id === paySession.gatewayId) || GATEWAYS[0]}
          amount={paySession.amount}
          authority={paySession.authority}
          onCancel={() => {
            setPaySession(null);
            toast({
              title: "پرداخت لغو شد",
              description: "سفارش شما در «در انتظار پرداخت» است — از لیست سفارش‌ها می‌توانید دوباره پرداخت کنید",
            });
            navigate({ type: "orders" });
          }}
          onResult={(ok) => {
            const oid = paySession.orderId;
            setPaySession(null);
            if (ok) {
              navigate({ type: "order-success", orderId: oid });
            } else {
              toast({
                title: "پرداخت ناموفق بود",
                description: "سفارش در انتظار پرداخت باقی مانده — از لیست سفارش‌ها دوباره تلاش کنید",
                variant: "destructive",
              });
              navigate({ type: "orders" });
            }
          }}
        />
      )}
    </div>
  );
}

export function OrderSuccessView({ orderId }: { orderId: string }) {
  const navigate = useApp((s) => s.navigate);
  return (
    <div className="bg-card rounded-xl py-16 px-4 text-center">
      <span className="w-24 h-24 rounded-full bg-success-light flex items-center justify-center mx-auto mb-6">
        <CheckCircle2 className="w-12 h-12 text-success" />
      </span>
      <h1 className="text-xl font-extrabold text-foreground mb-2">سفارش شما با موفقیت ثبت شد!</h1>
      <p className="text-sm text-muted-foreground mb-1">شماره سفارش:</p>
      <p className="text-lg font-extrabold text-digi tnum mb-6" dir="ltr">{orderId}</p>
      <div className="max-w-md mx-auto bg-secondary/40 rounded-xl p-4 text-xs text-foreground/75 leading-6 mb-8">
        سفارش شما در حال آماده‌سازی است و به‌زودی ارسال می‌شود. می‌توانید وضعیت سفارش را از بخش
        «سفارش‌های من» دنبال کنید. پرداخت شما با موفقیت انجام شد.
      </div>
      <div className="flex items-center justify-center gap-3 flex-wrap">
        <Button onClick={() => navigate({ type: "orders" })} variant="outline" className="text-sm">
          پیگیری سفارش
        </Button>
        <Button onClick={() => navigate({ type: "home" })} className="digi-gradient text-white hover:opacity-90 text-sm">
          ادامه خرید
        </Button>
      </div>
    </div>
  );
}
