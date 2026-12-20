"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bike, CheckCircle2, Clock, Loader2, Package, PackagePlus, Search, Truck, PackageCheck,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { useAdmin } from "@/store/useAdmin";
import { adminFetch } from "@/store/useAdmin";
import { formatPrice, formatDate } from "@/lib/persian";
import { CARRIERS, SHIPPING_METHOD_LABELS, getSlotLabel } from "@/lib/shipping";
import type { ShipmentEvent } from "@/lib/types";
import {
  KpiCard, Money, ModuleHeader, EmptyState, TableSkeleton, Th, Td,
} from "@/components/admin/shared";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ================================================================
   ماژول مدیریت حمل و نقل پیشرفته — مرسوله‌ها + شرکت‌های حمل
   ================================================================ */

interface AdminShipment {
  id: string;
  orderId: string;
  orderShortId: string;
  customer: string;
  userPhone: string;
  carrierId: string;
  trackingCode: string;
  status: string;
  events: ShipmentEvent[];
  cost: number;
  orderStatus: string;
  shippingMethod: string;
  deliveryDate: string | null;
  deliverySlot: string | null;
  estimatedFrom: string | null;
  estimatedTo: string | null;
  createdAt: string;
}

interface PendingOrder {
  id: string;
  shortId: string;
  customer: string;
  payable: number;
  itemCount: number;
  shippingMethod: string;
  deliveryDate: string | null;
  deliverySlot: string | null;
  createdAt: string;
}

const SHIPMENT_STATUSES: { id: string; label: string; color: string }[] = [
  { id: "registered", label: "ثبت مرسوله", color: "bg-secondary text-muted-foreground" },
  { id: "packed", label: "بسته‌بندی شد", color: "bg-violet-500/10 text-violet-600 dark:text-violet-400" },
  { id: "picked_up", label: "تحویل به پیک/پست", color: "bg-blue-500/10 text-blue-600 dark:text-blue-400" },
  { id: "in_transit", label: "در مسیر", color: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  { id: "out_for_delivery", label: "تحویل به پیک محلی", color: "bg-orange-500/10 text-orange-600 dark:text-orange-400" },
  { id: "delivered", label: "تحویل شد", color: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  { id: "failed", label: "ناموفق", color: "bg-digi/10 text-digi" },
];

function statusInfo(id: string) {
  return SHIPMENT_STATUSES.find((s) => s.id === id) || SHIPMENT_STATUSES[0];
}

export function ShippingModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refresh = useAdmin((s) => s.refresh);
  const [data, setData] = useState<{
    shipments: AdminShipment[];
    total: number;
    statusCounts: Record<string, number>;
    pendingOrders: PendingOrder[];
    stats: { total: number; active: number; inTransit: number; delivered: number; totalCost: number };
  } | null>(null);
  const [tab, setTab] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AdminShipment | null>(null);
  const [busy, setBusy] = useState(false);

  /* فرم ثبت مرسوله جدید */
  const [createOpen, setCreateOpen] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [carrierId, setCarrierId] = useState("post_express");
  const [cost, setCost] = useState("49000");
  const [note, setNote] = useState("");

  /* تغییر وضعیت سریع */
  const [statusNote, setStatusNote] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await adminFetch(user)(
        `/api/admin/shipments?status=${tab}&search=${encodeURIComponent(search)}`
      );
      setData({ ...d, page: 1, pages: 1 });
    } catch (e: any) {
      toast.error(e.message);
    }
  }, [user, tab, search]);

  useEffect(() => { load(); }, [load, tick]);

  const createShipment = async () => {
    if (!orderId) return toast.error("سفارش را انتخاب کنید");
    setBusy(true);
    try {
      const d = await adminFetch(user)("/api/admin/shipments", {
        method: "POST",
        body: JSON.stringify({ orderId, carrierId, cost: Number(cost) || 0, note }),
      });
      toast.success(`مرسوله با کد رهگیری ${d.trackingCode} ثبت شد و به مشتری اطلاع داده شد`);
      setCreateOpen(false);
      setOrderId(""); setNote(""); setCost("49000");
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (id: string, status: string) => {
    setBusy(true);
    try {
      const d = await adminFetch(user)("/api/admin/shipments", {
        method: "PATCH",
        body: JSON.stringify({ id, status, note: statusNote }),
      });
      toast.success(d.message || "بروزرسانی شد");
      setStatusNote("");
      setDetail(null);
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const stats = data?.stats;
  const pendingOrders = data?.pendingOrders || [];

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="مدیریت حمل و نقل"
        description="ثبت مرسوله، رهگیری و اطلاع‌رسانی خودکار وضعیت به مشتری (اعلان + پیامک + ایمیل)"
      />

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="کل مرسوله‌ها" value={formatPrice(stats?.total ?? 0)} icon={Package} tone="digi" />
        <KpiCard title="در جریان" value={formatPrice(stats?.active ?? 0)} icon={Truck} tone="amber" />
        <KpiCard title="در مسیر" value={formatPrice(stats?.inTransit ?? 0)} icon={Bike} tone="violet" />
        <KpiCard title="تحویل‌شده" value={formatPrice(stats?.delivered ?? 0)} icon={PackageCheck} tone="green" />
      </div>

      {/* شرکت‌های حمل */}
      <div className="rounded-xl border border-border bg-card p-4">
        <h3 className="text-sm font-bold mb-3">شرکت‌های حمل فعال</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {CARRIERS.map((c) => (
            <div key={c.id} className="rounded-lg border border-border/60 p-3 flex items-start gap-2.5">
              <span className="w-9 h-9 rounded-lg grid place-items-center text-lg shrink-0" style={{ backgroundColor: `${c.color}18` }}>
                {c.logo}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">{c.name}</p>
                <p className="text-[10px] text-muted-foreground leading-4 mt-0.5 line-clamp-2">{c.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* نوار ابزار */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative flex-1 min-w-52">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجو: کد رهگیری، شماره سفارش، نام مشتری…"
              className="ps-9 h-10 text-sm"
            />
          </div>
          <Button
            onClick={() => setCreateOpen(true)}
            disabled={!pendingOrders.length}
            className="digi-gradient text-white hover:opacity-90 gap-1.5 h-10 text-xs shrink-0"
          >
            <PackagePlus className="w-4 h-4" />
            ثبت مرسوله جدید
            {pendingOrders.length > 0 && (
              <span className="bg-white/20 rounded-full px-1.5 text-[10px] tnum">{formatPrice(pendingOrders.length)}</span>
            )}
          </Button>
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {[{ id: "", label: "همه" }, ...SHIPMENT_STATUSES].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors",
                tab === t.id ? "digi-gradient text-white" : "bg-secondary/60 text-muted-foreground hover:bg-secondary"
              )}
            >
              {t.label}
              {t.id && (data?.statusCounts?.[t.id] ?? 0) > 0 && (
                <span className="ms-1.5 opacity-80 tnum">{formatPrice(data?.statusCounts?.[t.id] ?? 0)}</span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* جدول مرسوله‌ها */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {!data ? (
          <TableSkeleton rows={6} cols={7} />
        ) : data.shipments.length === 0 ? (
          <EmptyState text="مرسوله‌ای یافت نشد — از دکمه «ثبت مرسوله جدید» شروع کنید" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-secondary/50 border-b border-border">
                <tr>
                  <Th>کد رهگیری</Th>
                  <Th>سفارش</Th>
                  <Th>مشتری</Th>
                  <Th>حمل با</Th>
                  <Th>هزینه</Th>
                  <Th>وضعیت</Th>
                  <Th>اقدام</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {data.shipments.slice(0, 15).map((s) => {
                  const carrier = CARRIERS.find((c) => c.id === s.carrierId);
                  const st = statusInfo(s.status);
                  return (
                    <tr key={s.id} className="hover:bg-secondary/30">
                      <Td><span dir="ltr" className="font-mono text-xs">{s.trackingCode}</span></Td>
                      <Td><span dir="ltr" className="font-mono text-xs">{s.orderShortId}</span></Td>
                      <Td><span className="text-xs font-bold">{s.customer}</span></Td>
                      <Td>
                        <span className="flex items-center gap-1.5 text-xs">
                          <span>{carrier?.logo}</span> {carrier?.name || s.carrierId}
                        </span>
                      </Td>
                      <Td><Money value={s.cost} className="text-xs" /></Td>
                      <Td>
                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold", st.color)}>
                          {st.label}
                        </span>
                      </Td>
                      <Td>
                        <button
                          onClick={() => { setDetail(s); setStatusNote(""); }}
                          className="text-xs text-digi hover:underline font-bold"
                        >
                          مدیریت
                        </button>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* دیالوگ ثبت مرسوله */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="flex items-center gap-2 text-base">
              <PackagePlus className="w-4.5 h-4.5 text-digi" />
              ثبت مرسوله جدید
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs">سفارش (پرداخت‌شده بدون مرسوله)</Label>
              <Select value={orderId} onValueChange={setOrderId}>
                <SelectTrigger className="h-10 text-sm w-full">
                  <SelectValue placeholder={`${formatPrice(pendingOrders.length)} سفارش در انتظار`} />
                </SelectTrigger>
                <SelectContent>
                  {pendingOrders.map((o) => (
                    <SelectItem key={o.id} value={o.id}>
                      <span className="text-xs">
                        {o.shortId} — {o.customer} — {formatPrice(o.itemCount)} قلم
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {orderId && (
                <p className="text-[10px] text-muted-foreground leading-4 mt-1">
                  روش ارسال: {SHIPPING_METHOD_LABELS[pendingOrders.find((o) => o.id === orderId)?.shippingMethod || "standard"]}
                  {pendingOrders.find((o) => o.id === orderId)?.deliveryDate
                    ? ` — بازه انتخابی مشتری: ${getSlotLabel(pendingOrders.find((o) => o.id === orderId)?.deliverySlot)}`
                    : ""}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">شرکت حمل</Label>
              <div className="grid grid-cols-1 gap-1.5">
                {CARRIERS.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => setCarrierId(c.id)}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg border p-2.5 text-right transition-colors",
                      carrierId === c.id ? "border-digi bg-digi/5" : "border-border hover:border-digi/40"
                    )}
                  >
                    <span className="text-lg">{c.logo}</span>
                    <span className="flex-1">
                      <span className="block text-xs font-bold">{c.name}</span>
                      <span className="block text-[10px] text-muted-foreground">{c.desc}</span>
                    </span>
                    {carrierId === c.id && <CheckCircle2 className="w-4 h-4 text-digi" />}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">هزینه حمل (تومان)</Label>
                <Input dir="ltr" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value.replace(/\D/g, ""))} className="h-10 text-sm text-left" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">یادداشت (اختیاری)</Label>
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثلاً: خروج از انبار مرکزی" className="h-10 text-sm" />
              </div>
            </div>
            <Button onClick={createShipment} disabled={busy} className="w-full digi-gradient text-white hover:opacity-90 gap-1.5">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <PackagePlus className="w-4 h-4" />}
              ثبت مرسوله و اطلاع به مشتری
            </Button>
            <p className="text-[10px] text-muted-foreground leading-5">
              پس از ثبت، کد رهگیری تولید می‌شود و به‌صورت خودکار اعلان زنده + پیامک + ایمیل برای مشتری ارسال می‌گردد.
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* دیالوگ مدیریت مرسوله */}
      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {detail && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="flex items-center gap-2 text-base">
                  <Truck className="w-4.5 h-4.5 text-digi" />
                  مرسوله <span dir="ltr" className="font-mono">{detail.trackingCode}</span>
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg bg-secondary/50 p-3">
                    <span className="block text-muted-foreground mb-1">مشتری</span>
                    <b>{detail.customer}</b>
                  </div>
                  <div className="rounded-lg bg-secondary/50 p-3">
                    <span className="block text-muted-foreground mb-1">سفارش</span>
                    <b dir="ltr" className="font-mono">{detail.orderShortId}</b>
                  </div>
                  <div className="rounded-lg bg-secondary/50 p-3">
                    <span className="block text-muted-foreground mb-1">حمل با</span>
                    <b>{CARRIERS.find((c) => c.id === detail.carrierId)?.name}</b>
                  </div>
                  <div className="rounded-lg bg-secondary/50 p-3">
                    <span className="block text-muted-foreground mb-1">روش ارسال سفارش</span>
                    <b>{SHIPPING_METHOD_LABELS[detail.shippingMethod] || detail.shippingMethod}</b>
                  </div>
                </div>

                {detail.deliveryDate && (
                  <p className="text-[11px] bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-lg px-3 py-2">
                    بازه تحویل انتخابی مشتری: {formatDate(detail.deliveryDate)} — {getSlotLabel(detail.deliverySlot)}
                  </p>
                )}
                {detail.estimatedFrom && !["delivered", "failed"].includes(detail.status) && (
                  <p className="text-[11px] text-muted-foreground">
                    تحویل تقریبی: {formatDate(detail.estimatedFrom)} تا {formatDate(detail.estimatedTo ?? detail.estimatedFrom)}
                  </p>
                )}

                {/* تایم‌لاین */}
                <div>
                  <h4 className="text-xs font-bold mb-2">روند مرسوله</h4>
                  <ol className="relative border-s-2 border-border ms-3 space-y-3">
                    {[...detail.events].reverse().map((ev, i) => (
                      <li key={i} className="ps-4 relative">
                        <span className={cn(
                          "absolute -start-[7px] top-1 w-3.5 h-3.5 rounded-full border-2 border-card",
                          i === 0 ? "bg-digi" : "bg-muted-foreground/40"
                        )} />
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={cn("text-xs font-bold", i === 0 ? "text-foreground" : "text-muted-foreground")}>{ev.label}</span>
                          <span className="text-[10px] text-muted-foreground">
                            {new Intl.DateTimeFormat("fa-IR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(ev.at))}
                          </span>
                        </div>
                        {ev.note && <p className="text-[10px] text-muted-foreground mt-0.5">{ev.note}</p>}
                      </li>
                    ))}
                  </ol>
                </div>

                {/* تغییر وضعیت */}
                {!["delivered", "failed"].includes(detail.status) && (
                  <div className="space-y-2.5 border-t border-border pt-3">
                    <Label className="text-xs">تغییر وضعیت مرسوله (با اطلاع‌رسانی سه‌کاناله)</Label>
                    <Input
                      value={statusNote}
                      onChange={(e) => setStatusNote(e.target.value)}
                      placeholder="یادداشت این مرحله (اختیاری)"
                      className="h-10 text-xs"
                    />
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SHIPMENT_STATUSES.filter((s) => s.id !== detail.status && s.id !== "registered").map((s) => (
                        <button
                          key={s.id}
                          disabled={busy}
                          onClick={() => updateStatus(detail.id, s.id)}
                          className={cn(
                            "rounded-lg px-2 py-2.5 text-[11px] font-bold transition-colors disabled:opacity-50",
                            s.color
                          )}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-4 flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      با هر تغییر وضعیت: اعلان زنده برای مشتری + پیامک + ایمیل ارسال می‌شود و وضعیت سفارش همگام می‌گردد.
                    </p>
                  </div>
                )}
                {["delivered"].includes(detail.status) && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <PackageCheck className="w-3.5 h-3.5" />
                    این مرسوله تحویل شده است.
                  </p>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
