"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Banknote, CheckCircle2, Clock, Eye, Loader2, PackageSearch, RotateCcw, Search, Truck, Wallet, XCircle,
} from "lucide-react";
import Image from "next/image";
import { useAuth } from "@/store/useApp";
import { useAdmin } from "@/store/useAdmin";
import { adminFetch } from "@/store/useAdmin";
import { formatPrice, formatDate } from "@/lib/persian";
import type { ReturnItemRecord } from "@/lib/types";
import {
  KpiCard, Money, ModuleHeader, EmptyState, TableSkeleton, Th, Td, Pagination,
} from "@/components/admin/shared";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ================================================================
   ماژول مدیریت مرجوعی‌ها
   ================================================================ */

interface AdminReturn {
  id: string;
  shortId: string;
  userId: string;
  userName: string;
  userPhone: string;
  orderId: string;
  orderShortId: string;
  items: ReturnItemRecord[];
  itemCount: number;
  reason: string;
  description: string;
  refundMethod: string;
  status: string;
  refundAmount: number;
  adminNote: string | null;
  createdAt: string;
}

const REASON_LABELS: Record<string, string> = {
  damaged: "آسیب در حمل‌ونقل",
  wrong_item: "کالای متفاوت از سفارش",
  defective: "کالای معیوب",
  not_as_described: "مغایرت با توضیحات",
  changed_mind: "انصراف مشتری",
  late_delivery: "ارسال دیرتر از موعد",
};

const TABS: { id: string; label: string }[] = [
  { id: "", label: "همه" },
  { id: "pending", label: "در انتظار بررسی" },
  { id: "approved", label: "تأییدشده" },
  { id: "picked_up", label: "کالای دریافت‌شده" },
  { id: "inspecting", label: "در حال بررسی" },
  { id: "refunded", label: "بازپرداخت‌شده" },
  { id: "rejected", label: "ردشده" },
];

const STATUS_STYLES: Record<string, string> = {
  pending: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  approved: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  pickup_scheduled: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  picked_up: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  inspecting: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  refunded: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  rejected: "bg-digi/10 text-digi",
  cancelled: "bg-secondary text-muted-foreground",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأیید شد",
  pickup_scheduled: "پیک دریافت شد",
  picked_up: "کالا دریافت شد",
  inspecting: "در حال بررسی",
  refunded: "بازپرداخت شد",
  rejected: "رد شد",
  cancelled: "لغو شد",
};

const NEXT_ACTIONS: Record<string, { status: string; label: string; icon: any; className: string }[]> = {
  pending: [
    { status: "approved", label: "تأیید درخواست", icon: CheckCircle2, className: "text-emerald-600 bg-emerald-500/10 hover:bg-emerald-500/20" },
    { status: "rejected", label: "رد درخواست", icon: XCircle, className: "text-digi bg-digi/10 hover:bg-digi/20" },
  ],
  approved: [
    { status: "picked_up", label: "ثبت دریافت کالا", icon: Truck, className: "text-violet-600 bg-violet-500/10 hover:bg-violet-500/20" },
    { status: "rejected", label: "رد درخواست", icon: XCircle, className: "text-digi bg-digi/10 hover:bg-digi/20" },
  ],
  picked_up: [
    { status: "inspecting", label: "شروع بررسی", icon: PackageSearch, className: "text-violet-600 bg-violet-500/10 hover:bg-violet-500/20" },
  ],
  inspecting: [
    { status: "refunded", label: "بازپرداخت نهایی", icon: Banknote, className: "text-emerald-600 bg-emerald-500/10 hover:bg-emerald-500/20" },
    { status: "rejected", label: "رد پس از بررسی", icon: XCircle, className: "text-digi bg-digi/10 hover:bg-digi/20" },
  ],
};

export function ReturnsModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refresh = useAdmin((s) => s.refresh);
  const [data, setData] = useState<{
    returns: AdminReturn[];
    total: number;
    pages: number;
    page: number;
    statusCounts: Record<string, number>;
    stats: { total: number; pending: number; active: number; refunded: number; totalRefunded: number };
  } | null>(null);
  const [tab, setTab] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<AdminReturn | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [refundAmountEdit, setRefundAmountEdit] = useState<number>(0);

  const load = useCallback(async () => {
    try {
      const d = await adminFetch(user)(
        `/api/admin/returns?status=${tab}&search=${encodeURIComponent(search)}&page=${page}&perPage=10`
      );
      setData(d);
    } catch (e: any) {
      toast.error(e.message);
    }
  }, [user, tab, search, page]);

  useEffect(() => { load(); }, [load, tick]);

  const updateStatus = async (id: string, status: string, customNote?: string, amount?: number) => {
    setBusy(true);
    try {
      const d = await adminFetch(user)("/api/admin/returns", {
        method: "PATCH",
        body: JSON.stringify({ id, status, adminNote: customNote, refundAmount: amount }),
      });
      toast.success(d.message || "بروزرسانی شد");
      setDetail(null);
      setNote("");
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const stats = data?.stats;

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="مدیریت مرجوعی‌ها"
        description="بررسی درخواست‌های بازگشت کالا و بازپرداخت به مشتریان"
      />

      {/* KPI ها */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="کل درخواست‌ها" value={formatPrice(stats?.total ?? 0)} icon={RotateCcw} tone="digi" />
        <KpiCard title="در انتظار بررسی" value={formatPrice(stats?.pending ?? 0)} icon={Clock} tone="amber" />
        <KpiCard title="در جریان" value={formatPrice(stats?.active ?? 0)} icon={Truck} tone="violet" />
        <KpiCard title="مجموع بازپرداخت" value={`${formatPrice(Math.round((stats?.totalRefunded ?? 0) / 1000000))} م`} icon={Banknote} tone="green" hint={formatPrice(stats?.totalRefunded ?? 0) + " تومان"} />
      </div>

      {/* جستجو + تب‌ها */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="relative">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="جستجو: نام مشتری، شماره سفارش، کد پیگیری…"
            className="ps-9 h-10 text-sm"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => { setTab(t.id); setPage(1); }}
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

      {/* جدول */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {!data ? (
          <TableSkeleton rows={6} cols={7} />
        ) : data.returns.length === 0 ? (
          <EmptyState text="درخواست مرجوعی‌ای یافت نشد" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/50 border-b border-border">
                  <tr>
                    <Th>کد پیگیری</Th>
                    <Th>مشتری</Th>
                    <Th>سفارش</Th>
                    <Th>قلم</Th>
                    <Th>دلیل</Th>
                    <Th>مبلغ بازگشت</Th>
                    <Th>وضعیت</Th>
                    <Th>تاریخ</Th>
                    <Th>اقدام</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {data.returns.map((r) => (
                    <tr key={r.id} className="hover:bg-secondary/30">
                      <Td><span dir="ltr" className="font-mono text-xs">{r.shortId}</span></Td>
                      <Td>
                        <span className="block text-xs font-bold">{r.userName}</span>
                        <span dir="ltr" className="block text-[10px] text-muted-foreground">{r.userPhone}</span>
                      </Td>
                      <Td><span dir="ltr" className="font-mono text-xs">{r.orderShortId}</span></Td>
                      <Td>{formatPrice(r.itemCount)} قلم</Td>
                      <Td><span className="text-xs">{REASON_LABELS[r.reason] || r.reason}</span></Td>
                      <Td><Money value={r.refundAmount} /></Td>
                      <Td>
                        <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold", STATUS_STYLES[r.status] || STATUS_STYLES.pending)}>
                          {STATUS_LABELS[r.status] || r.status}
                        </span>
                      </Td>
                      <Td><span className="text-[11px] text-muted-foreground">{formatDate(r.createdAt)}</span></Td>
                      <Td>
                        <button
                          onClick={() => { setDetail(r); setNote(r.adminNote || ""); setRefundAmountEdit(r.refundAmount); }}
                          className="flex items-center gap-1 text-xs text-digi hover:underline"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          بررسی
                        </button>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} onChange={setPage} total={data.total} />
          </>
        )}
      </div>

      {/* دیالوگ جزئیات + اقدامات */}
      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {detail && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="flex items-center gap-2 text-base">
                  <RotateCcw className="w-4.5 h-4.5 text-digi" />
                  درخواست مرجوعی <span dir="ltr" className="font-mono">{detail.shortId}</span>
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                {/* مشخصات */}
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-lg bg-secondary/50 p-3">
                    <span className="block text-muted-foreground mb-1">مشتری</span>
                    <b>{detail.userName}</b>
                    <span dir="ltr" className="block text-[10px] text-muted-foreground mt-0.5">{detail.userPhone}</span>
                  </div>
                  <div className="rounded-lg bg-secondary/50 p-3">
                    <span className="block text-muted-foreground mb-1">سفارش مرتبط</span>
                    <b dir="ltr" className="font-mono">{detail.orderShortId}</b>
                    <span className="block text-[10px] text-muted-foreground mt-0.5">{formatDate(detail.createdAt)}</span>
                  </div>
                </div>

                {/* اقلام */}
                <div>
                  <h4 className="text-xs font-bold mb-2">اقلام مرجوعی ({formatPrice(detail.itemCount)} قلم)</h4>
                  <div className="space-y-2">
                    {detail.items.map((item, i) => (
                      <div key={i} className="flex items-center gap-3 rounded-lg border border-border/60 p-2.5">
                        <div className="relative w-11 h-11 rounded-lg bg-secondary/50 overflow-hidden shrink-0">
                          <Image src={item.image} alt={item.title} fill className="object-contain p-1" unoptimized />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium line-clamp-1">{item.title}</p>
                          <p className="text-[10px] text-muted-foreground mt-0.5">
                            {formatPrice(item.qty)} عدد × {formatPrice(item.price)}
                          </p>
                        </div>
                        <Money value={item.price * item.qty} className="text-xs" />
                      </div>
                    ))}
                  </div>
                </div>

                {/* دلیل و توضیحات */}
                <div className="rounded-lg bg-secondary/40 border border-border/60 p-3 space-y-2 text-xs">
                  <p>
                    <span className="text-muted-foreground">دلیل: </span>
                    <b>{REASON_LABELS[detail.reason] || detail.reason}</b>
                  </p>
                  {detail.description && (
                    <p className="text-muted-foreground leading-6">
                      <span className="text-foreground font-medium">توضیح مشتری: </span>
                      {detail.description}
                    </p>
                  )}
                  <p>
                    <span className="text-muted-foreground">روش بازپرداخت انتخابی: </span>
                    <b>{detail.refundMethod === "wallet" ? "کیف پول دیجی‌استور" : "حساب بانکی"}</b>
                  </p>
                </div>

                {/* وضعیت فعلی */}
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground">وضعیت فعلی:</span>
                  <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold", STATUS_STYLES[detail.status])}>
                    {STATUS_LABELS[detail.status] || detail.status}
                  </span>
                </div>

                {/* مبلغ بازپرداخت (قابل ویرایش) */}
                <div className="space-y-1.5">
                  <Label className="text-xs">مبلغ بازپرداخت (تومان)</Label>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={String(refundAmountEdit)}
                    onChange={(e) => setRefundAmountEdit(Number(e.target.value.replace(/\D/g, "")) || 0)}
                    className="h-10 text-sm text-left"
                  />
                </div>

                {/* یادداشت مدیر */}
                <div className="space-y-1.5">
                  <Label className="text-xs">یادداشت برای مشتری (در اعلان و پیامک ارسال می‌شود)</Label>
                  <Textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value.slice(0, 300))}
                    placeholder="مثلاً: کالا بررسی شد و مبلغ به کیف پول شما واریز گردید…"
                    rows={2}
                    className="text-xs"
                  />
                </div>

                {/* اکشن‌های مرحله بعد */}
                {NEXT_ACTIONS[detail.status] ? (
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    {NEXT_ACTIONS[detail.status].map((a) => (
                      <Button
                        key={a.status}
                        disabled={busy}
                        onClick={() => updateStatus(detail.id, a.status, note, refundAmountEdit)}
                        className={cn("gap-1.5 h-10 text-xs font-bold", a.className, a.status === "refunded" && "flex-1")}
                      >
                        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <a.icon className="w-4 h-4" />}
                        {a.label}
                        {a.status === "refunded" && <Wallet className="w-4 h-4" />}
                      </Button>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground bg-secondary/40 rounded-lg px-3 py-2.5 leading-5">
                    این درخواست در وضعیت نهایی است. برای اطلاع‌رسانی مجدد می‌توانید وضعیت را از طریق سرویس اطلاع‌رسانی ارسال کنید.
                  </p>
                )}

                {detail.status === "refunded" && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    مبلغ {formatPrice(detail.refundAmount)} تومان به کیف پول مشتری واریز شده است.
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
