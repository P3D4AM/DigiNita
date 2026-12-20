"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BadgeCheck, Ban, BookOpen, CheckCircle2, CreditCard, Loader2, RefreshCcw,
  Search, Settings2, ShieldCheck, TriangleAlert, Undo2,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatPrice, timeAgo } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  EmptyState, KpiCard, ModuleHeader, SectionCard, TableSkeleton, Th, Td, StatusBadge,
} from "@/components/admin/shared";
import { toast } from "sonner";

/* ================================================================
   ماژول ادمین — پرداخت‌ها (Phase 3)
   - لیست کامل پرداخت‌ها با فیلتر وضعیت/درگاه + جستجو + صفحه‌بندی
   - بازپرداخت از درگاه (refundPayment) برای پرداخت‌های تأییدشده
   - وضعیت و پیکربندی درگاه‌ها (simulated / real + credentials)
   ================================================================ */

interface PaymentRow {
  id: string;
  orderId: string | null;
  orderStatus: string | null;
  purpose: string;
  gateway: string;
  amount: number;
  authority: string | null;
  reference: string | null;
  status: string;
  statusLabel: string;
  message: string | null;
  cardPan: string | null;
  attemptNo: number;
  refundAmount: number;
  confirmedRefundAmount: number;
  customer: string;
  customerPhone: string;
  verifiedAt: string | null;
  refundedAt: string | null;
  createdAt: string;
}

/* ---------- فاز ۳ — دفتر بازپرداخت (Refund Ledger) ---------- */
interface RefundRow {
  id: string;
  paymentId: string;
  amount: number;
  status: string; // pending | success | failed | needs_reconciliation
  gateway: string;
  gatewayRef: string | null;
  gatewayOutcome: string | null;
  actorId: string | null;
  reason: string | null;
  message: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

interface LedgerData {
  paymentId: string;
  amount: number;
  refundAmount: number; // مواجهه = رزرو + قطعی
  confirmedRefundAmount: number; // قطعی
  reservedAmount: number; // رزرو باز
  remaining: number;
  status: string;
  orderId: string | null;
  refunds: RefundRow[];
}

const REFUND_STATUS_META: Record<string, { label: string; cls: string }> = {
  pending: { label: "در حال انجام", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20" },
  success: { label: "بازپرداخت قطعی", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" },
  failed: { label: "بازپرداخت ناموفق", cls: "bg-digi/10 text-digi border-digi/20" },
  needs_reconciliation: { label: "نیازمند تطبیق", cls: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20" },
};

function RefundStatusBadge({ status }: { status: string }) {
  const meta = REFUND_STATUS_META[status];
  if (!meta) return <span className="text-xs">{status}</span>;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${meta.cls}`}>
      {status === "needs_reconciliation" && <TriangleAlert className="w-3 h-3" />}
      {meta.label}
    </span>
  );
}

interface GatewayStatus {
  id: string;
  name: string;
  mode: "simulated" | "real";
  configured: boolean;
  /** فقط مقادیر ماسک‌شده — مقدار خام هرگز به UI برنمی‌گردد */
  masked?: Record<string, string>;
}

const GATEWAY_LABELS: Record<string, string> = {
  saderat: "بانک صادرات",
  mellat: "بانک ملت",
  aqaypardakht: "آقای پرداخت",
};

const TABS = [
  { key: "", label: "همه" },
  { key: "pending", label: "در انتظار" },
  { key: "redirected", label: "در درگاه" },
  { key: "verified", label: "تأییدشده" },
  { key: "failed", label: "ناموفق" },
  { key: "refunded", label: "بازپرداخت‌شده" },
];

const PAYMENT_STATUS_BADGE: Record<string, string> = {
  pending: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20",
  redirected: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
  success: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20",
  verified: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
  failed: "bg-digi/10 text-digi border-digi/20",
  refunded: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20",
};

function PaymentStatusBadge({ status, label }: { status: string; label?: string }) {
  const meta = PAYMENT_STATUS_BADGE[status];
  if (!meta) return <span className="text-xs">{label || status}</span>;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold ${meta}`}>
      {label || status}
    </span>
  );
}

export function PaymentsModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const [loading, setLoading] = useState(true);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [gatewaySums, setGatewaySums] = useState<{ gateway: string; count: number; sum: number }[]>([]);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [gateway, setGateway] = useState("all");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [gateways, setGateways] = useState<GatewayStatus[]>([]);
  const [configOpen, setConfigOpen] = useState<GatewayStatus | null>(null);
  const [refundTarget, setRefundTarget] = useState<PaymentRow | null>(null);
  const [refundAmount, setRefundAmount] = useState("");
  const [refundReason, setRefundReason] = useState("");
  const [busy, setBusy] = useState(false);

  /* ---------- فاز ۳ — Idempotency-Key ----------
     کلید یکتا برای هر «عملیات جدید» بازپرداخت؛ در Retry همان کلید
     دوباره ارسال می‌شود (قطع ارتباط = همان عملیات، نه پول دوباره)؛
     عملیات کاملاً جدید → کلید جدید. کلید تا تعیین تکلیف عملیات
     (success/failed) در State می‌ماند. */
  const idemKeysRef = useRef<Map<string, { key: string; resolved: boolean }>>(new Map());
  const [activeIdemKey, setActiveIdemKey] = useState<string | null>(null);

  const idemKeyFor = useCallback((paymentId: string): string => {
    const entry = idemKeysRef.current.get(paymentId);
    if (entry && !entry.resolved) return entry.key; /* Retry همان عملیات */
    const key = `refund-${paymentId.slice(-8)}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    idemKeysRef.current.set(paymentId, { key, resolved: false });
    return key;
  }, []);
  const markIdemResolved = useCallback((paymentId: string) => {
    const entry = idemKeysRef.current.get(paymentId);
    if (entry) entry.resolved = true;
  }, []);

  /* دفتر بازپرداخت */
  const [ledgerTarget, setLedgerTarget] = useState<PaymentRow | null>(null);
  const [ledger, setLedger] = useState<LedgerData | null>(null);
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [reconcileForm, setReconcileForm] = useState<{ refund: RefundRow | null; outcome: "success" | "failed"; reason: string; gatewayRef: string; busy: boolean }>({
    refund: null, outcome: "success", reason: "", gatewayRef: "", busy: false,
  });
  const [recovering, setRecovering] = useState(false);

  const loadLedger = useCallback(async (paymentId: string) => {
    setLedgerLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/payments?view=refunds&paymentId=${encodeURIComponent(paymentId)}`);
      setLedger(d as LedgerData);
    } catch {
      toast.error("خطا در دریافت دفتر بازپرداخت");
    } finally {
      setLedgerLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (ledgerTarget) loadLedger(ledgerTarget.id);
    else setLedger(null);
  }, [ledgerTarget, loadLedger, tick]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = new URLSearchParams();
      if (status) q.set("status", status);
      if (gateway && gateway !== "all") q.set("gateway", gateway);
      if (search) q.set("search", search);
      q.set("page", String(page));
      const d = await adminFetch(user)(`/api/admin/payments?${q.toString()}`);
      setPayments(d.payments || []);
      setCounts(d.counts || {});
      setGatewaySums(d.gatewaySums || []);
      setPages(d.pages || 1);
    } catch {
      toast.error("خطا در دریافت پرداخت‌ها");
    } finally {
      setLoading(false);
    }
  }, [user, status, gateway, search, page]);

  const loadGateways = useCallback(async () => {
    try {
      const d = await adminFetch(user)("/api/admin/payments?view=gateways");
      setGateways(d.gateways || []);
    } catch { /* بی‌صدا */ }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);
  useEffect(() => { loadGateways(); }, [loadGateways]);

  const doRefund = async () => {
    if (!refundTarget) return;
    setBusy(true);
    /* همان کلید برای Retry؛ عملیات جدید (پس از تعیین تکلیف) کلید جدید */
    const idemKey = idemKeyFor(refundTarget.id);
    setActiveIdemKey(idemKey);
    try {
      const d = await adminFetch(user)("/api/admin/payments", {
        method: "POST",
        /* هدر استاندارد Idempotency-Key — تکرار همان عملیات = همان نتیجه */
        headers: { "Idempotency-Key": idemKey },
        body: JSON.stringify({
          action: "refund",
          paymentId: refundTarget.id,
          amount: refundAmount ? Number(refundAmount) : undefined,
          reason: refundReason.trim() || undefined,
        }),
      });
      if (d.ok && d.code && d.code !== "REFUND_NEEDS_RECONCILIATION") {
        /* بازپرداخت قطعی */
        markIdemResolved(refundTarget.id);
        toast.success(
          d.fullyRefunded ? "بازپرداخت کامل قطعی شد" : "بازپرداخت جزئی قطعی شد",
          { description: `${formatPrice(d.refundedAmount || 0)} تومان به کارت مشتری برگشت — جمع قطعی: ${formatPrice(d.totalRefunded || 0)} تومان` },
        );
        setRefundTarget(null);
        setRefundAmount("");
        setRefundReason("");
        load(); /* Payment/سفارش/مانده‌ها مجدداً از سرور */
        if (ledgerTarget?.id === refundTarget.id) loadLedger(refundTarget.id);
      } else if (d.code === "REFUND_NEEDS_RECONCILIATION" || d.refundStatus === "needs_reconciliation") {
        /* 202 — هرگز به‌عنوان موفق نمایش داده نمی‌شود؛ رزرو تا تطبیق نگه داشته شد */
        toast.warning("سرنوشت بازپرداخت در درگاه نامشخص است — نیازمند تطبیق", {
          description: d.message || "پول هنوز قطعی برنگشته؛ در دفتر بازپرداخت وضعیت «نیازمند تطبیق» را ببینید.",
        });
        load();
        if (ledgerTarget?.id === refundTarget.id) loadLedger(refundTarget.id);
        if (ledgerTarget?.id !== refundTarget.id) setLedgerTarget(refundTarget); /* مستقیم به دفتر برو */
        setRefundTarget(null);
        setRefundAmount("");
      } else {
        toast.error(d.message || d.error || "بازپرداخت ناموفق بود");
      }
    } catch (e) {
      /* قطع ارتباط — همان کلید برای Retry نگه داشته می‌شود */
      toast.error("خطا در ارتباط با سرور", {
        description: (e instanceof Error ? e.message : "خطای نامشخص") + " — تلاش مجدد «همان عملیات» را با همان کلید Idempotency ادامه می‌دهد.",
      });
    } finally {
      setBusy(false);
    }
  };

  /* ---------- فاز ۳ — ثبت نتیجه تطبیق (تصمیم مدیر + علت الزامی) ---------- */
  const doReconcile = async () => {
    const { refund, outcome, reason, gatewayRef } = reconcileForm;
    if (!refund) return;
    if (reason.trim().length < 5) {
      toast.error("ثبت «علت تصمیم» الزامی است — دست‌کمه ۵ کاراکتر توضیح");
      return;
    }
    setReconcileForm((s) => ({ ...s, busy: true }));
    try {
      const d = await adminFetch(user)("/api/admin/payments", {
        method: "POST",
        body: JSON.stringify({
          action: "reconcile-refund",
          refundId: refund.id,
          outcome,
          reason: reason.trim(),
          gatewayRef: gatewayRef.trim() || undefined,
        }),
      });
      if (d.ok) {
        toast.success(
          outcome === "success" ? "تطبیق ثبت شد: بازپرداخت قطعی شد" : "تطبیق ثبت شد: رزرو آزاد شد",
          { description: d.message },
        );
      } else {
        toast.error(d.message || d.error || "ثبت تطبیق ناموفق بود");
      }
      setReconcileForm((s) => ({ ...s, refund: null, reason: "", gatewayRef: "" }));
      /* Payment/سفارش/مانده‌ها مجدداً از سرور */
      load();
      if (ledgerTarget) loadLedger(ledgerTarget.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "خطا در ارتباط با سرور");
    } finally {
      setReconcileForm((s) => ({ ...s, busy: false }));
    }
  };

  /* ---------- فاز ۲ — بازیابی درخواست‌های معلق (Outbox/Recovery) ---------- */
  const doRecover = async () => {
    setRecovering(true);
    try {
      const d = await adminFetch(user)("/api/admin/payments", {
        method: "POST",
        body: JSON.stringify({ action: "recover-refunds" }),
      });
      const r = d.report || {};
      const n = (r.finalized?.length || 0) + (r.released?.length || 0) + (r.markedForReconciliation?.length || 0);
      if (n === 0) {
        toast.success("هیچ درخواست معلقِ قابل بازیابی وجود ندارد");
      } else {
        toast.success(`بازیابی انجام شد: ${fa(n)} درخواست تعیین تکلیف شد`, {
          description: `قطعی‌شده: ${fa(r.finalized?.length || 0)} — آزادشده: ${fa(r.released?.length || 0)} — نیازمند تطبیق: ${fa(r.markedForReconciliation?.length || 0)}${r.errors?.length ? ` — خطا: ${fa(r.errors.length)}` : ""}`,
        });
      }
      load();
      if (ledgerTarget) loadLedger(ledgerTarget.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "خطا در بازیابی");
    } finally {
      setRecovering(false);
    }
  };

  const verifiedCount = counts.verified || 0;
  const refundedCount = counts.refunded || 0;
  const failedCount = counts.failed || 0;
  const totalVerifiedSum = gatewaySums.reduce((s, g) => s + g.sum, 0);

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="پرداخت‌ها"
        description="گردش مالی درگاه‌ها — هر پرداخت فقط با تأیید سروری (verify) نهایی می‌شود؛ بازپرداخت از همین‌جا به کارت مشتری برمی‌گردد."
      />

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="پرداخت تأییدشده" value={fa(verifiedCount)} icon={BadgeCheck} tone="green" hint={`مجموع گردش: ${formatPrice(totalVerifiedSum)} ت`} />
        <KpiCard title="بازپرداخت‌شده" value={fa(refundedCount)} icon={RefreshCcw} tone="violet" />
        <KpiCard title="ناموفق" value={fa(failedCount)} icon={Ban} tone="digi" />
        <KpiCard title="در جریان" value={fa((counts.pending || 0) + (counts.redirected || 0))} icon={Loader2} tone="amber" />
      </div>

      {/* Gateway status */}
      <SectionCard title="درگاه‌های پرداخت">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {gateways.map((g) => (
            <div key={g.id} className="rounded-xl border border-border/60 p-4 flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">{g.name}</span>
                <span
                  className={`text-[10px] font-bold rounded-full px-2.5 py-1 ${
                    g.mode === "real"
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {g.mode === "real" ? "اتصال واقعی" : "شبیه‌سازی سندباکس"}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-5">
                {g.mode === "real"
                  ? "فراخوانی واقعی API بانک/پرداخت‌خانه — Callback + verify سروری فعال است."
                  : "بدون credentials — جریان کامل (Callback + verify + Idempotency) با بانک شبیه‌سازی‌شده تست می‌شود."}
              </p>
              <div className="flex items-center justify-between mt-1">
                <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {g.configured ? "credentials ثبت شده" : "credentials ندارد"}
                </span>
                <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => setConfigOpen(g)}>
                  <Settings2 className="w-3.5 h-3.5 ml-1" />
                  پیکربندی
                </Button>
              </div>
            </div>
          ))}
        </div>
      </SectionCard>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => { setPage(1); setStatus(t.key); }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
              status === t.key ? "digi-gradient text-white" : "bg-secondary text-muted-foreground hover:text-foreground"
            }`}
          >
            {t.label}{t.key && counts[t.key] !== undefined ? ` (${fa(counts[t.key])})` : ""}
          </button>
        ))}
        <Select value={gateway} onValueChange={(v) => { setPage(1); setGateway(v); }}>
          <SelectTrigger className="w-40 h-9 text-xs rounded-xl">
            <SelectValue placeholder="درگاه" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه درگاه‌ها</SelectItem>
            {Object.entries(GATEWAY_LABELS).map(([id, name]) => (
              <SelectItem key={id} value={id}>{name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="relative flex-1 min-w-48">
          <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { setPage(1); setSearch(searchInput.trim()); } }}
            placeholder="جستجوی authority / مرجع بانکی / سفارش / مشتری…"
            className="h-9 pr-9 text-xs rounded-xl"
          />
        </div>
        <Button
          variant="outline"
          size="sm"
          className="h-9 rounded-xl"
          onClick={() => { setPage(1); setSearch(searchInput.trim()); }}
        >
          جستجو
        </Button>
      </div>

      {/* Table */}
      <SectionCard
        title="فهرست پرداخت‌ها"
        action={
          <Button
            size="sm"
            variant="outline"
            className="h-8 text-xs rounded-lg"
            onClick={doRecover}
            disabled={recovering}
            title="بازیابی درخواست‌های معلق پس از Crash/Restart — بدون تماس مجدد با بانک (Outbox)"
          >
            {recovering ? <Loader2 className="w-3.5 h-3.5 ml-1 animate-spin" /> : <Undo2 className="w-3.5 h-3.5 ml-1" />}
            بازیابی بازپرداخت‌های معلق
          </Button>
        }
      >
        {loading ? (
          <TableSkeleton rows={6} cols={7} />
        ) : payments.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="border-b border-border/60">
                <tr>
                  <Th>مشتری</Th>
                  <Th>مبلغ</Th>
                  <Th>درگاه</Th>
                  <Th>وضعیت</Th>
                  <Th>مرجع بانکی</Th>
                  <Th>سفارش</Th>
                  <Th>زمان</Th>
                  <Th>اقدام</Th>
                </tr>
              </thead>
              <tbody>
                {payments.map((p) => (
                  <tr key={p.id} className="border-b border-border/40 hover:bg-secondary/30">
                    <Td>
                      <div className="font-medium text-sm">{p.customer}</div>
                      <div dir="ltr" className="text-[11px] text-muted-foreground">{p.customerPhone}</div>
                    </Td>
                    <Td>
                      <span className="tnum font-bold">{formatPrice(p.amount)}</span>
                      {(p.confirmedRefundAmount || 0) > 0 && (
                        <div className="text-[10px] text-emerald-600 dark:text-emerald-400">
                          بازپرداخت قطعی: {formatPrice(p.confirmedRefundAmount)}
                        </div>
                      )}
                      {(p.refundAmount || 0) - (p.confirmedRefundAmount || 0) > 0 && (
                        <div className="text-[10px] text-amber-600 dark:text-amber-400">
                          رزرو در انتظار: {formatPrice(p.refundAmount - (p.confirmedRefundAmount || 0))}
                        </div>
                      )}
                    </Td>
                    <Td>
                      <div className="text-xs">{GATEWAY_LABELS[p.gateway] || p.gateway}</div>
                      <div className="text-[10px] text-muted-foreground">
                        {p.purpose === "wallet_topup" ? "شارژ کیف پول" : "سفارش"}
                        {p.attemptNo > 1 ? ` — تلاش ${fa(p.attemptNo)}` : ""}
                      </div>
                    </Td>
                    <Td><PaymentStatusBadge status={p.status} label={p.statusLabel} /></Td>
                    <Td>
                      {p.reference ? (
                        <span dir="ltr" className="font-mono text-[11px]">{p.reference}</span>
                      ) : p.authority ? (
                        <span dir="ltr" className="font-mono text-[10px] text-muted-foreground">{p.authority.slice(0, 14)}…</span>
                      ) : "—"}
                      {p.cardPan && <div dir="ltr" className="text-[10px] text-muted-foreground font-mono">{p.cardPan}</div>}
                    </Td>
                    <Td>
                      {p.orderId ? (
                        <button
                          className="font-mono text-[11px] text-blue-500 hover:underline"
                          onClick={() => useAdmin.getState().setSection("orders")}
                          title={p.orderStatus || ""}
                        >
                          #{p.orderId.slice(-8)}
                        </button>
                      ) : "—"}
                    </Td>
                    <Td><span className="text-[11px] text-muted-foreground">{timeAgo(p.createdAt)}</span></Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        {p.status === "verified" && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs rounded-lg"
                            onClick={() => {
                              setRefundTarget(p);
                              setRefundAmount(String(p.amount - (p.refundAmount || 0)));
                              setRefundReason("");
                            }}
                            title={activeIdemKey && !idemKeysRef.current.get(p.id)?.resolved ? "ادامه عملیات قبلی (همان کلید Idempotency)" : "عملیات جدید"}
                          >
                            <RefreshCcw className="w-3.5 h-3.5 ml-1" />
                            بازپرداخت
                          </Button>
                        )}
                        {p.status === "refunded" && (
                          <span className="text-[10px] text-muted-foreground">برگشت داده شد</span>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-8 text-xs rounded-lg text-muted-foreground"
                          onClick={() => setLedgerTarget(p)}
                          title="دفتر کامل بازپرداخت‌ها (Refund Ledger)"
                        >
                          <BookOpen className="w-3.5 h-3.5 ml-1" />
                          دفتر
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState text="پرداختی با این فیلترها یافت نشد" />
        )}

        {pages > 1 && (
          <div className="flex items-center justify-center gap-2 pt-4">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</Button>
            <span className="text-xs text-muted-foreground">صفحه {fa(page)} از {fa(pages)}</span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>بعدی</Button>
          </div>
        )}
      </SectionCard>

      {/* Refund dialog */}
      <Dialog open={!!refundTarget} onOpenChange={(v) => !v && setRefundTarget(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>بازپرداخت از درگاه {refundTarget ? GATEWAY_LABELS[refundTarget.gateway] : ""}</DialogTitle>
          </DialogHeader>
          {refundTarget && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground leading-6">
                مبلغ به کارت مشتری ({refundTarget.customer}) برمی‌گردد. مبلغ پرداخت:{" "}
                <b className="tnum">{formatPrice(refundTarget.amount)}</b> تومان
                {(refundTarget.confirmedRefundAmount || 0) > 0 && (
                  <> — بازپرداخت قطعیِ قبلی: <b className="tnum text-emerald-600 dark:text-emerald-400">{formatPrice(refundTarget.confirmedRefundAmount)}</b></>
                )}
                {(refundTarget.refundAmount || 0) - (refundTarget.confirmedRefundAmount || 0) > 0 && (
                  <> — رزرو در انتظار تطبیق: <b className="tnum text-amber-600 dark:text-amber-400">{formatPrice(refundTarget.refundAmount - (refundTarget.confirmedRefundAmount || 0))}</b></>
                )}
              </p>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 text-[11px] leading-5 text-amber-700 dark:text-amber-400">
                <b>Idempotency-Key:</b> این عملیات با کلید یکتا ارسال می‌شود؛ اگر ارتباط قطع شود و دوباره تلاش کنید،
                <b> همان عملیات</b> ادامه می‌یابد (نه پول دوباره). کلید جاری:{" "}
                <span dir="ltr" className="font-mono">{(idemKeysRef.current.get(refundTarget.id)?.key || "—").slice(-12)}</span>
              </div>
              <div>
                <Label className="text-xs">مبلغ بازپرداخت (تومان)</Label>
                <Input
                  dir="ltr"
                  value={refundAmount}
                  onChange={(e) => setRefundAmount(e.target.value.replace(/\D/g, ""))}
                  className="h-10 text-left"
                />
                <p className="text-[10px] text-muted-foreground mt-1">
                  حداکثر قابل رزرو: {formatPrice(Math.max(0, refundTarget.amount - (refundTarget.refundAmount || 0)))} تومان
                  (رزروهای باز هم سقف را اشغال کرده‌اند)
                </p>
              </div>
              <div>
                <Label className="text-xs">علت بازپرداخت (برای Audit)</Label>
                <Input
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value.slice(0, 200))}
                  placeholder="مثلاً: مرجوعی سفارش، خطای ارسال، توافق با مشتری…"
                  className="h-10"
                />
              </div>
              <p className="text-[11px] text-muted-foreground leading-5">
                پاسخ ۲۰۲ یا وضعیت «نیازمند تطبیق» به‌عنوان موفق نمایش داده نمی‌شود — تا تعیین تکلیف درگاه،
                مبلغ «رزرو» باقی می‌ماند و سفارش/موجودی تغییر نمی‌کند.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRefundTarget(null)} disabled={busy}>انصراف</Button>
            <Button onClick={doRefund} disabled={busy} className="digi-gradient text-white">
              {busy && <Loader2 className="w-4 h-4 animate-spin ml-1" />}
              تأیید بازپرداخت
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* فاز ۳ — دفتر کامل بازپرداخت + تطبیق */}
      <RefundLedgerDialog
        payment={ledgerTarget}
        ledger={ledger}
        loading={ledgerLoading}
        onClose={() => setLedgerTarget(null)}
        onReconcile={(refund) => setReconcileForm({ refund, outcome: "success", reason: "", gatewayRef: "", busy: false })}
      />

      {/* فاز ۳ — فرم تطبیق: تأیید مدیر + علت الزامی */}
      <Dialog open={!!reconcileForm.refund} onOpenChange={(v) => !v && setReconcileForm((s) => ({ ...s, refund: null }))}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <TriangleAlert className="w-4 h-4 text-violet-500" />
              تعیین تکلیف بازپرداخت نیازمند تطبیق
            </DialogTitle>
          </DialogHeader>
          {reconcileForm.refund && (
            <div className="space-y-3">
              <p className="text-xs text-muted-foreground leading-6">
                درخواست <b className="tnum">{formatPrice(reconcileForm.refund.amount)}</b> تومان —
                پس از <b>بررسی پنل بانک</b> نتیجه واقعی را ثبت کنید. این تصمیم در Audit Trail ثبت می‌شود.
              </p>
              <div>
                <Label className="text-xs">نتیجه بررسی بانک</Label>
                <Select
                  value={reconcileForm.outcome}
                  onValueChange={(v) => setReconcileForm((s) => ({ ...s, outcome: v as "success" | "failed" }))}
                >
                  <SelectTrigger className="h-10 text-sm rounded-xl">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="success">بانک پول را برگانده — قطعی شود</SelectItem>
                    <SelectItem value="failed">پول حرکت نکرده — رزرو آزاد شود</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">علت تصمیم (الزامی — حداقل ۵ کاراکتر)</Label>
                <Input
                  value={reconcileForm.reason}
                  onChange={(e) => setReconcileForm((s) => ({ ...s, reason: e.target.value.slice(0, 300) }))}
                  placeholder="مثلاً: پنل بانک تراکنش Reversal را تأیید کرد / چنین تراکنشی ثبت نشده است"
                  className="h-10"
                />
              </div>
              <div>
                <Label className="text-xs">شناسه مرجع بانکی (اختیاری)</Label>
                <Input
                  dir="ltr"
                  value={reconcileForm.gatewayRef}
                  onChange={(e) => setReconcileForm((s) => ({ ...s, gatewayRef: e.target.value.slice(0, 100) }))}
                  className="h-10 text-left"
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReconcileForm((s) => ({ ...s, refund: null }))} disabled={reconcileForm.busy}>انصراف</Button>
            <Button onClick={doReconcile} disabled={reconcileForm.busy} className="digi-gradient text-white">
              {reconcileForm.busy && <Loader2 className="w-4 h-4 animate-spin ml-1" />}
              ثبت نتیجه تطبیق
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <GatewayConfigDialog
        gateway={configOpen}
        onClose={() => setConfigOpen(null)}
        onSaved={(list) => { setGateways(list); load(); }}
      />
    </div>
  );
}

/* ---------------- پیکربندی درگاه ---------------- */
function GatewayConfigDialog({
  gateway,
  onClose,
  onSaved,
}: {
  gateway: GatewayStatus | null;
  onClose: () => void;
  onSaved: (list: GatewayStatus[]) => void;
}) {
  const user = useAuth((s) => s.user);
  const [mode, setMode] = useState<"simulated" | "real">("simulated");
  const [terminalId, setTerminalId] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (gateway) {
      setMode(gateway.mode);
      setTerminalId("");
      setUsername("");
      setPassword("");
      setApiKey("");
    }
  }, [gateway]);

  const save = async () => {
    if (!gateway) return;
    setBusy(true);
    try {
      const config: Record<string, unknown> = { mode };
      if (gateway.id === "saderat" && terminalId.trim()) config.terminalId = terminalId.trim();
      if (gateway.id === "mellat") {
        if (terminalId.trim()) config.terminalId = terminalId.trim();
        if (username.trim()) config.username = username.trim();
        if (password.trim()) config.password = password.trim();
      }
      if (gateway.id === "aqaypardakht" && apiKey.trim()) config.apiKey = apiKey.trim();

      const d = await adminFetch(user)("/api/admin/payments", {
        method: "POST",
        body: JSON.stringify({ action: "save-config", gateway: gateway.id, config }),
      });
      if (d.ok) {
        toast.success("پیکربندی درگاه ذخیره شد");
        onSaved(d.gateways || []);
        onClose();
      }
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!gateway} onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-digi" />
            پیکربندی {gateway?.name}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="text-xs">حالت عملکرد</Label>
            <Select value={mode} onValueChange={(v) => setMode(v as "simulated" | "real")}>
              <SelectTrigger className="h-10 text-sm rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="simulated">شبیه‌سازی سندباکس (بدون بانک واقعی)</SelectItem>
                <SelectItem value="real">اتصال واقعی (نیازمند credentials)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground mt-1.5 leading-5">
              در حالت واقعی، credentials می‌تواند از همین فرم یا متغیرهای محیطی سرور تأمین شود؛
              بدون credentials کامل، درگاه خودکار به شبیه‌سازی برمی‌گردد.
            </p>
          </div>

          {mode === "real" && gateway && (
            <div className="space-y-2.5">
              {gateway.id !== "aqaypardakht" && (
                <div>
                  <Label className="text-xs">شناسه پایانه (Terminal ID)</Label>
                  <Input dir="ltr" value={terminalId} onChange={(e) => setTerminalId(e.target.value)} className="h-10 text-left" placeholder={gateway.masked?.terminalId || (gateway.id === "mellat" ? "مثلاً 12345678" : "مثلاً 100200300")} />
                </div>
              )}
              {gateway.id === "mellat" && (
                <>
                  <div>
                    <Label className="text-xs">نام کاربری به‌پرداخت</Label>
                    <Input dir="ltr" value={username} onChange={(e) => setUsername(e.target.value)} className="h-10 text-left" placeholder={gateway.masked?.username || "نام کاربری به‌پرداخت"} />
                  </div>
                  <div>
                    <Label className="text-xs">رمز عبور به‌پرداخت</Label>
                    <Input dir="ltr" type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="h-10 text-left" placeholder={gateway.masked?.password ? "••••••• (ذخیره‌شده)" : ""} />
                  </div>
                </>
              )}
              {gateway.id === "aqaypardakht" && (
                <div>
                  <Label className="text-xs">مرچنت‌کد / API Key</Label>
                  <Input dir="ltr" value={apiKey} onChange={(e) => setApiKey(e.target.value)} className="h-10 text-left" placeholder={gateway.masked?.apiKey || "مرچنت‌کد / API Key"} />
                </div>
              )}
              <p className="text-[11px] text-amber-600 dark:text-amber-400 leading-5">
                ⚠️ credentials با AES-256-GCM رمزنگاری‌شده ذخیره می‌شود و فقط ماسک‌شده نمایش داده می‌شود.
                خالی گذاشتن فیلدها = حفظ مقدار قبلی/محیطی.
              </p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>انصراف</Button>
          <Button onClick={save} disabled={busy} className="digi-gradient text-white">
            {busy && <Loader2 className="w-4 h-4 animate-spin ml-1" />}
            ذخیره پیکربندی
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- فاز ۳ — دفتر کامل بازپرداخت (Refund Ledger) ---------------- */
function RefundLedgerDialog({
  payment,
  ledger,
  loading,
  onClose,
  onReconcile,
}: {
  payment: PaymentRow | null;
  ledger: LedgerData | null;
  loading: boolean;
  onClose: () => void;
  onReconcile: (refund: RefundRow) => void;
}) {
  return (
    <Dialog open={!!payment} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-digi" />
            دفتر بازپرداخت پرداخت {payment ? `#${payment.id.slice(-8)}` : ""}
          </DialogTitle>
        </DialogHeader>
        {loading && !ledger && <TableSkeleton rows={4} cols={5} />}
        {ledger && (
          <div className="space-y-4">
            {/* خلاصه دفتر — تفکیک قطعی/رزرو */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-lg border border-border p-2.5">
                <div className="text-[10px] text-muted-foreground">مبلغ پرداخت</div>
                <div className="tnum font-bold text-sm">{formatPrice(ledger.amount)}</div>
              </div>
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <div className="text-[10px] text-muted-foreground">بازپرداخت قطعی</div>
                <div className="tnum font-bold text-sm text-emerald-600 dark:text-emerald-400">{formatPrice(ledger.confirmedRefundAmount)}</div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5">
                <div className="text-[10px] text-muted-foreground">رزرو در انتظار</div>
                <div className="tnum font-bold text-sm text-amber-600 dark:text-amber-400">{formatPrice(ledger.reservedAmount)}</div>
              </div>
              <div className="rounded-lg border border-border p-2.5">
                <div className="text-[10px] text-muted-foreground">قابل رزرو مجدد</div>
                <div className="tnum font-bold text-sm">{formatPrice(ledger.remaining)}</div>
              </div>
            </div>

            {/* ردیف‌های دفتر */}
            {ledger.refunds.length === 0 ? (
              <EmptyState text="هنوز عملیات بازپرداختی برای این پرداخت ثبت نشده است" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead className="border-b border-border/60">
                    <tr>
                      <Th>مبلغ</Th>
                      <Th>وضعیت</Th>
                      <Th>علت / پیام</Th>
                      <Th>مرجع بانکی</Th>
                      <Th>عامل</Th>
                      <Th>زمان</Th>
                      <Th>اقدام</Th>
                    </tr>
                  </thead>
                  <tbody>
                    {ledger.refunds.map((r) => (
                      <tr key={r.id} className="border-b border-border/40 hover:bg-secondary/30 align-top">
                        <Td><span className="tnum font-bold">{formatPrice(r.amount)}</span></Td>
                        <Td>
                          <RefundStatusBadge status={r.status} />
                          {r.gatewayOutcome && (
                            <div dir="ltr" className="text-[10px] text-muted-foreground font-mono mt-1">{r.gatewayOutcome}</div>
                          )}
                        </Td>
                        <Td>
                          <div className="text-[11px] leading-5 max-w-52">
                            {r.reason && <div className="text-foreground/80">{r.reason}</div>}
                            {r.message && <div className="text-muted-foreground">{r.message.slice(0, 120)}</div>}
                          </div>
                        </Td>
                        <Td>
                          {r.gatewayRef ? (
                            <span dir="ltr" className="font-mono text-[11px]">{r.gatewayRef}</span>
                          ) : "—"}
                        </Td>
                        <Td>
                          <span dir="ltr" className="font-mono text-[10px] text-muted-foreground">
                            {r.actorId ? r.actorId.slice(-8) : "system"}
                          </span>
                        </Td>
                        <Td>
                          <div className="text-[10px] text-muted-foreground">{timeAgo(r.createdAt)}</div>
                          {r.resolvedAt && <div className="text-[10px] text-muted-foreground">تعیین تکلیف: {timeAgo(r.resolvedAt)}</div>}
                        </Td>
                        <Td>
                          {r.status === "needs_reconciliation" ? (
                            <Button size="sm" className="h-8 text-xs rounded-lg digi-gradient text-white" onClick={() => onReconcile(r)}>
                              <CheckCircle2 className="w-3.5 h-3.5 ml-1" />
                              تعیین تکلیف
                            </Button>
                          ) : r.status === "pending" ? (
                            <span className="text-[10px] text-muted-foreground">در انتظار درگاه</span>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">پایانی</span>
                          )}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="text-[10px] text-muted-foreground leading-5">
              «رزرو در انتظار» پولی است که سرنوشتش هنوز قطعی نشده (درخواست باز/نیازمند تطبیق) — تا تعیین تکلیف،
              سقف بازپرداخت جدید را اشغال می‌کند و هرگز به‌عنوان بازگشتی حساب نمی‌شود.
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>بستن</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
