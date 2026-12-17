"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Eye, Loader2, Search } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatDate, formatPrice } from "@/lib/persian";
import { GATEWAYS } from "@/lib/gateways";
import type { CartItem } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  EmptyState, ModuleHeader, Money, ORDER_STATUS, Pagination, StatusBadge, TableSkeleton, Td, Th,
} from "@/components/admin/shared";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";

interface AdminOrder {
  id: string; customer: string; phone: string; userId: string;
  items: CartItem[]; total: number; discountTotal: number; payable: number;
  couponCode?: string | null; couponDiscount?: number;
  status: string; paymentMethod?: string; gateway?: string | null; paymentRef?: string | null;
  address: { receiver?: string; province?: string; city?: string; address?: string; postal?: string; phone?: string };
  createdAt: string;
}

const TABS = [
  { key: "", label: "همه" },
  { key: "awaiting_payment", label: "در انتظار پرداخت" },
  { key: "processing", label: "در حال پردازش" },
  { key: "paid", label: "پرداخت شده" },
  { key: "shipped", label: "ارسال شده" },
  { key: "delivered", label: "تحویل شده" },
  { key: "cancelled", label: "لغو شده" },
];

export function OrdersModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({});
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<AdminOrder | null>(null);
  const [updating, setUpdating] = useState("");

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => { setDebounced(search); setPage(1); }, 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const params = new URLSearchParams({
      search: debounced, status, page: String(page), perPage: "10",
    });
    try {
      const d = await adminFetch(user)(`/api/admin/orders?${params}`);
      setOrders(d.orders);
      setTotal(d.total);
      setPages(d.pages);
      setStatusCounts(d.statusCounts);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, debounced, status, page]);

  useEffect(() => { load(); }, [load, tick]);

  async function changeStatus(order: AdminOrder, newStatus: string) {
    if (!user || newStatus === order.status) return;
    setUpdating(order.id);
    try {
      await adminFetch(user)("/api/admin/orders", {
        method: "PATCH",
        body: JSON.stringify({ id: order.id, status: newStatus }),
      });
      toast.success(`وضعیت سفارش به «${ORDER_STATUS[newStatus].label}» تغییر کرد`);
      setDetail((d) => (d && d.id === order.id ? { ...d, status: newStatus } : d));
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setUpdating("");
    }
  }

  return (
    <div>
      <ModuleHeader
        title="مدیریت سفارش‌ها"
        description={`${fa(total)} سفارش ثبت‌شده`}
      />

      {/* toolbar */}
      <div className="rounded-xl border border-border bg-card p-3.5 mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی شماره سفارش، نام یا شماره مشتری..."
            className="ps-9 bg-background"
          />
        </div>
      </div>

      {/* status tabs */}
      <div className="flex items-center gap-1.5 mb-4 overflow-x-auto pb-1 -mx-1 px-1">
        {TABS.map((t) => {
          const count = t.key === "" ? total : statusCounts[t.key] || 0;
          const active = status === t.key;
          return (
            <button
              key={t.key}
              onClick={() => { setStatus(t.key); setPage(1); }}
              className={`shrink-0 px-3.5 h-9 rounded-lg border text-sm font-medium transition-colors flex items-center gap-1.5 ${
                active
                  ? "bg-digi text-white border-digi"
                  : "bg-card border-border hover:bg-secondary text-foreground"
              }`}
            >
              {t.label}
              <span className={`text-[11px] font-bold tabular-nums px-1.5 py-px rounded ${active ? "bg-white/20" : "bg-secondary"}`}>
                {fa(count)}
              </span>
            </button>
          );
        })}
      </div>

      {/* table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-5"><TableSkeleton rows={6} cols={6} /></div>
        ) : orders.length === 0 ? (
          <EmptyState text="سفارشی یافت نشد" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px]">
              <thead className="bg-secondary/50">
                <tr>
                  <Th className="ps-5">شماره سفارش</Th>
                  <Th>مشتری</Th>
                  <Th>اقلام</Th>
                  <Th>مبلغ قابل پرداخت</Th>
                  <Th>تاریخ</Th>
                  <Th>وضعیت</Th>
                  <Th className="pe-5">اقدامات</Th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                    <Td className="ps-5 font-mono text-[11px] text-muted-foreground" >{o.id.slice(-8)}</Td>
                    <Td>
                      <span className="block text-xs font-bold">{o.customer}</span>
                      <span className="block text-[11px] text-muted-foreground tabular-nums">{fa(o.phone)}</span>
                    </Td>
                    <Td className="tabular-nums text-xs">{fa(o.items.length)} کالا</Td>
                    <Td><Money value={o.payable} className="text-xs" /></Td>
                    <Td className="text-xs text-muted-foreground whitespace-nowrap">{formatDate(o.createdAt)}</Td>
                    <Td>
                      {updating === o.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                      ) : (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button className="flex items-center gap-1">
                              <StatusBadge status={o.status} />
                              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-44">
                            {Object.entries(ORDER_STATUS).map(([key, s]) => (
                              <DropdownMenuItem
                                key={key}
                                disabled={key === o.status}
                                onClick={() => changeStatus(o, key)}
                                className={key === o.status ? "opacity-50" : ""}
                              >
                                <span className={`inline-block w-2 h-2 rounded-full me-1.5 ${
                                  key === "processing" ? "bg-amber-500" :
                                  key === "paid" ? "bg-cyan-500" :
                                  key === "shipped" ? "bg-violet-500" :
                                  key === "delivered" ? "bg-emerald-500" : "bg-digi"
                                }`} />
                                {s.label}
                                {key === o.status && <span className="ms-auto text-[10px] text-muted-foreground">فعلی</span>}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </Td>
                    <Td className="pe-5">
                      <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setDetail(o)}>
                        <Eye className="w-3.5 h-3.5" /> جزئیات
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-4">
          <Pagination page={page} pages={pages} onChange={setPage} total={total} />
        </div>
      </div>

      {/* detail dialog */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent dir="rtl" className="max-w-lg max-h-[90vh] overflow-y-auto">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle>جزئیات سفارش</DialogTitle>
                <DialogDescription>
                  شماره سفارش: <span className="font-mono">{detail.id.slice(-8)}</span> — {formatDate(detail.createdAt)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {/* items */}
                <div className="space-y-2">
                  <h4 className="text-sm font-bold">اقلام سفارش ({fa(detail.items.length)})</h4>
                  <ul className="space-y-2">
                    {detail.items.map((it, i) => (
                      <li key={i} className="flex items-center gap-3 rounded-lg border border-border p-2.5">
                        {it.image && (
                          <span className="relative w-12 h-12 rounded-md overflow-hidden bg-secondary shrink-0">
                            <Image src={it.image} alt={it.title} fill sizes="48px" className="object-cover" unoptimized />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-bold line-clamp-1">{it.title}</span>
                          <span className="block text-[11px] text-muted-foreground">
                            {it.color ? `${it.color.name} / ` : ""}{fa(it.qty)} عدد
                          </span>
                        </span>
                        <Money
                          value={Math.round(it.discount ? (it.price * (100 - it.discount)) / 100 : it.price) * it.qty}
                          className="text-xs"
                        />
                      </li>
                    ))}
                  </ul>
                </div>

                {/* address */}
                <div className="rounded-lg border border-border p-3.5 space-y-1.5 text-sm">
                  <h4 className="text-sm font-bold mb-2">آدرس تحویل</h4>
                  <p className="flex justify-between gap-2">
                    <span className="text-muted-foreground">گیرنده:</span>
                    <span className="font-medium">{detail.address.receiver || detail.customer}</span>
                  </p>
                  <p className="flex justify-between gap-2">
                    <span className="text-muted-foreground">شماره تماس:</span>
                    <span className="font-medium tabular-nums">{fa(detail.address.phone || detail.phone)}</span>
                  </p>
                  <p className="flex justify-between gap-2">
                    <span className="text-muted-foreground">استان / شهر:</span>
                    <span className="font-medium">{detail.address.province} / {detail.address.city}</span>
                  </p>
                  <p className="flex justify-between gap-2">
                    <span className="text-muted-foreground shrink-0">نشانی:</span>
                    <span className="font-medium text-left">{detail.address.address}</span>
                  </p>
                  {detail.address.postal && (
                    <p className="flex justify-between gap-2">
                      <span className="text-muted-foreground">کد پستی:</span>
                      <span className="font-medium tabular-nums">{fa(detail.address.postal)}</span>
                    </p>
                  )}
                </div>

                {/* payment info */}
                <div className="rounded-lg border border-border p-3.5 space-y-1.5 text-sm">
                  <h4 className="text-sm font-bold mb-2">اطلاعات پرداخت</h4>
                  <p className="flex justify-between gap-2">
                    <span className="text-muted-foreground">روش پرداخت:</span>
                    <span className="font-medium">
                      {detail.paymentMethod === "online" ? "پرداخت اینترنتی" : detail.paymentMethod === "cod" ? "پرداخت در محل" : "کیف پول"}
                    </span>
                  </p>
                  {detail.gateway && (() => {
                    const g = GATEWAYS.find((x) => x.id === detail.gateway);
                    return g ? (
                      <p className="flex justify-between gap-2 items-center">
                        <span className="text-muted-foreground">درگاه:</span>
                        <span className="font-medium inline-flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: g.color }} />
                          {g.name}
                        </span>
                      </p>
                    ) : null;
                  })()}
                  {detail.paymentRef && (
                    <p className="flex justify-between gap-2">
                      <span className="text-muted-foreground">شماره پیگیری:</span>
                      <span className="font-mono text-xs" dir="ltr">{detail.paymentRef}</span>
                    </p>
                  )}
                  {detail.couponCode && (
                    <p className="flex justify-between gap-2">
                      <span className="text-muted-foreground">کد تخفیف:</span>
                      <span className="font-medium">
                        <span dir="ltr" className="font-mono text-xs bg-digi/10 text-digi rounded px-1.5 py-0.5">{detail.couponCode}</span>
                        {detail.couponDiscount ? ` — ${formatPrice(detail.couponDiscount)} تومان` : ""}
                      </span>
                    </p>
                  )}
                </div>

                {/* totals */}
                <div className="rounded-lg bg-secondary/50 p-3.5 space-y-1.5 text-sm">
                  <p className="flex justify-between"><span className="text-muted-foreground">جمع کالاها</span><span className="tabular-nums">{formatPrice(detail.total)} تومان</span></p>
                  <p className="flex justify-between"><span className="text-muted-foreground">تخفیف کالاها</span><span className="tabular-nums text-digi">{formatPrice(detail.discountTotal)} تومان</span></p>
                  {detail.couponDiscount ? (
                    <p className="flex justify-between"><span className="text-muted-foreground">تخفیف کد</span><span className="tabular-nums text-digi">{formatPrice(detail.couponDiscount)} تومان</span></p>
                  ) : null}
                  <p className="flex justify-between font-bold pt-1.5 border-t border-border">
                    <span>قابل پرداخت</span><span className="tabular-nums text-digi">{formatPrice(detail.payable)} تومان</span>
                  </p>
                </div>

                {/* status change */}
                <div className="flex items-center gap-2.5">
                  <span className="text-sm text-muted-foreground shrink-0">تغییر وضعیت:</span>
                  <Select value={detail.status} onValueChange={(v) => changeStatus(detail, v)}>
                    <SelectTrigger className="flex-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(ORDER_STATUS).map(([key, s]) => (
                        <SelectItem key={key} value={key}>{s.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
