"use client";

import { useCallback, useEffect, useState } from "react";
import { Banknote, Loader2, Printer, ReceiptText, Wallet } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { sellerFetch, useSellerPanel } from "@/store/useSellerPanel";
import { fa, formatDate, formatPrice } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, ModuleHeader, Money, TableSkeleton, Td, Th } from "@/components/admin/shared";
import type { SettlementRecord } from "@/lib/types";

/* ================================================================
   تسویه حساب و صورت‌حساب کمیسیون — نمای فروشنده
   ================================================================ */

const STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  pending: { label: "در انتظار تأیید", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  approved: { label: "تأیید شده", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400" },
  paid: { label: "پرداخت شده", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  cancelled: { label: "لغو شده", cls: "bg-digi/10 text-digi" },
};

interface Summary {
  commissionRate: number; pending: number; approved: number; paid: number;
  totalCommission: number; bankAccount: string | null;
}

export function SellerSettlements() {
  const user = useAuth((s) => s.user);
  const tick = useSellerPanel((s) => s.tick);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [invoice, setInvoice] = useState<SettlementRecord | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await sellerFetch(user)("/api/seller-panel/settlements");
      setSettlements(d.settlements);
      setSummary(d.summary);
    } catch {
      /* handled */
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="تسویه حساب و صورت‌حساب"
        description={`کمیسیون دیجی‌استور از فروش شما: ${fa(summary?.commissionRate ?? 0)}٪ — دوره‌ای هر ۲ هفته`}
      />

      {/* خلاصه مالی */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4">
            <span className="w-9 h-9 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 grid place-items-center mb-2">
              <Wallet className="w-4.5 h-4.5" />
            </span>
            <Money value={summary.pending} className="text-lg font-extrabold" />
            <p className="text-[11px] text-muted-foreground mt-0.5">در انتظار تأیید</p>
          </div>
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-4">
            <span className="w-9 h-9 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 grid place-items-center mb-2">
              <Banknote className="w-4.5 h-4.5" />
            </span>
            <Money value={summary.approved} className="text-lg font-extrabold" />
            <p className="text-[11px] text-muted-foreground mt-0.5">تأییدشده (در صف واریز)</p>
          </div>
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
            <span className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center mb-2">
              <ReceiptText className="w-4.5 h-4.5" />
            </span>
            <Money value={summary.paid} className="text-lg font-extrabold" />
            <p className="text-[11px] text-muted-foreground mt-0.5">مجموع پرداخت‌شده</p>
          </div>
          <div className="rounded-xl border border-digi/25 bg-digi/5 p-4">
            <span className="w-9 h-9 rounded-lg bg-digi/10 text-digi grid place-items-center mb-2">
              <Loader2 className="hidden" />
              <span className="text-xs font-extrabold">٪{fa(summary.commissionRate)}</span>
            </span>
            <p className="text-lg font-extrabold">{formatPrice(summary.totalCommission)}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">مجموع کمیسیون پرداختی</p>
          </div>
        </div>
      )}

      {/* شماره حساب */}
      {summary && (
        <div className="rounded-xl border border-border bg-card px-4 py-3 flex items-center justify-between flex-wrap gap-2">
          <p className="text-xs text-muted-foreground">
            حساب تسویه:{" "}
            {summary.bankAccount ? (
              <span dir="ltr" className="font-mono text-foreground font-bold">{summary.bankAccount}</span>
            ) : (
              <span className="text-digi font-bold">ثبت نشده — از پروفایل فروشگاه ثبت کنید</span>
            )}
          </p>
        </div>
      )}

      {/* لیست تسویه‌ها */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-5"><TableSkeleton rows={4} cols={6} /></div>
        ) : settlements.length === 0 ? (
          <EmptyState text="هنوز تسویه‌ای صادر نشده است" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px]">
              <thead className="bg-secondary/50 border-b border-border">
                <tr>
                  <Th className="ps-5">شماره فاکتور</Th>
                  <Th>دوره</Th>
                  <Th>سفارش‌ها</Th>
                  <Th>فروش ناخالص</Th>
                  <Th>کمیسیون</Th>
                  <Th>قابل پرداخت</Th>
                  <Th>وضعیت</Th>
                  <Th className="pe-5">فاکتور</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {settlements.map((s) => (
                  <tr key={s.id} className="hover:bg-secondary/30">
                    <Td className="ps-5">
                      <span dir="ltr" className="text-[11px] font-mono font-bold">{s.invoiceNo}</span>
                    </Td>
                    <Td className="text-[11px] text-muted-foreground whitespace-nowrap">
                      {formatDate(s.periodFrom)} تا {formatDate(s.periodTo)}
                    </Td>
                    <Td className="text-xs tabular-nums">{fa(s.orderCount)}</Td>
                    <Td><Money value={s.grossSales} className="text-xs" /></Td>
                    <Td><span className="text-xs text-digi font-bold">{formatPrice(s.commissionAmount)}</span></Td>
                    <Td><Money value={s.netPayout} className="text-xs font-bold text-emerald-600 dark:text-emerald-400" /></Td>
                    <Td>
                      <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold", STATUS_LABELS[s.status]?.cls || "bg-secondary")}>
                        {STATUS_LABELS[s.status]?.label || s.status}
                      </span>
                    </Td>
                    <Td className="pe-5">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-[11px] gap-1"
                        onClick={() => setInvoice(s)}
                      >
                        <Printer className="w-3.5 h-3.5" />
                        مشاهده
                      </Button>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
              <div id="seller-invoice" className="space-y-4 text-sm">
                {/* سربرگ فاکتور */}
                <div className="flex items-start justify-between border-b border-dashed border-border pb-4">
                  <div>
                    <p className="font-extrabold text-digi text-lg">دیجی‌استور</p>
                    <p className="text-[11px] text-muted-foreground mt-1">صورت‌حساب کمیسیون و تسویه فروشنده</p>
                  </div>
                  <div className="text-left space-y-1">
                    <p className="text-xs"><span className="text-muted-foreground">شماره فاکتور:</span> <b dir="ltr">{invoice.invoiceNo}</b></p>
                    <p className="text-xs"><span className="text-muted-foreground">تاریخ صدور:</span> <b>{formatDate(invoice.createdAt)}</b></p>
                    <p className="text-xs">
                      <span className="text-muted-foreground">وضعیت:</span>{" "}
                      <b className={cn("text-[10px] rounded-full px-2 py-0.5", STATUS_LABELS[invoice.status]?.cls)}>
                        {STATUS_LABELS[invoice.status]?.label}
                      </b>
                    </p>
                  </div>
                </div>

                {/* اقلام سفارش‌ها */}
                <div className="rounded-xl border border-border overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-secondary/50">
                      <tr>
                        <th className="ps-3 py-2.5 text-right font-bold">شناسه سفارش</th>
                        <th className="py-2.5 text-right font-bold">تاریخ</th>
                        <th className="py-2.5 text-right font-bold">تعداد اقلام</th>
                        <th className="py-2.5 text-right font-bold">فروش</th>
                        <th className="pe-3 py-2.5 text-right font-bold">سپرده</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/50">
                      {invoice.breakdown.map((b) => (
                        <tr key={b.orderId}>
                          <td className="ps-3 py-2 font-mono" dir="ltr">{b.orderId.slice(-8)}</td>
                          <td className="py-2 text-muted-foreground">{formatDate(b.date)}</td>
                          <td className="py-2 tabular-nums">{fa(b.itemsCount)}</td>
                          <td className="py-2">{formatPrice(b.gross)}</td>
                          <td className="pe-3 py-2 font-bold text-emerald-600 dark:text-emerald-400">{formatPrice(b.net)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* جمع‌بندی */}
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

                {invoice.paidAt && (
                  <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold text-center">
                    ✓ پرداخت شده در {formatDate(invoice.paidAt)}
                  </p>
                )}
                {invoice.note && (
                  <p className="text-[11px] text-muted-foreground bg-secondary/40 rounded-lg px-3 py-2">یادداشت: {invoice.note}</p>
                )}

                <Button
                  onClick={() => window.print()}
                  className="w-full digi-gradient text-white hover:opacity-90 gap-1.5"
                >
                  <Printer className="w-4 h-4" />
                  چاپ فاکتور
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
