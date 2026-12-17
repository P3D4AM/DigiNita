"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  ArrowDown, ArrowLeft, ArrowUp, BadgeCheck, Banknote, Calendar, CheckCircle2, ChevronLeft, FileText,
  Loader2, Pencil, Percent, Plus, Printer, ReceiptText, Search, Store, Trash2, UserCheck, Users, XCircle,
  Zap,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatDate, formatPrice } from "@/lib/persian";
import type { SellerInfo, SellerRequestRecord, SettlementRecord } from "@/lib/types";
import {
  KpiCard, ModuleHeader, EmptyState, TableSkeleton, Th, Td, Money, StockBadge,
} from "@/components/admin/shared";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer, DrawerContent, DrawerHeader, DrawerTitle,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ================================================================
   ماژول مدیریت فروشندگان — نسخه پیشرفته
   تب درخواست‌ها | فروشندگان (با دراور جزئیات کامل) | تسویه حساب‌ها
   ================================================================ */

const LOGOS = ["🏬", "📱", "💻", "🎧", "⌚", "🎮", "🏠", "👕", "💄", "🛠️", "📚", "🚗"];
const COLORS = ["#ef4056", "#0ea5e9", "#16a34a", "#f59e0b", "#8b5cf6", "#ec4899", "#14b8a6", "#f97316"];

interface SellerForm {
  id?: string;
  name: string; logo: string; color: string; description: string;
  rating: number; shipOnTime: number; responseHours: number;
  commission: number; isMarketplace: boolean; active: boolean;
  phone: string; email: string; city: string; bankAccount: string; note: string;
}

const EMPTY_FORM: SellerForm = {
  name: "", logo: "🏬", color: "#ef4056", description: "",
  rating: 90, shipOnTime: 90, responseHours: 4, commission: 8,
  isMarketplace: true, active: true,
  phone: "", email: "", city: "", bankAccount: "", note: "",
};

interface OverviewData {
  stats: {
    totalSellers: number; activeSellers: number; marketplaceSellers: number; marketplaceProducts: number;
    avgCommission: number; settlements: number; pendingSettlements: number; commissionEarned: number; marketplaceSales: number;
  };
  settlements: SettlementRecord[];
}

interface SellerDetail {
  seller: SellerInfo & { owner?: { id: string; name: string; phone: string; email?: string } | null; suspendedNote?: string | null; suspendedAt?: string | null; bankAccount?: string | null; note?: string | null };
  products: { id: string; title: string; price: number; discount: number; stock: number; sold: number; image: string; isAmazing: boolean; createdAt: string }[];
  orders: { id: string; status: string; payable: number; sellerGross: number; itemsCount: number; buyerName: string; buyerPhone: string; receiver: string; city: string; date: string }[];
  totalSales: number;
  settlements: SettlementRecord[];
  chatCount: number;
  returnCount: number;
}

const SETTLE_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: "در انتظار تأیید", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  approved: { label: "تأیید شده", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  paid: { label: "پرداخت شده", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  cancelled: { label: "لغو شده", cls: "bg-digi/10 text-digi" },
};

const ORDER_STATUS: Record<string, string> = {
  processing: "در حال پردازش", paid: "پرداخت شده", shipped: "ارسال شده", delivered: "تحویل شده", cancelled: "لغو شده",
};

export function MarketplaceModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refresh = useAdmin((s) => s.refresh);

  const [data, setData] = useState<(OverviewData & { sellers: SellerInfo[]; requests: SellerRequestRecord[] }) | null>(null);
  const [tab, setTab] = useState<"requests" | "sellers" | "settlements">("sellers");
  const [search, setSearch] = useState("");
  const [form, setForm] = useState<SellerForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejecting, setRejecting] = useState<SellerRequestRecord | null>(null);
  const [rejectNote, setRejectNote] = useState("");

  /* دراور جزئیات فروشنده */
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SellerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<"overview" | "products" | "orders" | "settlements">("overview");

  /* غیرفعال‌سازی با دلیل */
  const [suspending, setSuspending] = useState<SellerInfo | null>(null);
  const [suspendNote, setSuspendNote] = useState("");

  /* صدور تسویه */
  const [settleGen, setSettleGen] = useState(false);
  const [settleForm, setSettleForm] = useState({ sellerId: "", from: "", to: "" });
  const [invoice, setInvoice] = useState<SettlementRecord | null>(null);

  const load = useCallback(async () => {
    try {
      const d = await adminFetch(user)("/api/admin/marketplace");
      setData(d);
    } catch (e: any) {
      toast.error(e.message);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  const loadDetail = useCallback(async (sellerId: string) => {
    setDetailLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/marketplace?sellerId=${sellerId}`);
      setDetail(d);
    } catch (e: any) {
      toast.error(e.message);
      setDetailId(null);
    } finally {
      setDetailLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (detailId) {
      setDetailTab("overview");
      loadDetail(detailId);
    } else {
      setDetail(null);
    }
  }, [detailId, loadDetail]);

  const action = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const d = await adminFetch(user)("/api/admin/marketplace", {
        method: "POST",
        body: JSON.stringify(body),
      });
      toast.success(d.message || "انجام شد");
      setForm(null);
      setRejecting(null);
      setRejectNote("");
      setSuspending(null);
      setSuspendNote("");
      setSettleGen(false);
      if (d.settlement) setInvoice(d.settlement);
      refresh();
      load();
      if (detailId) loadDetail(detailId);
      return d;
    } catch (e: any) {
      toast.error(e.message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveSeller = async () => {
    if (!form?.name.trim()) return toast.error("نام فروشگاه را وارد کنید");
    await action({ action: "seller-save", ...form });
  };

  const stats = data?.stats;
  const pendingRequests = data?.requests.filter((r) => r.status === "pending") || [];
  const sellers = (data?.sellers || []).filter(
    (s) => !search || s.name.includes(search) || s.slug.includes(search) || (s.ownerName || "").includes(search)
  );

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="مدیریت فروشندگان"
        subtitle="کنترل کامل فروشندگان، کمیسیون و تسویه حساب"
      />

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="فروشندگان فعال" value={fa(stats?.activeSellers ?? 0)} icon={Store} tone="digi" />
        <KpiCard title="فروش فروشندگان" value={formatPrice(stats?.marketplaceSales ?? 0)} icon={Zap} tone="violet" />
        <KpiCard title="درخواست در انتظار" value={fa(pendingRequests.length)} icon={UserCheck} tone="amber" />
        <KpiCard title="کمیسیون دریافتی" value={formatPrice(stats?.commissionEarned ?? 0)} icon={Percent} tone="green" />
      </div>

      {/* تب‌ها */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 bg-secondary/50 rounded-full p-1">
          {[
            { id: "sellers" as const, label: `فروشندگان (${fa(data?.sellers.length ?? 0)})` },
            { id: "requests" as const, label: `درخواست‌ها${pendingRequests.length ? ` (${fa(pendingRequests.length)})` : ""}` },
            { id: "settlements" as const, label: `تسویه حساب‌ها (${fa(stats?.settlements ?? 0)})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "rounded-full px-4 py-2 text-xs font-bold transition-colors",
                tab === t.id ? "digi-gradient text-white" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="flex-1" />
        {tab === "sellers" && (
          <Button onClick={() => setForm({ ...EMPTY_FORM })} className="digi-gradient text-white hover:opacity-90 gap-1.5 h-9 text-xs">
            <Plus className="w-4 h-4" />
            فروشنده جدید
          </Button>
        )}
        {tab === "settlements" && (
          <Button onClick={() => setSettleGen(true)} className="digi-gradient text-white hover:opacity-90 gap-1.5 h-9 text-xs">
            <ReceiptText className="w-4 h-4" />
            صدور تسویه جدید
          </Button>
        )}
      </div>

      {/* ===== تب درخواست‌ها ===== */}
      {tab === "requests" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          {!data ? (
            <TableSkeleton rows={4} cols={5} />
          ) : data.requests.length === 0 ? (
            <EmptyState text="درخواست فروشندگی ثبت نشده است" />
          ) : (
            <div className="divide-y divide-border/60">
              {data.requests.map((r) => (
                <div key={r.id} className={cn("p-4 flex flex-wrap items-start gap-4", r.status !== "pending" && "opacity-60")}>
                  <span className="w-10 h-10 rounded-lg digi-gradient/15 bg-digi/10 grid place-items-center shrink-0">
                    <Store className="w-5 h-5 text-digi" />
                  </span>
                  <div className="flex-1 min-w-44">
                    <div className="flex items-center gap-2 flex-wrap">
                      <b className="text-sm">{r.storeName}</b>
                      <span className={cn(
                        "rounded-full px-2 py-0.5 text-[10px] font-bold",
                        r.status === "pending" ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                        : r.status === "approved" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                        : "bg-digi/10 text-digi"
                      )}>
                        {r.status === "pending" ? "در انتظار بررسی" : r.status === "approved" ? "تأیید شده" : "رد شده"}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1 leading-5">
                      متقاضی: {r.userName} — <span dir="ltr">{r.phone}</span>
                      {r.email ? ` — ${r.email}` : ""} — {formatDate(r.createdAt)}
                    </p>
                    {r.categories && <p className="text-[11px] text-muted-foreground mt-0.5">حوزه: {r.categories}</p>}
                    {r.description && <p className="text-[11px] text-muted-foreground mt-0.5 leading-5 line-clamp-2">{r.description}</p>}
                    {r.adminNote && (
                      <p className="text-[10px] text-muted-foreground mt-1 bg-secondary/50 rounded px-2 py-1 inline-block">یادداشت: {r.adminNote}</p>
                    )}
                  </div>
                  {r.status === "pending" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm" disabled={busy}
                        onClick={() => action({ action: "request-approve", id: r.id })}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1 h-9 text-xs"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                        تأیید + ساخت فروشگاه
                      </Button>
                      <Button
                        size="sm" variant="outline" disabled={busy}
                        onClick={() => { setRejecting(r); setRejectNote(""); }}
                        className="text-digi border-digi/30 hover:bg-digi/10 gap-1 h-9 text-xs"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        رد
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===== تب فروشندگان ===== */}
      {tab === "sellers" && (
        <>
          <div className="relative rounded-xl border border-border bg-card p-3">
            <Search className="absolute start-6 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی فروشنده یا مالک…"
              className="ps-9 h-10 text-sm"
            />
          </div>
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            {!data ? (
              <TableSkeleton rows={5} cols={7} />
            ) : sellers.length === 0 ? (
              <EmptyState text="فروشنده‌ای یافت نشد" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm min-w-[860px]">
                  <thead className="bg-secondary/50 border-b border-border">
                    <tr>
                      <Th>فروشگاه</Th>
                      <Th>نوع</Th>
                      <Th>کالاها</Th>
                      <Th>سفارش‌ها</Th>
                      <Th>فروش کل</Th>
                      <Th>کمیسیون</Th>
                      <Th>مالک</Th>
                      <Th>وضعیت</Th>
                      <Th>اقدام</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {sellers.map((s) => (
                      <tr key={s.id} className="hover:bg-secondary/30 cursor-pointer" onClick={() => setDetailId(s.id)}>
                        <Td>
                          <span className="flex items-center gap-2">
                            <span className="w-8 h-8 rounded-lg grid place-items-center text-base shrink-0" style={{ backgroundColor: `${s.color}18` }}>
                              {s.logo}
                            </span>
                            <span>
                              <span className="block text-xs font-bold">{s.name}</span>
                              <span dir="ltr" className="block text-[10px] text-muted-foreground">{s.slug}</span>
                            </span>
                          </span>
                        </Td>
                        <Td>
                          {s.isMarketplace ? (
                            <span className="text-[11px] bg-digi/10 text-digi rounded-full px-2 py-0.5 font-bold">فروشنده دیگر</span>
                          ) : (
                            <span className="text-[11px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-full px-2 py-0.5 font-bold">رسمی</span>
                          )}
                        </Td>
                        <Td className="tabular-nums">{fa(s.productCount ?? 0)}</Td>
                        <Td className="tabular-nums">{fa(s.ordersCount ?? 0)}</Td>
                        <Td><Money value={s.totalSales ?? 0} className="text-xs" /></Td>
                        <Td>{fa(s.commission ?? 0)}٪</Td>
                        <Td>
                          {s.ownerName ? (
                            <span className="text-[11px]">
                              <span className="block font-bold">{s.ownerName}</span>
                              <span className="block text-[10px] text-muted-foreground tabular-nums">{fa(s.ownerPhone || "")}</span>
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">—</span>
                          )}
                        </Td>
                        <Td>
                          <span className={cn(
                            "rounded-full px-2 py-0.5 text-[10px] font-bold",
                            s.active ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-digi/10 text-digi"
                          )}>
                            {s.active ? "فعال" : "غیرفعال"}
                          </span>
                        </Td>
                        <Td onClick={(e: any) => e.stopPropagation()}>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => setDetailId(s.id)}
                              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-digi"
                              title="جزئیات کامل"
                            >
                              <FileText className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => setForm({
                                id: s.id, name: s.name, logo: s.logo, color: s.color, description: s.description,
                                rating: s.rating, shipOnTime: s.shipOnTime, responseHours: s.responseHours,
                                commission: s.commission ?? 8, isMarketplace: s.isMarketplace, active: s.active,
                                phone: s.phone || "", email: s.email || "", city: s.city || "",
                                bankAccount: s.bankAccount || "", note: s.note || "",
                              })}
                              className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-digi"
                              title="ویرایش"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {s.active ? (
                              <button
                                onClick={() => { setSuspending(s); setSuspendNote(""); }}
                                className="px-2 py-1 rounded-lg hover:bg-digi/10 text-digi text-[10px] font-bold"
                                title="غیرفعال‌سازی با ذکر دلیل"
                              >
                                غیرفعال
                              </button>
                            ) : (
                              <button
                                onClick={() => action({ action: "seller-toggle", id: s.id })}
                                className="px-2 py-1 rounded-lg hover:bg-emerald-500/10 text-emerald-600 text-[10px] font-bold"
                                title="فعال‌سازی مجدد"
                              >
                                فعال‌سازی
                              </button>
                            )}
                            {s.isMarketplace && (
                              <button
                                onClick={() => {
                                  if (confirm(`حذف «${s.name}»؟ کالاهای این فروشنده به دیجی‌استور منتقل می‌شوند.`)) {
                                    action({ action: "seller-delete", id: s.id });
                                  }
                                }}
                                className="p-1.5 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ===== تب تسویه حساب‌ها ===== */}
      {tab === "settlements" && (
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          {!data ? (
            <TableSkeleton rows={4} cols={6} />
          ) : data.settlements.length === 0 ? (
            <EmptyState text="تسویه‌ای صادر نشده — با دکمه «صدور تسویه جدید» شروع کنید" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px]">
                <thead className="bg-secondary/50 border-b border-border">
                  <tr>
                    <Th className="ps-5">شماره فاکتور</Th>
                    <Th>فروشنده</Th>
                    <Th>دوره</Th>
                    <Th>سفارش</Th>
                    <Th>فروش</Th>
                    <Th>کمیسیون</Th>
                    <Th>پرداختی</Th>
                    <Th>وضعیت</Th>
                    <Th className="pe-5">اقدام</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.settlements.map((s) => (
                    <tr key={s.id} className="hover:bg-secondary/30">
                      <Td className="ps-5">
                        <span dir="ltr" className="text-[11px] font-mono font-bold">{s.invoiceNo}</span>
                      </Td>
                      <Td>
                        <span className="flex items-center gap-1.5 text-xs font-bold">
                          <span className="text-base">{s.sellerLogo}</span>
                          {s.sellerName}
                        </span>
                      </Td>
                      <Td className="text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatDate(s.periodFrom)} — {formatDate(s.periodTo)}
                      </Td>
                      <Td className="tabular-nums text-xs">{fa(s.orderCount)}</Td>
                      <Td><Money value={s.grossSales} className="text-xs" /></Td>
                      <Td><span className="text-xs font-bold text-digi">{formatPrice(s.commissionAmount)}</span></Td>
                      <Td><Money value={s.netPayout} className="text-xs font-bold text-emerald-600 dark:text-emerald-400" /></Td>
                      <Td>
                        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", SETTLE_STATUS[s.status]?.cls)}>
                          {SETTLE_STATUS[s.status]?.label || s.status}
                        </span>
                      </Td>
                      <Td className="pe-5">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setInvoice(s)}
                            className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-digi"
                            title="مشاهده فاکتور"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                          {s.status === "pending" && (
                            <button
                              onClick={() => action({ action: "settlement-status", id: s.id, status: "approved" })}
                              disabled={busy}
                              className="px-2 py-1 rounded-lg hover:bg-sky-500/10 text-sky-600 dark:text-sky-400 text-[10px] font-bold"
                            >
                              تأیید
                            </button>
                          )}
                          {(s.status === "pending" || s.status === "approved") && (
                            <button
                              onClick={() => action({ action: "settlement-status", id: s.id, status: "paid" })}
                              disabled={busy}
                              className="px-2 py-1 rounded-lg hover:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold"
                            >
                              پرداخت شد
                            </button>
                          )}
                          {s.status !== "paid" && s.status !== "cancelled" && (
                            <button
                              onClick={() => { if (confirm(`تسویه ${s.invoiceNo} لغو شود؟`)) action({ action: "settlement-status", id: s.id, status: "cancelled" }); }}
                              className="p-1.5 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi"
                              title="لغو"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===== دراور جزئیات فروشنده ===== */}
      <Drawer open={!!detailId} onOpenChange={(v) => !v && setDetailId(null)}>
        <DrawerContent className="max-h-[92vh]">
          <div className="mx-auto w-full max-w-4xl">
            <DrawerHeader className="text-right sm:text-right pb-0">
              <DrawerTitle className="flex items-center gap-3">
                {detailLoading || !detail ? (
                  <span className="text-base">جزئیات فروشنده</span>
                ) : (
                  <>
                    <span className="w-10 h-10 rounded-xl grid place-items-center text-xl" style={{ backgroundColor: `${detail.seller.color}20` }}>
                      {detail.seller.logo}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-base font-extrabold truncate">{detail.seller.name}</span>
                      <span dir="ltr" className="block text-[10px] text-muted-foreground">{detail.seller.slug}</span>
                    </span>
                    <span className={cn(
                      "rounded-full px-2.5 py-1 text-[10px] font-bold shrink-0",
                      detail.seller.active ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-digi/10 text-digi"
                    )}>
                      {detail.seller.active ? "● فعال" : "● غیرفعال"}
                    </span>
                    <span className="ms-auto" />
                    {detail.seller.active ? (
                      <Button size="sm" variant="outline" className="h-8 text-[11px] text-digi border-digi/30 hover:bg-digi/10" onClick={() => { setSuspending(detail.seller as any); setSuspendNote(""); }}>
                        غیرفعال‌سازی
                      </Button>
                    ) : (
                      <Button size="sm" className="h-8 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white" onClick={() => action({ action: "seller-toggle", id: detail.seller.id })}>
                        فعال‌سازی مجدد
                      </Button>
                    )}
                  </>
                )}
              </DrawerTitle>
            </DrawerHeader>

            {detailLoading || !detail ? (
              <div className="p-10 grid place-items-center">
                <Loader2 className="w-7 h-7 animate-spin text-digi" />
              </div>
            ) : (
              <div className="p-4 space-y-4">
                {/* KPI فروشنده */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
                  <div className="rounded-xl border border-border bg-card p-3">
                    <p className="text-base font-extrabold tabular-nums">{fa(detail.products.length)}</p>
                    <p className="text-[10px] text-muted-foreground">کالاها</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <p className="text-base font-extrabold tabular-nums">{fa(detail.orders.length)}</p>
                    <p className="text-[10px] text-muted-foreground">سفارش‌ها</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <Money value={detail.totalSales} className="text-sm font-extrabold" />
                    <p className="text-[10px] text-muted-foreground">فروش کل</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <p className="text-base font-extrabold tabular-nums">{fa(detail.chatCount)}</p>
                    <p className="text-[10px] text-muted-foreground">گفتگو با خریداران</p>
                  </div>
                  <div className="rounded-xl border border-border bg-card p-3">
                    <p className="text-base font-extrabold">{fa(detail.seller.commission ?? 0)}٪</p>
                    <p className="text-[10px] text-muted-foreground">نرخ کمیسیون</p>
                  </div>
                </div>

                {/* تب‌های جزئیات */}
                <div className="flex items-center gap-1.5 bg-secondary/50 rounded-full p-1 w-fit">
                  {[
                    { id: "overview" as const, label: "اطلاعات کامل" },
                    { id: "products" as const, label: `کالاها (${fa(detail.products.length)})` },
                    { id: "orders" as const, label: `سفارش‌ها (${fa(detail.orders.length)})` },
                    { id: "settlements" as const, label: `تسویه‌ها (${fa(detail.settlements.length)})` },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setDetailTab(t.id)}
                      className={cn(
                        "rounded-full px-3.5 py-2 text-[11px] font-bold transition-colors",
                        detailTab === t.id ? "digi-gradient text-white" : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {/* --- تب اطلاعات --- */}
                {detailTab === "overview" && (
                  <div className="grid md:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-border bg-card p-4 space-y-3 text-xs">
                      <h4 className="font-bold text-sm">مشخصات فروشگاه</h4>
                      {[
                        ["نوع فروشگاه", detail.seller.isMarketplace ? "فروشنده دیگر" : "فروشگاه رسمی"],
                        ["رضایت مشتری", `${fa(Math.round(detail.seller.rating))}٪`],
                        ["ارسال به‌موقع", `${fa(detail.seller.shipOnTime)}٪`],
                        ["میانگین پاسخ", `${fa(detail.seller.responseHours)} ساعت`],
                        ["تاریخ عضویت", formatDate(detail.seller.createdAt || "")],
                        ["شهر", detail.seller.city || "—"],
                      ].map(([k, v]) => (
                        <div key={k as string} className="flex items-center justify-between">
                          <span className="text-muted-foreground">{k}</span>
                          <b>{v}</b>
                        </div>
                      ))}
                      {detail.seller.description && (
                        <p className="text-muted-foreground leading-5 border-t border-border pt-2">{detail.seller.description}</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-border bg-card p-4 space-y-3 text-xs">
                      <h4 className="font-bold text-sm flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-digi" />
                        مالک و حساب تسویه
                      </h4>
                      {detail.seller.owner ? (
                        <>
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">نام مالک</span>
                            <b>{detail.seller.owner.name}</b>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">موبایل</span>
                            <b dir="ltr" className="tabular-nums">{fa(detail.seller.owner.phone)}</b>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-muted-foreground">دسترسی پنل فروشندگی</span>
                            <span className="text-emerald-600 dark:text-emerald-400 font-bold">✓ فعال</span>
                          </div>
                        </>
                      ) : (
                        <p className="text-muted-foreground leading-5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-lg px-3 py-2">
                          مالکی تعیین نشده — با تأیید درخواست فروشندگی یا ویرایش فروشنده متصل می‌شود.
                        </p>
                      )}
                      <div className="flex items-center justify-between border-t border-border pt-2">
                        <span className="text-muted-foreground">تلفن فروشگاه</span>
                        <b dir="ltr">{detail.seller.phone || "—"}</b>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">ایمیل</span>
                        <b dir="ltr">{detail.seller.email || "—"}</b>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-muted-foreground">شماره شبا</span>
                        <b dir="ltr" className="font-mono text-[10px]">{detail.seller.bankAccount || "—"}</b>
                      </div>
                      {detail.seller.note && (
                        <p className="text-muted-foreground bg-secondary/50 rounded-lg px-3 py-2 leading-5">یادداشت: {detail.seller.note}</p>
                      )}
                      {!detail.seller.active && detail.seller.suspendedNote && (
                        <p className="text-digi bg-digi/5 border border-digi/20 rounded-lg px-3 py-2 leading-5">
                          دلیل غیرفعالی: {detail.seller.suspendedNote}
                          {detail.seller.suspendedAt && ` — ${formatDate(detail.seller.suspendedAt)}`}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* --- تب کالاها --- */}
                {detailTab === "products" && (
                  <div className="rounded-xl border border-border bg-card overflow-hidden">
                    {detail.products.length === 0 ? (
                      <EmptyState text="این فروشنده کالایی ندارد" />
                    ) : (
                      <div className="divide-y divide-border/60 max-h-80 overflow-y-auto admin-scroll">
                        {detail.products.map((p) => (
                          <div key={p.id} className="flex items-center gap-3 p-3">
                            <span className="relative w-11 h-11 rounded-lg bg-secondary overflow-hidden shrink-0">
                              {p.image && <Image src={p.image} alt={p.title} fill className="object-contain p-1" unoptimized />}
                            </span>
                            <span className="flex-1 min-w-0">
                              <b className="block text-xs line-clamp-1">{p.title}</b>
                              <span className="block text-[10px] text-muted-foreground mt-0.5">
                                {fa(p.sold)} فروش — {formatPrice(Math.round(p.price * (1 - p.discount / 100)))} تومان
                              </span>
                            </span>
                            <StockBadge stock={p.stock} />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* --- تب سفارش‌ها --- */}
                {detailTab === "orders" && (
                  <div className="rounded-xl border border-border bg-card overflow-hidden">
                    {detail.orders.length === 0 ? (
                      <EmptyState text="سفارشی برای کالاهای این فروشنده ثبت نشده" />
                    ) : (
                      <div className="overflow-x-auto max-h-80 overflow-y-auto admin-scroll">
                        <table className="w-full min-w-[560px] text-xs">
                          <thead className="bg-secondary/50 sticky top-0">
                            <tr>
                              <Th className="ps-4">سفارش</Th>
                              <Th>خریدار</Th>
                              <Th>فروش این فروشنده</Th>
                              <Th>تاریخ</Th>
                              <Th className="pe-4">وضعیت</Th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/50">
                            {detail.orders.map((o) => (
                              <tr key={o.id}>
                                <Td className="ps-4 font-mono text-[10px]" >{o.id.slice(-8)}</Td>
                                <Td>
                                  <span className="block font-bold">{o.buyerName}</span>
                                  <span className="text-[10px] text-muted-foreground">{o.city}</span>
                                </Td>
                                <Td><Money value={o.sellerGross} className="text-[11px]" /></Td>
                                <Td className="text-[10px] text-muted-foreground whitespace-nowrap">{formatDate(o.date)}</Td>
                                <Td className="pe-4">{ORDER_STATUS[o.status] || o.status}</Td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* --- تب تسویه‌های فروشنده --- */}
                {detailTab === "settlements" && (
                  <div className="rounded-xl border border-border bg-card overflow-hidden">
                    {detail.settlements.length === 0 ? (
                      <EmptyState text="تسویه‌ای برای این فروشنده صادر نشده" />
                    ) : (
                      <div className="divide-y divide-border/60 max-h-80 overflow-y-auto admin-scroll">
                        {detail.settlements.map((s) => (
                          <button
                            key={s.id}
                            onClick={() => setInvoice(s)}
                            className="w-full flex items-center gap-3 p-3 hover:bg-secondary/40 text-right"
                          >
                            <span className="w-9 h-9 rounded-lg bg-digi/10 text-digi grid place-items-center shrink-0">
                              <ReceiptText className="w-4 h-4" />
                            </span>
                            <span className="flex-1 min-w-0">
                              <b dir="ltr" className="block text-xs font-mono">{s.invoiceNo}</b>
                              <span className="block text-[10px] text-muted-foreground">
                                {formatDate(s.periodFrom)} — {formatDate(s.periodTo)} • {fa(s.orderCount)} سفارش
                              </span>
                            </span>
                            <Money value={s.netPayout} className="text-xs font-bold text-emerald-600 dark:text-emerald-400" />
                            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", SETTLE_STATUS[s.status]?.cls)}>
                              {SETTLE_STATUS[s.status]?.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </DrawerContent>
      </Drawer>

      {/* ===== دیالوگ ایجاد/ویرایش فروشنده ===== */}
      <Dialog open={!!form} onOpenChange={(v) => !v && setForm(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {form && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="flex items-center gap-2 text-base">
                  <Store className="w-4.5 h-4.5 text-digi" />
                  {form.id ? `ویرایش «${form.name}»` : "فروشنده جدید"}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3.5">
                <div className="space-y-1.5">
                  <Label className="text-xs">نام فروشگاه *</Label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-10 text-sm" placeholder="مثلاً گجت‌لند" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">آواتار (ایموجی)</Label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {LOGOS.map((l) => (
                      <button
                        key={l}
                        onClick={() => setForm({ ...form, logo: l })}
                        className={cn(
                          "w-9 h-9 rounded-lg text-lg grid place-items-center border transition-colors",
                          form.logo === l ? "border-digi bg-digi/10" : "border-border hover:border-digi/40"
                        )}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">رنگ برند</Label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {COLORS.map((c) => (
                      <button
                        key={c}
                        onClick={() => setForm({ ...form, color: c })}
                        className={cn(
                          "w-8 h-8 rounded-lg border-2 transition-transform",
                          form.color === c ? "border-foreground scale-110" : "border-transparent"
                        )}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">رضایت مشتری (٪)</Label>
                    <Input dir="ltr" inputMode="numeric" value={String(form.rating)} onChange={(e) => setForm({ ...form, rating: Number(e.target.value.replace(/\D/g, "")) || 0 })} className="h-10 text-sm text-left" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">ارسال به‌موقع (٪)</Label>
                    <Input dir="ltr" inputMode="numeric" value={String(form.shipOnTime)} onChange={(e) => setForm({ ...form, shipOnTime: Number(e.target.value.replace(/\D/g, "")) || 0 })} className="h-10 text-sm text-left" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">زمان پاسخ (ساعت)</Label>
                    <Input dir="ltr" inputMode="numeric" value={String(form.responseHours)} onChange={(e) => setForm({ ...form, responseHours: Number(e.target.value.replace(/\D/g, "")) || 1 })} className="h-10 text-sm text-left" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">کمیسیون (٪)</Label>
                    <Input dir="ltr" inputMode="numeric" value={String(form.commission)} onChange={(e) => setForm({ ...form, commission: Number(e.target.value.replace(/\D/g, "")) || 0 })} className="h-10 text-sm text-left" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">تلفن</Label>
                    <Input dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-10 text-sm text-left" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">ایمیل</Label>
                    <Input dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-10 text-sm text-left" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">شهر</Label>
                    <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} className="h-10 text-sm" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">شماره شبا (تسویه)</Label>
                    <Input dir="ltr" value={form.bankAccount} onChange={(e) => setForm({ ...form, bankAccount: e.target.value })} className="h-10 text-sm text-left font-mono" placeholder="IR…" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">توضیحات فروشگاه</Label>
                  <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={2} className="text-xs" placeholder="معرفی کوتاه فروشگاه…" />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">یادداشت مدیر (داخلی)</Label>
                  <Textarea value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} rows={2} className="text-xs" placeholder="مثلاً: تسویه دوهفتگی، فروشنده برتر…" />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2.5">
                  <div>
                    <p className="text-xs font-bold">فروشنده دیگر</p>
                    <p className="text-[10px] text-muted-foreground">در غیر این صورت به‌عنوان فروشگاه رسمی دیجی‌استور نمایش داده می‌شود</p>
                  </div>
                  <Switch checked={form.isMarketplace} onCheckedChange={(v) => setForm({ ...form, isMarketplace: v })} />
                </div>
                <Button onClick={saveSeller} disabled={busy} className="w-full digi-gradient text-white hover:opacity-90 gap-1.5">
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  {form.id ? "ذخیره تغییرات" : "ایجاد فروشنده"}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ===== دیالوگ غیرفعال‌سازی با دلیل ===== */}
      <Dialog open={!!suspending} onOpenChange={(v) => !v && setSuspending(null)}>
        <DialogContent className="max-w-sm">
          {suspending && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="text-base">غیرفعال‌سازی «{suspending.name}»</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-3 py-2.5 text-[11px] leading-5 text-amber-600 dark:text-amber-400">
                  با غیرفعال‌سازی: کالاهای این فروشنده از فروشگاه پنهان می‌شوند، صفحه فروشگاه غیرقابل دسترس می‌شود
                  و دسترسی او به پنل فروشندگی مسدود خواهد شد.
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">دلیل (به فروشنده اطلاع داده می‌شود)</Label>
                  <Textarea
                    value={suspendNote}
                    onChange={(e) => setSuspendNote(e.target.value)}
                    rows={3}
                    className="text-xs"
                    placeholder="مثلاً: تأخیر مکرر در ارسال سفارش‌ها — پس از اصلاح دوباره فعال می‌شوید."
                  />
                </div>
                <Button
                  disabled={busy}
                  onClick={() => action({ action: "seller-toggle", id: suspending.id, reason: suspendNote })}
                  className="w-full bg-digi hover:bg-digi/90 text-white gap-1.5"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                  غیرفعال‌سازی و اطلاع به فروشنده
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ===== دیالوگ صدور تسویه ===== */}
      <Dialog open={settleGen} onOpenChange={setSettleGen}>
        <DialogContent className="max-w-md">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base flex items-center gap-2">
              <ReceiptText className="w-4.5 h-4.5 text-digi" />
              صدور صورت‌حساب تسویه
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs">فروشنده *</Label>
              <Select value={settleForm.sellerId} onValueChange={(v) => setSettleForm({ ...settleForm, sellerId: v })} dir="rtl">
                <SelectTrigger className="h-10 text-xs"><SelectValue placeholder="انتخاب فروشنده…" /></SelectTrigger>
                <SelectContent>
                  {(data?.sellers || []).filter((s) => s.isMarketplace).map((s) => (
                    <SelectItem key={s.id} value={s.id}>{s.logo} {s.name} — {fa(s.commission ?? 0)}٪</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">از تاریخ *</Label>
                <Input dir="ltr" type="date" value={settleForm.from} onChange={(e) => setSettleForm({ ...settleForm, from: e.target.value })} className="h-10 text-xs text-left" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">تا تاریخ *</Label>
                <Input dir="ltr" type="date" value={settleForm.to} onChange={(e) => setSettleForm({ ...settleForm, to: e.target.value })} className="h-10 text-xs text-left" />
              </div>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-[11px] gap-1 flex-1"
                onClick={() => {
                  const to = new Date();
                  const from = new Date();
                  from.setDate(from.getDate() - 14);
                  setSettleForm({
                    ...settleForm,
                    from: from.toISOString().slice(0, 10),
                    to: to.toISOString().slice(0, 10),
                  });
                }}
              >
                <Calendar className="w-3.5 h-3.5" />
                ۱۴ روز اخیر
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-[11px] gap-1 flex-1"
                onClick={() => {
                  const to = new Date();
                  const from = new Date();
                  from.setDate(from.getDate() - 30);
                  setSettleForm({
                    ...settleForm,
                    from: from.toISOString().slice(0, 10),
                    to: to.toISOString().slice(0, 10),
                  });
                }}
              >
                <Calendar className="w-3.5 h-3.5" />
                ۳۰ روز اخیر
              </Button>
            </div>
            <Button
              disabled={busy || !settleForm.sellerId || !settleForm.from || !settleForm.to}
              onClick={() => action({
                action: "settlement-generate",
                sellerId: settleForm.sellerId,
                from: new Date(settleForm.from).toISOString(),
                to: new Date(new Date(settleForm.to).getTime() + 86399000).toISOString(),
              })}
              className="w-full digi-gradient text-white hover:opacity-90 gap-1.5"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Banknote className="w-4 h-4" />}
              محاسبه و صدور فاکتور
            </Button>
            <p className="text-[10px] text-muted-foreground leading-5">
              فروش ناخالص از سفارش‌های غیریکنش‌شده دوره محاسبه، کمیسیون کسر و مبلغ خالص برای پرداخت مشخص می‌شود.
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===== فاکتور تسویه ===== */}
      <Dialog open={!!invoice} onOpenChange={(v) => !v && setInvoice(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {invoice && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="flex items-center gap-2 text-base">
                  <ReceiptText className="w-4.5 h-4.5 text-digi" />
                  صورت‌حساب تسویه {invoice.invoiceNo}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 text-sm">
                <div className="flex items-start justify-between border-b border-dashed border-border pb-4">
                  <div>
                    <p className="font-extrabold text-digi text-lg">دیجی‌استور</p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      فروشنده: <b className="text-foreground">{invoice.sellerLogo} {invoice.sellerName}</b>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      دوره: {formatDate(invoice.periodFrom)} تا {formatDate(invoice.periodTo)}
                    </p>
                  </div>
                  <div className="text-left space-y-1">
                    <p className="text-xs"><span className="text-muted-foreground">شماره فاکتور:</span> <b dir="ltr">{invoice.invoiceNo}</b></p>
                    <p className="text-xs"><span className="text-muted-foreground">تاریخ صدور:</span> <b>{formatDate(invoice.createdAt)}</b></p>
                    <p className="text-xs">
                      <span className="text-muted-foreground">وضعیت:</span>{" "}
                      <b className={cn("text-[10px] rounded-full px-2 py-0.5", SETTLE_STATUS[invoice.status]?.cls)}>
                        {SETTLE_STATUS[invoice.status]?.label}
                      </b>
                    </p>
                  </div>
                </div>

                <div className="rounded-xl border border-border overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-secondary/50">
                      <tr>
                        <th className="ps-3 py-2.5 text-right font-bold">شناسه سفارش</th>
                        <th className="py-2.5 text-right font-bold">تاریخ</th>
                        <th className="py-2.5 text-right font-bold">اقلام</th>
                        <th className="py-2.5 text-right font-bold">فروش</th>
                        <th className="py-2.5 text-right font-bold">کمیسیون</th>
                        <th className="pe-3 py-2.5 text-right font-bold">سپرده فروشنده</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {invoice.breakdown.map((b) => (
                        <tr key={b.orderId}>
                          <td className="ps-3 py-2 font-mono" dir="ltr">{b.orderId.slice(-8)}</td>
                          <td className="py-2 text-muted-foreground">{formatDate(b.date)}</td>
                          <td className="py-2 tabular-nums">{fa(b.itemsCount)}</td>
                          <td className="py-2">{formatPrice(b.gross)}</td>
                          <td className="py-2 text-digi font-bold">{formatPrice(b.commission)}</td>
                          <td className="pe-3 py-2 font-bold text-emerald-600 dark:text-emerald-400">{formatPrice(b.net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="rounded-xl bg-secondary/40 p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">مجموع فروش ناخالص ({fa(invoice.orderCount)} سفارش)</span>
                    <Money value={invoice.grossSales} className="font-bold" />
                  </div>
                  {invoice.refundAmount > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">بازپرداخت‌های دوره</span>
                      <span className="font-bold text-digi">{formatPrice(invoice.refundAmount)}−</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">کمیسیون دیجی‌استور</span>
                    <span className="font-bold text-digi">{formatPrice(invoice.commissionAmount)}−</span>
                  </div>
                  <div className="flex items-center justify-between border-t border-border pt-2 text-sm">
                    <b>مبلغ قابل پرداخت به فروشنده</b>
                    <Money value={invoice.netPayout} className="font-extrabold text-emerald-600 dark:text-emerald-400 text-base" />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {invoice.status === "pending" && (
                    <Button onClick={() => action({ action: "settlement-status", id: invoice.id, status: "approved" })} disabled={busy} className="flex-1 bg-sky-600 hover:bg-sky-700 text-white gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> تأیید تسویه
                    </Button>
                  )}
                  {(invoice.status === "pending" || invoice.status === "approved") && (
                    <Button onClick={() => action({ action: "settlement-status", id: invoice.id, status: "paid" })} disabled={busy} className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5">
                      <Banknote className="w-4 h-4" /> ثبت پرداخت
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => window.print()} className="gap-1.5">
                    <Printer className="w-4 h-4" /> چاپ
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ===== دیالوگ رد درخواست ===== */}
      <Dialog open={!!rejecting} onOpenChange={(v) => !v && setRejecting(null)}>
        <DialogContent className="max-w-sm">
          {rejecting && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="text-base">رد درخواست «{rejecting.storeName}»</DialogTitle>
              </DialogHeader>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">دلیل رد (به متقاضی اطلاع داده می‌شود)</Label>
                  <Textarea
                    value={rejectNote}
                    onChange={(e) => setRejectNote(e.target.value)}
                    rows={3}
                    className="text-xs"
                    placeholder="مثلاً: مدارک کسب‌وکار کامل نیست؛ پس از تکمیل مجدد ارسال کنید."
                  />
                </div>
                <Button
                  disabled={busy}
                  onClick={() => action({ action: "request-reject", id: rejecting.id, adminNote: rejectNote })}
                  className="w-full bg-digi hover:bg-digi/90 text-white gap-1.5"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                  رد درخواست و اطلاع به متقاضی
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
