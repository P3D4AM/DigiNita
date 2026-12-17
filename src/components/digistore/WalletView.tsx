"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft, ArrowUpRight, CheckCircle2, Gift, Landmark, Loader2, Plus,
  RotateCcw, ShieldCheck, Wallet as WalletIcon,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { authFetch } from "@/lib/apiClient";
import { formatPrice, formatDate } from "@/lib/persian";
import { GATEWAYS } from "@/lib/gateways";
import type { WalletTx } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { PaymentDialog } from "./PaymentDialog";

const TX_META: Record<string, { label: string; color: string }> = {
  topup: { label: "شارژ کیف پول", color: "text-emerald-600 dark:text-emerald-400" },
  purchase: { label: "خرید", color: "text-digi" },
  refund: { label: "بازگشت وجه", color: "text-cyan-600 dark:text-cyan-400" },
  gift: { label: "هدیه", color: "text-violet-600 dark:text-violet-400" },
  withdraw: { label: "برداشت", color: "text-amber-600 dark:text-amber-400" },
  admin: { label: "تنظیم مدیر", color: "text-muted-foreground" },
};

export function WalletView() {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const [balance, setBalance] = useState(0);
  const [txs, setTxs] = useState<WalletTx[]>([]);
  const [presets, setPresets] = useState<number[]>([200000, 500000, 1000000, 2000000]);
  const [loading, setLoading] = useState(true);

  // topup flow — Phase 3: شارژ از جریان پرداخت واقعی (Payment + Callback + verify)
  const [topupOpen, setTopupOpen] = useState(false);
  const [amount, setAmount] = useState<string>("500000");
  const [gateway, setGateway] = useState(GATEWAYS[0].id);
  const [paySession, setPaySession] = useState<{
    paymentId: string; authority: string; gatewayId: string; amount: number;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // withdraw flow
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState("");

  const load = useCallback(() => {
    if (!user) return;
    authFetch("/api/wallet")
      .then((r) => r.json())
      .then((d) => {
        if (d.balance !== undefined) {
          setBalance(d.balance);
          setTxs(d.transactions || []);
          setPresets(d.presets || presets);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [user?.id]);

  useEffect(() => {
    setLoading(true);
    load();
  }, [load]);

  if (!user) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <WalletIcon className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-2">برای مشاهده کیف پول وارد حساب شوید</h3>
        <Button onClick={() => setAuthOpen(true)} className="digi-gradient text-white hover:opacity-90">
          ورود | ثبت‌نام
        </Button>
      </div>
    );
  }

  const doTopup = async () => {
    setSubmitting(true);
    try {
      const res = await authFetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "topup", amount: Number(amount), gateway }),
      });
      const d = await res.json();
      if (d.payment?.authority) {
        // نشست پرداخت صادر شد → فرم بانک
        setTopupOpen(false);
        if (d.payment.mode === "redirect" && d.payment.redirectUrl) {
          window.location.assign(d.payment.redirectUrl);
          return;
        }
        setPaySession({
          paymentId: d.payment.id,
          authority: d.payment.authority,
          gatewayId: d.payment.gateway || gateway,
          amount: d.payment.amount || Number(amount),
        });
      } else {
        toast.error(d.error || "خطا در شارژ کیف پول");
      }
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  const doWithdraw = async () => {
    const amt = Number(withdrawAmount);
    if (!amt || amt < 10000) {
      toast.error("حداقل مبلغ برداشت ۱۰,۰۰۰ تومان است");
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "withdraw", amount: amt }),
      });
      const d = await res.json();
      if (d.balance !== undefined) {
        setBalance(d.balance);
        setTxs((t) => [d.transaction, ...t]);
        setWithdrawOpen(false);
        setWithdrawAmount("");
        toast.success("درخواست برداشت ثبت شد", { description: `${formatPrice(amt)} تومان از کیف پول کسر شد` });
      } else {
        toast.error(d.error || "خطا در برداشت");
      }
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto">
      <h1 className="text-lg font-bold text-foreground mb-5 flex items-center gap-2">
        <WalletIcon className="w-5 h-5 text-digi" />
        کیف پول من
      </h1>

      {/* balance card */}
      <div className="rounded-2xl digi-gradient p-6 sm:p-8 text-white relative overflow-hidden mb-6">
        <div className="absolute -left-10 -bottom-14 w-56 h-56 rounded-full bg-white/10" />
        <div className="absolute left-16 -top-20 w-40 h-40 rounded-full bg-white/5" />
        <div className="relative">
          <p className="text-xs sm:text-sm text-white/80 mb-2">موجودی فعلی کیف پول</p>
          <p className="text-3xl sm:text-4xl font-extrabold tnum mb-1">
            {formatPrice(balance)}
            <span className="text-sm font-normal text-white/80 ms-2">تومان</span>
          </p>
          <p className="text-[11px] text-white/70 mb-5">پرداخت سریع سفارش‌ها بدون نیاز به کارت بانکی</p>
          <div className="flex flex-wrap gap-2.5">
            <button
              onClick={() => setTopupOpen(true)}
              className="flex items-center gap-1.5 bg-white text-digi rounded-xl px-4 h-10 text-sm font-bold hover:bg-white/90 transition-colors"
            >
              <Plus className="w-4 h-4" />
              شارژ کیف پول
            </button>
            <button
              onClick={() => setWithdrawOpen(true)}
              className="flex items-center gap-1.5 bg-white/15 backdrop-blur border border-white/30 text-white rounded-xl px-4 h-10 text-sm font-bold hover:bg-white/25 transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              برداشت موجودی
            </button>
          </div>
        </div>
      </div>

      {/* info strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        {[
          { icon: ShieldCheck, title: "پرداخت امن", desc: "شارژ از طریق درگاه‌های معتبر بانکی" },
          { icon: Gift, title: "هدیه و بازگشت وجه", desc: "مبالغ هدیه و مرجوعی به‌صورت خودکار واریز می‌شود" },
          { icon: Landmark, title: "بدون کارمزد", desc: "شارژ و پرداخت با کیف پول رایگان است" },
        ].map((f) => (
          <div key={f.title} className="bg-card border border-border/60 rounded-xl p-4 flex items-center gap-3">
            <span className="w-10 h-10 rounded-lg bg-digi/10 text-digi grid place-items-center shrink-0">
              <f.icon className="w-5 h-5" />
            </span>
            <span>
              <span className="block text-xs font-bold text-foreground">{f.title}</span>
              <span className="block text-[10px] text-muted-foreground mt-0.5 leading-4">{f.desc}</span>
            </span>
          </div>
        ))}
      </div>

      {/* transactions */}
      <div className="bg-card rounded-xl border border-border/60 overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between">
          <h2 className="font-bold text-sm">تاریخچه تراکنش‌ها</h2>
          <span className="text-[11px] text-muted-foreground">{formatPrice(txs.length)} تراکنش</span>
        </div>
        {loading ? (
          <div className="p-4 space-y-3">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 rounded-lg" />)}
          </div>
        ) : txs.length ? (
          <ul className="divide-y divide-border/60">
            {txs.map((t) => {
              const meta = TX_META[t.type] || TX_META.admin;
              const isCredit = t.amount > 0;
              return (
                <li key={t.id} className="flex items-center gap-3 px-4 sm:px-5 py-3.5 hover:bg-secondary/30 transition-colors">
                  <span className={cn(
                    "w-9 h-9 rounded-full grid place-items-center shrink-0",
                    isCredit ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-digi/10 text-digi"
                  )}>
                    {isCredit ? <ArrowDownLeft className="w-4.5 h-4.5" /> : <ArrowUpRight className="w-4.5 h-4.5" />}
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-bold text-foreground">{meta.label}</p>
                    <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{t.description}</p>
                    <p className="text-[10px] text-muted-foreground/70 mt-0.5">{formatDate(t.createdAt)}</p>
                  </div>
                  <span className={cn("text-sm font-extrabold tnum shrink-0", isCredit ? "text-emerald-600 dark:text-emerald-400" : "text-digi")}>
                    {isCredit ? "+" : "−"}{formatPrice(Math.abs(t.amount))}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-12 text-center text-sm text-muted-foreground">
            هنوز تراکنشی در کیف پول شما ثبت نشده است
          </p>
        )}
      </div>

      {/* ===== topup dialog ===== */}
      {topupOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !submitting && setTopupOpen(false)} />
          <div className="relative bg-card rounded-2xl border border-border w-full max-w-md p-5 sm:p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold text-foreground flex items-center gap-2">
              <Plus className="w-4.5 h-4.5 text-digi" />
              شارژ کیف پول
            </h3>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">مبلغ شارژ (تومان)</label>
              <Input
                dir="ltr"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 9))}
                className="h-11 text-left tnum font-bold"
                placeholder="500000"
              />
              <div className="grid grid-cols-4 gap-2 mt-2.5">
                {presets.map((p) => (
                  <button
                    key={p}
                    onClick={() => setAmount(String(p))}
                    className={cn(
                      "h-9 rounded-lg border text-[11px] font-bold tnum transition-colors",
                      Number(amount) === p ? "border-digi bg-digi/5 text-digi" : "border-border hover:border-digi/40"
                    )}
                  >
                    {formatPrice(p / 1000)}هزار
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="text-xs text-muted-foreground mb-1.5 block">درگاه پرداخت</label>
              <div className="grid grid-cols-3 gap-2">
                {GATEWAYS.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => setGateway(g.id)}
                    className={cn(
                      "rounded-lg border p-2.5 text-center transition-all",
                      gateway === g.id ? "border-digi bg-digi/5" : "border-border hover:border-digi/40"
                    )}
                  >
                    <span
                      className="w-7 h-7 rounded-md grid place-items-center text-white mx-auto mb-1.5"
                      style={{ background: `linear-gradient(135deg, ${g.color}, ${g.colorDark})` }}
                    >
                      <Landmark className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[10px] font-bold">{g.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-lg bg-secondary/50 px-3 py-2.5 text-[11px] text-muted-foreground leading-5">
              مبلغ قابل پرداخت: <b className="text-foreground tnum">{formatPrice(Number(amount) || 0)} تومان</b>
              — پس از پرداخت موفق، مبلغ بلافاصله به کیف پول شما افزوده می‌شود.
            </div>

            <div className="flex gap-2.5">
              <Button variant="outline" className="flex-1" onClick={() => setTopupOpen(false)} disabled={submitting}>
                انصراف
              </Button>
              <Button
                className="flex-1 digi-gradient text-white hover:opacity-90"
                disabled={submitting || !Number(amount) || Number(amount) < 10000}
                onClick={doTopup}
              >
                پرداخت و شارژ
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===== withdraw dialog ===== */}
      {withdrawOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !submitting && setWithdrawOpen(false)} />
          <div className="relative bg-card rounded-2xl border border-border w-full max-w-sm p-5 sm:p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold text-foreground">برداشت از کیف پول</h3>
            <p className="text-[11px] text-muted-foreground leading-5">
              مبلغ برداشت طی ۲۴ ساعت کاری به شماره شبا ثبت‌شده شما واریز می‌شود.
              موجودی فعلی: <b className="text-foreground tnum">{formatPrice(balance)} تومان</b>
            </p>
            <Input
              dir="ltr"
              inputMode="numeric"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value.replace(/\D/g, "").slice(0, 9))}
              className="h-11 text-left tnum font-bold"
              placeholder="مبلغ به تومان"
            />
            <div className="flex gap-2.5">
              <Button variant="outline" className="flex-1" onClick={() => setWithdrawOpen(false)} disabled={submitting}>
                انصراف
              </Button>
              <Button
                className="flex-1"
                disabled={submitting || !Number(withdrawAmount)}
                onClick={doWithdraw}
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : "ثبت درخواست برداشت"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===== صفحه بانک (شبیه‌سازی) — شارژ کیف پول از جریان Payment ===== */}
      {paySession && (
        <PaymentDialog
          gateway={GATEWAYS.find((g) => g.id === paySession.gatewayId) || GATEWAYS[0]}
          amount={paySession.amount}
          authority={paySession.authority}
          onCancel={() => setPaySession(null)}
          onResult={(ok, info) => {
            setPaySession(null);
            load();
            if (ok) {
              toast.success("کیف پول شما با موفقیت شارژ شد", {
                description: info?.message || `${formatPrice(paySession.amount)} تومان افزوده شد`,
              });
            } else {
              toast.error(info?.message || "پرداخت ناموفق بود — شارژ انجام نشد");
            }
          }}
        />
      )}

      {/* success note (visual feedback below card when balance grew) */}
      {balance > 0 && txs[0]?.type === "topup" && (
        <div className="mt-4 flex items-center gap-2 text-[11px] text-muted-foreground">
          <CheckCircle2 className="w-3.5 h-3.5 text-success" />
          آخرین شارژ: {txs[0].description} — {formatDate(txs[0].createdAt)}
        </div>
      )}
    </div>
  );
}
