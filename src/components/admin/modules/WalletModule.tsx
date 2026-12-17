"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Loader2, Plus, Wallet as WalletIcon } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatPrice, timeAgo } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  EmptyState, KpiCard, ModuleHeader, SectionCard, TableSkeleton, Th, Td,
} from "@/components/admin/shared";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface WalletStats {
  totalBalance: number;
  totalTopup: number;
  totalPurchase: number;
  todayTopup: number;
  activeWallets: number;
  totalUsers: number;
  txCount: number;
}

interface WalletUserRow {
  id: string;
  name: string;
  phone: string;
  walletBalance: number;
}

interface WalletTxRow {
  id: string;
  amount: number;
  type: string;
  typeLabel: string;
  description: string;
  createdAt: string;
  user: { id: string; name: string; phone: string } | null;
}

const TYPE_FILTERS: { id: string; label: string }[] = [
  { id: "all", label: "همه" },
  { id: "topup", label: "شارژ" },
  { id: "purchase", label: "خرید" },
  { id: "refund", label: "بازگشت وجه" },
  { id: "gift", label: "هدیه" },
  { id: "withdraw", label: "برداشت" },
  { id: "admin", label: "تنظیم مدیر" },
];

/** Wallet management module — balances overview, adjust credit/debit, transaction log */
export function WalletModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [stats, setStats] = useState<WalletStats | null>(null);
  const [users, setUsers] = useState<WalletUserRow[]>([]);
  const [transactions, setTransactions] = useState<WalletTxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [type, setType] = useState("all");

  // adjust dialog
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [target, setTarget] = useState<WalletUserRow | null>(null);
  const [direction, setDirection] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/wallet?type=${type}`);
      setStats(d.stats);
      setUsers(d.users);
      setTransactions(d.transactions);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, type]);

  useEffect(() => { load(); }, [load, tick]);

  function openAdjust(u: WalletUserRow, dir: "credit" | "debit") {
    setTarget(u);
    setDirection(dir);
    setAmount("");
    setDesc("");
    setAdjustOpen(true);
  }

  async function submitAdjust() {
    if (!user || !target) return;
    const amt = Number(amount);
    if (!amt || amt <= 0) {
      toast.error("مبلغ معتبر وارد کنید");
      return;
    }
    setSaving(true);
    try {
      await adminFetch(user)(`/api/admin/wallet`, {
        method: "POST",
        body: JSON.stringify({ userId: target.id, amount: amt, direction, description: desc || undefined }),
      });
      toast.success(`${direction === "credit" ? "افزایش" : "کسر"} موجودی انجام شد`, {
        description: `${target.name} — ${formatPrice(amt)} تومان`,
      });
      setAdjustOpen(false);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="مدیریت کیف پول"
        description="نمای کلی موجودی‌ها، تراکنش‌ها و تغییر مانده حساب کاربران"
      />

      {loading && !stats ? (
        <TableSkeleton rows={2} cols={4} />
      ) : stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <KpiCard title="موجودی کل کیف پول‌ها" value={`${formatPrice(stats.totalBalance)} ت`} icon={WalletIcon} tone="digi" hint="مجموع مانده همه کاربران" />
          <KpiCard title="شارژ امروز" value={`${formatPrice(stats.todayTopup)} ت`} icon={Plus} tone="green" hint={`مجموع شارژ: ${formatPrice(stats.totalTopup)}`} />
          <KpiCard title="پرداخت با کیف پول" value={`${formatPrice(stats.totalPurchase)} ت`} icon={ArrowUpRight} tone="violet" hint="خرید پرداخت‌شده از کیف پول" />
          <KpiCard title="کیف پول فعال" value={`${fa(stats.activeWallets)} از ${fa(stats.totalUsers)}`} icon={ArrowDownLeft} tone="amber" hint="کاربران با موجودی مثبت" />
        </div>
      ) : null}

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        {/* users balances */}
        <SectionCard title="مانده حساب کاربران" className="lg:col-span-1" bodyClassName="p-0">
          <div className="max-h-96 overflow-y-auto custom-scroll divide-y divide-border/60">
            {users.map((u) => (
              <div key={u.id} className="flex items-center gap-3 px-4 py-3 hover:bg-secondary/30 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold truncate">{u.name}</p>
                  <p className="text-[11px] text-muted-foreground tnum" dir="ltr">{fa(u.phone)}</p>
                </div>
                <span className={cn("text-sm font-extrabold tnum whitespace-nowrap", u.walletBalance > 0 ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>
                  {formatPrice(u.walletBalance)}
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => openAdjust(u, "credit")}
                    title="افزایش موجودی"
                    className="w-7 h-7 rounded-md grid place-items-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => openAdjust(u, "debit")}
                    title="کسر موجودی"
                    className="w-7 h-7 rounded-md grid place-items-center bg-digi/10 text-digi hover:bg-digi/20 transition-colors"
                  >
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>

        {/* transactions */}
        <SectionCard
          title="تراکنش‌های کیف پول"
          className="lg:col-span-2"
          bodyClassName="p-0"
          action={
            <div className="flex flex-wrap gap-1.5">
              {TYPE_FILTERS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setType(t.id)}
                  className={cn(
                    "px-2.5 h-7 rounded-full border text-[11px] font-bold transition-colors",
                    type === t.id ? "bg-digi text-white border-digi" : "border-border hover:border-digi/40"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px]">
              <thead className="border-b border-border bg-secondary/30">
                <tr>
                  <Th>کاربر</Th>
                  <Th>نوع</Th>
                  <Th>مبلغ</Th>
                  <Th>توضیح</Th>
                  <Th>زمان</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loading ? (
                  <tr><td colSpan={5} className="p-6"><Loader2 className="w-5 h-5 animate-spin mx-auto text-muted-foreground" /></td></tr>
                ) : transactions.length === 0 ? (
                  <tr><td colSpan={5}><EmptyState text="تراکنشی ثبت نشده است" /></td></tr>
                ) : transactions.map((t) => {
                  const credit = t.amount > 0;
                  return (
                    <tr key={t.id} className="hover:bg-secondary/20 transition-colors">
                      <Td className="font-bold">{t.user?.name || "—"}</Td>
                      <Td>
                        <span className={cn(
                          "px-2 py-0.5 rounded-md border text-[11px] font-bold",
                          credit
                            ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                            : "bg-digi/10 text-digi border-digi/20"
                        )}>
                          {t.typeLabel}
                        </span>
                      </Td>
                      <Td className={cn("font-extrabold tnum", credit ? "text-emerald-600 dark:text-emerald-400" : "text-digi")}>
                        {credit ? "+" : "−"}{formatPrice(Math.abs(t.amount))}
                      </Td>
                      <Td className="max-w-48 truncate text-muted-foreground text-xs">{t.description}</Td>
                      <Td className="text-xs text-muted-foreground whitespace-nowrap">{timeAgo(t.createdAt)}</Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      {/* ===== adjust dialog ===== */}
      {adjustOpen && target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !saving && setAdjustOpen(false)} />
          <div className="relative bg-card rounded-2xl border border-border w-full max-w-sm p-5 space-y-4 shadow-2xl">
            <h3 className="font-bold flex items-center gap-2">
              <WalletIcon className="w-4.5 h-4.5 text-digi" />
              {direction === "credit" ? "افزایش موجودی" : "کسر موجودی"}
            </h3>
            <div className="rounded-lg bg-secondary/50 px-3 py-2.5 text-xs leading-5">
              کاربر: <b className="text-foreground">{target.name}</b>
              <span className="mx-2 text-muted-foreground">|</span>
              موجودی فعلی: <b className="text-foreground tnum">{formatPrice(target.walletBalance)} تومان</b>
            </div>
            <div>
              <Label className="text-xs mb-1.5">مبلغ (تومان)</Label>
              <Input
                dir="ltr"
                inputMode="numeric"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/\D/g, "").slice(0, 10))}
                className="h-10 text-left tnum font-bold"
                placeholder="500000"
              />
            </div>
            <div>
              <Label className="text-xs mb-1.5">توضیح (اختیاری)</Label>
              <Textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value.slice(0, 200))}
                className="text-xs min-h-16"
                placeholder="مثلاً: جبران مرجوعی سفارش ۱۲۳"
              />
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className={cn("flex-1 h-9", direction === "debit" && "border-digi text-digi")}
                onClick={() => setDirection("debit")}
              >
                کسر
              </Button>
              <Button
                variant="outline"
                className={cn("flex-1 h-9", direction === "credit" && "border-emerald-500 text-emerald-600 dark:text-emerald-400")}
                onClick={() => setDirection("credit")}
              >
                افزایش
              </Button>
            </div>
            <div className="flex gap-2.5">
              <Button variant="outline" className="flex-1" onClick={() => setAdjustOpen(false)} disabled={saving}>
                انصراف
              </Button>
              <Button className="flex-1" disabled={saving || !Number(amount)} onClick={submitAdjust}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "ثبت تغییر"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
