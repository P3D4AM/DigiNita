"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle, CheckCircle2, Clock, CreditCard, Info, Loader2,
  Package, PackageSearch, RotateCcw, Truck, Wallet, XCircle,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { authFetch } from "@/lib/apiClient";
import { formatPrice, formatDate } from "@/lib/persian";
import type { OrderRecord, ReturnRequestRecord } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ================================================================
   ویوی مرجوعی سفارش — ثبت درخواست جدید + پیگیری درخواست‌ها
   ================================================================ */

const REASONS: { id: string; label: string; hint: string }[] = [
  { id: "damaged", label: "کالا هنگام ارسال آسیب دیده است", hint: "خرابی ناشی از حمل‌ونقل" },
  { id: "wrong_item", label: "کالای ارسال‌شده متفاوت از سفارش است", hint: "مغایرت مدل یا رنگ" },
  { id: "defective", label: "کالا معیوب است / کار نمی‌کند", hint: "ایراد فنی" },
  { id: "not_as_described", label: "مغایرت با توضیحات سایت", hint: "مشخصات اعلام‌شده درست نیست" },
  { id: "changed_mind", label: "منصرف شدم", hint: "کالای باز نشده و بدون استفاده" },
  { id: "late_delivery", label: "ارسال دیرتر از موعد", hint: "تحویل پس از بازه تعیین‌شده" },
];

const STATUS_STEPS = [
  { id: "pending", label: "ثبت درخواست", icon: Clock },
  { id: "approved", label: "تأیید دیجی‌استور", icon: CheckCircle2 },
  { id: "picked_up", label: "دریافت کالا توسط پیک", icon: Truck },
  { id: "inspecting", label: "بررسی کالا", icon: PackageSearch },
  { id: "refunded", label: "بازپرداخت", icon: Wallet },
];

const STATUS_STYLES: Record<string, { label: string; color: string; icon: any }> = {
  pending: { label: "در انتظار بررسی", color: "text-amber-600 bg-amber-500/10", icon: Clock },
  approved: { label: "تأیید شد — در انتظار دریافت", color: "text-blue-500 bg-blue-500/10", icon: CheckCircle2 },
  pickup_scheduled: { label: "پیک دریافت اعلام شد", color: "text-blue-500 bg-blue-500/10", icon: Truck },
  picked_up: { label: "کالا دریافت شد", color: "text-violet-500 bg-violet-500/10", icon: Truck },
  inspecting: { label: "در حال بررسی کالا", color: "text-violet-500 bg-violet-500/10", icon: PackageSearch },
  refunded: { label: "بازپرداخت شد", color: "text-success bg-success/10", icon: Wallet },
  rejected: { label: "رد شد", color: "text-digi bg-digi/10", icon: XCircle },
  cancelled: { label: "لغو شد", color: "text-muted-foreground bg-secondary", icon: XCircle },
};

export function ReturnsView() {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const [tab, setTab] = useState<"new" | "list">("list");
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [returns, setReturns] = useState<ReturnRequestRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    Promise.all([
      authFetch("/api/orders").then((r) => r.json()).catch(() => ({ orders: [] })),
      authFetch("/api/returns").then((r) => r.json()).catch(() => ({ returns: [] })),
    ]).then(([o, r]) => {
      if (cancelled) return;
      setOrders(o.orders || []);
      setReturns(r.returns || []);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [user]);

  if (!user) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <RotateCcw className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-2">برای مدیریت مرجوعی‌ها وارد حساب شوید</h3>
        <Button onClick={() => setAuthOpen(true)} className="digi-gradient text-white hover:opacity-90">
          ورود | ثبت‌نام
        </Button>
      </div>
    );
  }

  // سفارش‌های قابل مرجوعی: تحویل‌شده + در بازه ۷ روزه + بدون درخواست فعال
  const now = Date.now();
  const activeOrderIds = new Set(
    returns
      .filter((r) => !["refunded", "rejected", "cancelled"].includes(r.status))
      .map((r) => r.orderId)
  );
  const eligible = orders.filter(
    (o) =>
      o.status === "delivered" &&
      !activeOrderIds.has(o.id) &&
      (now - new Date(o.createdAt).getTime()) / 86400000 <= 7
  );

  const tabs = [
    { id: "list" as const, label: "درخواست‌های من", count: returns.length },
    { id: "new" as const, label: "ثبت مرجوعی جدید", count: eligible.length },
  ];

  return (
    <div>
      <div className="flex items-center gap-2 mb-5">
        <RotateCcw className="w-5 h-5 text-digi" />
        <h1 className="text-lg font-bold text-foreground">مرجوعی سفارش</h1>
      </div>

      {/* تب‌ها */}
      <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors shrink-0",
              tab === t.id ? "digi-gradient text-white" : "bg-card border border-border text-muted-foreground hover:border-digi/40"
            )}
          >
            {t.label}
            {t.count > 0 && (
              <span className={cn(
                "min-w-5 h-5 px-1 rounded-full text-[10px] flex items-center justify-center tnum",
                tab === t.id ? "bg-white/20" : "bg-digi/10 text-digi"
              )}>
                {formatPrice(t.count)}
              </span>
            )}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-48 rounded-xl" />
          <Skeleton className="h-48 rounded-xl" />
        </div>
      ) : tab === "new" ? (
        <NewReturnForm
          eligible={eligible}
          hasReturns={returns.length > 0}
          onSubmitted={() => {
            setTab("list");
            // refresh list
            authFetch("/api/returns")
              .then((r) => r.json())
              .then((d) => setReturns(d.returns || []))
              .catch(() => {});
          }}
        />
      ) : (
        <ReturnsList returns={returns} />
      )}
    </div>
  );
}

/* ================================================================ */
/* فرم ثبت مرجوعی جدید                                              */
/* ================================================================ */

function NewReturnForm({
  eligible, hasReturns, onSubmitted,
}: {
  eligible: OrderRecord[];
  hasReturns: boolean;
  onSubmitted: () => void;
}) {
  const user = useAuth((s) => s.user)!;
  const [orderId, setOrderId] = useState("");
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [refundMethod, setRefundMethod] = useState("wallet");
  const [submitting, setSubmitting] = useState(false);

  const order = eligible.find((o) => o.id === orderId);

  const toggleItem = (productId: string, qty: number) => {
    setSelected((s) => {
      const next = { ...s };
      if (next[productId]) delete next[productId];
      else next[productId] = Math.min(1, qty);
      return next;
    });
  };

  const setQty = (productId: string, max: number, qty: number) => {
    setSelected((s) => ({ ...s, [productId]: Math.max(1, Math.min(qty, max)) }));
  };

  const refundEstimate = order
    ? order.items
        .filter((i) => selected[i.productId])
        .reduce((sum, i) => {
          const unit = i.discount ? Math.round((i.price * (100 - i.discount)) / 100 / 1000) * 1000 : i.price;
          return sum + unit * selected[i.productId];
        }, 0)
    : 0;

  const submit = async () => {
    if (!order) return toast.error("سفارش را انتخاب کنید");
    const items = order.items
      .filter((i) => selected[i.productId])
      .map((i) => ({ productId: i.productId, qty: selected[i.productId] }));
    if (!items.length) return toast.error("حداقل یک قلم کالا انتخاب کنید");
    if (!reason) return toast.error("دلیل مرجوعی را انتخاب کنید");

    setSubmitting(true);
    try {
      const res = await authFetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          items,
          reason,
          description,
          refundMethod,
        }),
      });
      const d = await res.json();
      if (res.ok) {
        toast.success("درخواست مرجوعی شما ثبت شد و تا ۲۴ ساعت بررسی می‌شود");
        onSubmitted();
      } else {
        toast.error(d.error || "خطا در ثبت درخواست");
      }
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  if (!eligible.length) {
    return (
      <div className="bg-card rounded-xl py-16 text-center">
        <PackageSearch className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-1">
          {hasReturns ? "سفارش قابل مرجوعی جدیدی ندارید" : "سفارش تحویل‌شده‌ای برای مرجوعی ندارید"}
        </h3>
        <p className="text-xs text-muted-foreground leading-6 max-w-md mx-auto px-4">
          فقط سفارش‌های «تحویل‌شده» تا ۷ روز پس از خرید قابل مرجوع کردن هستند.
          وضعیت سفارش خود را از بخش «سفارش‌های من» بررسی کنید.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* انتخاب سفارش */}
      <section className="bg-card rounded-xl border border-border/60 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 font-bold text-sm mb-4">
          <span className="w-6 h-6 rounded-full digi-gradient text-white text-[11px] grid place-items-center">۱</span>
          انتخاب سفارش
        </h2>
        <div className="space-y-2">
          {eligible.map((o) => (
            <button
              key={o.id}
              onClick={() => { setOrderId(o.id); setSelected({}); }}
              className={cn(
                "w-full flex items-center justify-between gap-3 rounded-lg border p-3 text-right transition-colors",
                orderId === o.id ? "border-digi bg-digi/[0.04]" : "border-border hover:border-digi/40"
              )}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Package className="w-4 h-4 text-muted-foreground shrink-0" />
                <span className="min-w-0">
                  <span className="block text-xs font-bold">
                    سفارش <span dir="ltr">{o.id.slice(-8)}</span> — {formatPrice(o.items.length)} قلم کالا
                  </span>
                  <span className="block text-[10px] text-muted-foreground mt-0.5">{formatDate(o.createdAt)}</span>
                </span>
              </span>
              <CheckCircle2 className={cn("w-5 h-5 shrink-0", orderId === o.id ? "text-digi" : "text-border")} />
            </button>
          ))}
        </div>
      </section>

      {order && (
        <>
          {/* انتخاب اقلام */}
          <section className="bg-card rounded-xl border border-border/60 p-4 sm:p-5">
            <h2 className="flex items-center gap-2 font-bold text-sm mb-4">
              <span className="w-6 h-6 rounded-full digi-gradient text-white text-[11px] grid place-items-center">۲</span>
              انتخاب کالاهای مرجوعی
            </h2>
            <div className="space-y-2">
              {order.items.map((item, i) => {
                const active = !!selected[item.productId];
                const max = item.qty;
                return (
                  <div
                    key={i}
                    className={cn(
                      "flex items-center gap-3 rounded-lg border p-3 transition-colors",
                      active ? "border-digi bg-digi/[0.04]" : "border-border"
                    )}
                  >
                    <button onClick={() => toggleItem(item.productId, max)} className="shrink-0" aria-label="انتخاب کالا">
                      <CheckCircle2 className={cn("w-5 h-5", active ? "text-digi" : "text-border")} />
                    </button>
                    <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-secondary/60 shrink-0 border border-border/40">
                      <Image src={item.image} alt={item.title} fill className="object-contain p-1" unoptimized />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-medium line-clamp-1">{item.title}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        {item.color?.name ? `${item.color.name} • ` : ""}خرید {formatPrice(max)} عددی
                      </p>
                    </div>
                    {active && max > 1 && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => setQty(item.productId, max, selected[item.productId] - 1)}
                          className="w-6 h-6 rounded-md border border-border text-xs font-bold hover:border-digi"
                        >
                          −
                        </button>
                        <span className="w-7 text-center text-xs font-bold tnum">{formatPrice(selected[item.productId])}</span>
                        <button
                          onClick={() => setQty(item.productId, max, selected[item.productId] + 1)}
                          className="w-6 h-6 rounded-md border border-border text-xs font-bold hover:border-digi"
                        >
                          +
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* دلیل و روش بازپرداخت */}
          <section className="bg-card rounded-xl border border-border/60 p-4 sm:p-5 space-y-4">
            <h2 className="flex items-center gap-2 font-bold text-sm">
              <span className="w-6 h-6 rounded-full digi-gradient text-white text-[11px] grid place-items-center">۳</span>
              دلیل مرجوعی و روش بازپرداخت
            </h2>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">دلیل مرجوعی *</label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger className="h-11 text-sm w-full">
                  <SelectValue placeholder="دلیل را انتخاب کنید…" />
                </SelectTrigger>
                <SelectContent>
                  {REASONS.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      <span className="text-xs">{r.label}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">توضیحات (اختیاری)</label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value.slice(0, 800))}
                placeholder="لطفاً جزئیات مشکل را توضیح دهید…"
                rows={3}
                className="text-sm"
              />
            </div>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">روش بازپرداخت *</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "wallet", icon: Wallet, title: "کیف پول دیجی‌استور", desc: "واریز آنی پس از تأیید" },
                  { id: "card", icon: CreditCard, title: "حساب بانکی", desc: "واریز ۲ تا ۵ روز کاری" },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setRefundMethod(m.id)}
                    className={cn(
                      "rounded-lg border p-3 text-right transition-colors",
                      refundMethod === m.id ? "border-digi bg-digi/[0.04]" : "border-border hover:border-digi/40"
                    )}
                  >
                    <m.icon className={cn("w-4.5 h-4.5 mb-1.5", refundMethod === m.id ? "text-digi" : "text-muted-foreground")} />
                    <span className="block text-xs font-bold">{m.title}</span>
                    <span className="block text-[10px] text-muted-foreground mt-0.5">{m.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* خلاصه و ارسال */}
            <div className="rounded-lg bg-secondary/50 border border-border/60 p-3.5 flex items-center justify-between flex-wrap gap-2">
              <div className="text-xs">
                <span className="text-muted-foreground">مبلغ تخمینی بازپرداخت: </span>
                <span className="font-extrabold text-foreground tnum">{formatPrice(refundEstimate)}</span>
                <span className="text-[10px] text-muted-foreground"> تومان</span>
              </div>
              <Button
                onClick={submit}
                disabled={submitting || !Object.keys(selected).length || !reason}
                className="digi-gradient text-white hover:opacity-90 gap-1.5 h-10 text-xs"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
                ثبت درخواست مرجوعی
              </Button>
            </div>

            <p className="flex items-start gap-1.5 text-[11px] leading-5 text-muted-foreground">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              با ثبت درخواست، پیک در روزهای آینده برای دریافت کالا مراجعه می‌کند. پس از بررسی کارشناسان
              (حداکثر ۴۸ ساعت)، مبلغ به کیف پول یا حساب شما بازگردانده می‌شود. کالا باید به‌صورت بازنشده و
              با تمام لوازم همراه ارسال شود.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

/* ================================================================ */
/* لیست درخواست‌های مرجوعی                                          */
/* ================================================================ */

function ReturnsList({ returns }: { returns: ReturnRequestRecord[] }) {
  if (!returns.length) {
    return (
      <div className="bg-card rounded-xl py-16 text-center">
        <PackageSearch className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-1">درخواست مرجوعی ندارید</h3>
        <p className="text-xs text-muted-foreground">
          اگر از کالای دریافتی ناراضی بودید، از تب «ثبت مرجوعی جدید» درخواست دهید
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {returns.map((r) => {
        const st = STATUS_STYLES[r.status] || STATUS_STYLES.pending;
        const reason = REASONS.find((x) => x.id === r.reason);
        const currentStepIndex = STATUS_STEPS.findIndex((s) => s.id === r.status);
        const isTerminal = ["refunded", "rejected", "cancelled"].includes(r.status);

        return (
          <article key={r.id} className="bg-card rounded-xl border border-border/60 overflow-hidden">
            {/* هدر */}
            <div className="flex items-center justify-between flex-wrap gap-2 p-4 border-b border-border/60 bg-secondary/30">
              <div className="flex items-center gap-3">
                <span className={cn("flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold", st.color)}>
                  <st.icon className="w-3.5 h-3.5" />
                  {st.label}
                </span>
                <span className="text-[11px] text-muted-foreground">{formatDate(r.createdAt)}</span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                کد پیگیری: <span dir="ltr" className="font-medium text-foreground">{r.id.slice(-8)}</span>
              </span>
            </div>

            {/* تایم‌لاین وضعیت */}
            {!["rejected", "cancelled"].includes(r.status) && (
              <div className="px-4 pt-4 overflow-x-auto">
                <div className="flex items-center min-w-[420px]">
                  {STATUS_STEPS.map((step, i) => {
                    const done = r.status === "refunded" || i < currentStepIndex;
                    const active = i === currentStepIndex;
                    return (
                      <div key={step.id} className="flex items-center flex-1 last:flex-none">
                        <div className="flex flex-col items-center gap-1 shrink-0">
                          <span
                            className={cn(
                              "w-8 h-8 rounded-full grid place-items-center border-2 transition-colors",
                              done
                                ? "bg-success border-success text-white"
                                : active
                                  ? "bg-digi/10 border-digi text-digi"
                                  : "bg-secondary border-border text-muted-foreground/50"
                            )}
                          >
                            {done ? <CheckCircle2 className="w-4 h-4" /> : <step.icon className="w-4 h-4" />}
                          </span>
                          <span
                            className={cn(
                              "text-[9px] whitespace-nowrap",
                              active ? "font-bold text-foreground" : "text-muted-foreground"
                            )}
                          >
                            {step.label}
                          </span>
                        </div>
                        {i < STATUS_STEPS.length - 1 && (
                          <span
                            className={cn(
                              "flex-1 h-0.5 mx-1.5 -mt-4",
                              i < currentStepIndex || r.status === "refunded" ? "bg-success" : "bg-border"
                            )}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* اقلام */}
            <div className="p-4 space-y-2">
              {r.items.map((item, i) => (
                <div key={i} className="flex items-center gap-3">
                  <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-secondary/60 shrink-0 border border-border/40">
                    <Image src={item.image} alt={item.title} fill className="object-contain p-1" unoptimized />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium line-clamp-1">{item.title}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5">
                      {formatPrice(item.qty)} عدد × {formatPrice(item.price)} تومان
                    </p>
                  </div>
                </div>
              ))}
            </div>

            {/* فوتر */}
            <div className="px-4 pb-4 space-y-2">
              <div className="flex items-center justify-between flex-wrap gap-2 text-xs border-t border-border/60 pt-3">
                <span className="text-muted-foreground">
                  دلیل: <span className="text-foreground font-medium">{reason?.label || r.reason}</span>
                </span>
                <span className="flex items-baseline gap-1">
                  <span className="text-muted-foreground">مبلغ بازپرداخت:</span>
                  <span className={cn("font-extrabold tnum", r.status === "refunded" ? "text-success" : "text-foreground")}>
                    {formatPrice(r.refundAmount)}
                  </span>
                  <span className="text-[10px] text-muted-foreground">تومان</span>
                  <span className="text-[10px] text-muted-foreground">
                    ({r.refundMethod === "wallet" ? "کیف پول" : "حساب بانکی"})
                  </span>
                </span>
              </div>
              {r.adminNote && (
                <p className="text-[11px] leading-5 text-muted-foreground bg-secondary/40 rounded-lg px-3 py-2 border border-border/50">
                  <b className="text-foreground">یادداشت دیجی‌استور: </b>
                  {r.adminNote}
                </p>
              )}
              {r.status === "rejected" && (
                <p className="flex items-center gap-1.5 text-[11px] text-digi">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  در صورت اعتراض به این نتیجه، با پشتیبانی ۶۴۶۴ تماس بگیرید.
                </p>
              )}
              {isTerminal && r.status === "refunded" && (
                <p className="flex items-center gap-1.5 text-[11px] text-success">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  مبلغ به کیف پول شما واریز شد — از بخش «کیف پول من» قابل مشاهده است.
                </p>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
