"use client";

import { useCallback, useEffect, useState } from "react";
import { Search, ShoppingBag } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { sellerFetch, useSellerPanel } from "@/store/useSellerPanel";
import { fa, formatDate, formatPrice } from "@/lib/persian";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  EmptyState, ModuleHeader, Money, StatusBadge, TableSkeleton, Td, Th,
} from "@/components/admin/shared";

/* ================================================================
   سفارش‌های من — سفارش‌های حاوی کالای فروشنده با تفکیک مبالغ
   ================================================================ */

interface SellerOrder {
  id: string; status: string; statusLabel: string; date: string;
  buyerName: string; buyerPhone: string; receiver: string; city: string;
  itemsCount: number; gross: number; commission: number; net: number;
  productTitles: string[];
}

const STATUS_STYLES: Record<string, string> = {
  processing: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  paid: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  shipped: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  delivered: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  cancelled: "bg-digi/10 text-digi",
};

export function SellerOrders() {
  const user = useAuth((s) => s.user);
  const tick = useSellerPanel((s) => s.tick);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [totalGross, setTotalGross] = useState(0);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const params = new URLSearchParams({ status, search });
    try {
      const d = await sellerFetch(user)(`/api/seller-panel/orders?${params}`);
      setOrders(d.orders);
      setCounts(d.counts);
      setTotalGross(d.totalGross);
    } catch {
      /* handled */
    } finally {
      setLoading(false);
    }
  }, [user, status, search]);

  useEffect(() => { load(); }, [load, tick]);

  const tabs = [
    { id: "", label: `همه (${fa(counts.all || 0)})` },
    { id: "awaiting_payment", label: `در انتظار پرداخت (${fa(counts.awaiting_payment || 0)})` },
    { id: "processing", label: `در حال پردازش (${fa(counts.processing || 0)})` },
    { id: "paid", label: `پرداخت شده (${fa(counts.paid || 0)})` },
    { id: "shipped", label: `ارسال شده (${fa(counts.shipped || 0)})` },
    { id: "delivered", label: `تحویل شده (${fa(counts.delivered || 0)})` },
    { id: "cancelled", label: `لغو شده (${fa(counts.cancelled || 0)})` },
  ];

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="سفارش‌های من"
        description={`مجموع فروش شما از این سفارش‌ها: ${formatPrice(totalGross)} تومان`}
      />

      {/* تب‌ها */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setStatus(t.id)}
            className={cn(
              "rounded-full px-3.5 py-2 text-[11px] font-bold whitespace-nowrap transition-colors border",
              status === t.id
                ? "digi-gradient text-white border-transparent"
                : "border-border text-muted-foreground hover:text-foreground hover:border-digi/30"
            )}
          >
            {t.label}
          </button>
        ))}
        <div className="relative flex-1 min-w-40 ms-2">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجوی خریدار یا کالا…" className="ps-9 h-9 text-xs bg-card" />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-5"><TableSkeleton rows={6} cols={6} /></div>
        ) : orders.length === 0 ? (
          <EmptyState text="سفارشی با این فیلتر یافت نشد" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="bg-secondary/50 border-b border-border">
                <tr>
                  <Th className="ps-5">شناسه سفارش</Th>
                  <Th>خریدار</Th>
                  <Th>کالاها</Th>
                  <Th>فروش شما</Th>
                  <Th>کمیسیون</Th>
                  <Th>سپرده شما</Th>
                  <Th>وضعیت</Th>
                  <Th className="pe-5">تاریخ</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {orders.map((o) => (
                  <tr key={o.id} className="hover:bg-secondary/30">
                    <Td className="ps-5">
                      <span dir="ltr" className="text-[11px] font-mono font-bold">{o.id.slice(-8)}</span>
                    </Td>
                    <Td>
                      <span className="block text-xs font-bold">{o.buyerName}</span>
                      <span className="block text-[10px] text-muted-foreground">
                        {o.receiver} {o.city ? `— ${o.city}` : ""}
                      </span>
                    </Td>
                    <Td>
                      <span className="block text-[11px] leading-5 max-w-52">
                        {o.productTitles.join(" + ")}
                        {o.itemsCount > o.productTitles.length && " …"}
                      </span>
                      <span className="text-[10px] text-muted-foreground">{fa(o.itemsCount)} قلم</span>
                    </Td>
                    <Td><Money value={o.gross} className="text-xs" /></Td>
                    <Td>
                      <span className="text-xs text-digi font-bold">{formatPrice(o.commission)}</span>
                    </Td>
                    <Td><Money value={o.net} className="text-xs font-bold text-emerald-600 dark:text-emerald-400" /></Td>
                    <Td>
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_STYLES[o.status] || "bg-secondary")}>
                        {o.statusLabel}
                      </span>
                    </Td>
                    <Td className="text-[11px] text-muted-foreground whitespace-nowrap pe-5">{formatDate(o.date)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="text-[11px] text-muted-foreground leading-5 bg-secondary/40 rounded-lg px-3 py-2.5">
        💡 «سپرده شما» مبلغی است که پس از کسر کمیسیون دیجی‌استور، در تسویه حساب دوره‌ای به حساب شما واریز می‌شود.
        تغییر وضعیت سفارش (ارسال، تحویل و…) توسط تیم دیجی‌استور انجام می‌شود.
      </p>
    </div>
  );
}
