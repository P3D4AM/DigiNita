"use client";

import { useCallback, useEffect, useState } from "react";
import { Award, Crown, Gift, Loader2, Minus, Plus, Sparkles, TrendingUp } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatPrice, timeAgo } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  EmptyState, KpiCard, ModuleHeader, SectionCard, TableSkeleton, Th, Td,
} from "@/components/admin/shared";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface LoyaltyStats {
  totalPoints: number;
  pointsValue: number;
  earned: number;
  redeemed: number;
  members: number;
  activeMembers: number;
}

interface LoyaltyRules {
  spendPerPoint: number;
  pointValue: number;
  maxRedeemPercent: number;
  minRedeemPoints: number;
}

interface TierRow {
  id: string;
  name: string;
  min: number;
  multiplier: number;
  color: string;
  benefits: string[];
  count?: number;
}

interface LoyaltyUserRow {
  id: string;
  name: string;
  phone: string;
  loyaltyPoints: number;
}

interface LoyaltyTxRow {
  id: string;
  points: number;
  type: string;
  description: string;
  createdAt: string;
  user: { id: string; name: string; phone: string } | null;
}

/** Loyalty club module — tiers, rules editor, points adjustment, history */
export function LoyaltyModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [stats, setStats] = useState<LoyaltyStats | null>(null);
  const [rules, setRules] = useState<LoyaltyRules | null>(null);
  const [tiers, setTiers] = useState<TierRow[]>([]);
  const [users, setUsers] = useState<LoyaltyUserRow[]>([]);
  const [transactions, setTransactions] = useState<LoyaltyTxRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingRules, setSavingRules] = useState(false);

  // adjust dialog
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [target, setTarget] = useState<LoyaltyUserRow | null>(null);
  const [direction, setDirection] = useState<"credit" | "debit">("credit");
  const [points, setPoints] = useState("");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/loyalty`);
      setStats(d.stats);
      setRules(d.rules);
      setTiers(d.tiers.map((t: TierRow) => ({
        ...t,
        count: (d.tierDistribution || []).find((x: TierRow) => x.id === t.id)?.count ?? 0,
      })));
      setUsers(d.users);
      setTransactions(d.transactions);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  async function saveRules() {
    if (!user || !rules) return;
    setSavingRules(true);
    try {
      const d = await adminFetch(user)(`/api/admin/loyalty`, {
        method: "PUT",
        body: JSON.stringify(rules),
      });
      setRules(d.rules);
      toast.success("قواعد باشگاه مشتریان ذخیره شد");
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSavingRules(false);
    }
  }

  function openAdjust(u: LoyaltyUserRow, dir: "credit" | "debit") {
    setTarget(u);
    setDirection(dir);
    setPoints("");
    setDesc("");
    setAdjustOpen(true);
  }

  async function submitAdjust() {
    if (!user || !target) return;
    const pts = Number(points);
    if (!pts || pts <= 0) {
      toast.error("تعداد امتیاز معتبر وارد کنید");
      return;
    }
    setSaving(true);
    try {
      await adminFetch(user)(`/api/admin/loyalty`, {
        method: "POST",
        body: JSON.stringify({ userId: target.id, points: pts, direction, description: desc || undefined }),
      });
      toast.success(`${direction === "credit" ? "افزایش" : "کسر"} امتیاز انجام شد`, {
        description: `${target.name} — ${fa(pts)} امتیاز`,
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

  const maxTierCount = Math.max(1, ...tiers.map((t) => t.count || 0));

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="باشگاه مشتریان"
        description="سطوح، قواعد کسب و خرج امتیاز و مدیریت امتیاز کاربران"
      />

      {loading && !stats ? (
        <TableSkeleton rows={2} cols={4} />
      ) : stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <KpiCard title="مجموع امتیاز در گردش" value={`${fa(stats.totalPoints)} امتیاز`} icon={Sparkles} tone="violet" hint={`ارزش: ${formatPrice(stats.pointsValue)} تومان`} />
          <KpiCard title="امتیاز کسب‌شده" value={fa(stats.earned)} icon={TrendingUp} tone="green" hint="از ابتدا" />
          <KpiCard title="امتیاز خرج‌شده" value={fa(stats.redeemed)} icon={Gift} tone="amber" hint="تبدیل به تخفیف" />
          <KpiCard title="اعضای فعال" value={`${fa(stats.activeMembers)} از ${fa(stats.members)}`} icon={Crown} tone="digi" hint="دارای امتیاز مثبت" />
        </div>
      ) : null}

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        {/* tiers + rules */}
        <div className="space-y-5">
          <SectionCard title="سطوح باشگاه">
            <div className="space-y-3">
              {tiers.map((t) => (
                <div key={t.id} className="rounded-xl border border-border/60 p-3">
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="flex items-center gap-2 text-sm font-bold">
                      <span className="w-3 h-3 rounded-full" style={{ background: t.color }} />
                      {t.name}
                      <span className="text-[10px] font-normal text-muted-foreground tnum">
                        (از {fa(t.min)} امتیاز · ضریب {fa(t.multiplier)}×)
                      </span>
                    </span>
                    <span className="text-[11px] font-bold tnum text-muted-foreground">{fa(t.count || 0)} نفر</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{ width: `${Math.max(4, ((t.count || 0) / maxTierCount) * 100)}%`, background: t.color }}
                    />
                  </div>
                  <ul className="mt-2 space-y-1">
                    {t.benefits.map((b, i) => (
                      <li key={i} className="text-[10px] text-muted-foreground flex items-start gap-1.5">
                        <span className="w-1 h-1 rounded-full bg-muted-foreground/60 mt-1.5 shrink-0" />
                        {b}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </SectionCard>

          {rules && (
            <SectionCard
              title="قواعد باشگاه"
              action={
                <Button size="sm" className="h-8" disabled={savingRules} onClick={saveRules}>
                  {savingRules ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "ذخیره"}
                </Button>
              }
            >
              <div className="space-y-3">
                <div>
                  <Label className="text-xs mb-1.5">هر چند تومان خرید = ۱ امتیاز</Label>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={rules.spendPerPoint}
                    onChange={(e) => setRules({ ...rules, spendPerPoint: Number(e.target.value.replace(/\D/g, "")) || 0 })}
                    className="h-9 text-left tnum"
                  />
                </div>
                <div>
                  <Label className="text-xs mb-1.5">ارزش هر امتیاز (تومان)</Label>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={rules.pointValue}
                    onChange={(e) => setRules({ ...rules, pointValue: Number(e.target.value.replace(/\D/g, "")) || 0 })}
                    className="h-9 text-left tnum"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-xs mb-1.5">حداکثر درصد قابل پرداخت</Label>
                    <Input
                      dir="ltr"
                      inputMode="numeric"
                      value={rules.maxRedeemPercent}
                      onChange={(e) => setRules({ ...rules, maxRedeemPercent: Number(e.target.value.replace(/\D/g, "")) || 0 })}
                      className="h-9 text-left tnum"
                    />
                  </div>
                  <div>
                    <Label className="text-xs mb-1.5">حداقل امتیاز خرج</Label>
                    <Input
                      dir="ltr"
                      inputMode="numeric"
                      value={rules.minRedeemPoints}
                      onChange={(e) => setRules({ ...rules, minRedeemPoints: Number(e.target.value.replace(/\D/g, "")) || 0 })}
                      className="h-9 text-left tnum"
                    />
                  </div>
                </div>
                <p className="text-[10px] text-muted-foreground leading-5 rounded-lg bg-secondary/50 px-3 py-2">
                  نمونه: با قواعد فعلی، خرید ۱ میلیون تومانی ≈ <b className="text-foreground tnum">{fa(Math.floor(1000000 / rules.spendPerPoint))}</b> امتیاز می‌سازد که معادل <b className="text-foreground tnum">{formatPrice(Math.floor(1000000 / rules.spendPerPoint) * rules.pointValue)}</b> تومان تخفیف است.
                </p>
              </div>
            </SectionCard>
          )}
        </div>

        {/* users + transactions */}
        <div className="space-y-5 lg:col-span-2">
          <SectionCard title="امتیاز کاربران" bodyClassName="p-0">
            <div className="max-h-72 overflow-y-auto custom-scroll divide-y divide-border/60">
              {users.map((u) => (
                <div key={u.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-secondary/30 transition-colors">
                  <Award className="w-4 h-4 text-amber-500 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold truncate">{u.name}</p>
                    <p className="text-[11px] text-muted-foreground tnum" dir="ltr">{fa(u.phone)}</p>
                  </div>
                  <span className="text-sm font-extrabold tnum text-amber-600 dark:text-amber-400">{fa(u.loyaltyPoints)}</span>
                  <div className="flex gap-1">
                    <button
                      onClick={() => openAdjust(u, "credit")}
                      title="افزایش امتیاز"
                      className="w-7 h-7 rounded-md grid place-items-center bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => openAdjust(u, "debit")}
                      title="کسر امتیاز"
                      className="w-7 h-7 rounded-md grid place-items-center bg-digi/10 text-digi hover:bg-digi/20 transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>

          <SectionCard title="تاریخچه امتیازها" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px]">
                <thead className="border-b border-border bg-secondary/30">
                  <tr>
                    <Th>کاربر</Th>
                    <Th>امتیاز</Th>
                    <Th>توضیح</Th>
                    <Th>زمان</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {loading ? (
                    <tr><td colSpan={4} className="p-6"><Loader2 className="w-5 h-5 animate-spin mx-auto text-muted-foreground" /></td></tr>
                  ) : transactions.length === 0 ? (
                    <tr><td colSpan={4}><EmptyState text="تراکنش امتیازی ثبت نشده است" /></td></tr>
                  ) : transactions.map((t) => {
                    const positive = t.points > 0;
                    return (
                      <tr key={t.id} className="hover:bg-secondary/20 transition-colors">
                        <Td className="font-bold">{t.user?.name || "—"}</Td>
                        <Td className={cn("font-extrabold tnum", positive ? "text-emerald-600 dark:text-emerald-400" : "text-digi")}>
                          {positive ? "+" : "−"}{fa(Math.abs(t.points))}
                        </Td>
                        <Td className="max-w-52 truncate text-muted-foreground text-xs">{t.description}</Td>
                        <Td className="text-xs text-muted-foreground whitespace-nowrap">{timeAgo(t.createdAt)}</Td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </SectionCard>
        </div>
      </div>

      {/* ===== adjust dialog ===== */}
      {adjustOpen && target && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !saving && setAdjustOpen(false)} />
          <div className="relative bg-card rounded-2xl border border-border w-full max-w-sm p-5 space-y-4 shadow-2xl">
            <h3 className="font-bold flex items-center gap-2">
              <Award className="w-4.5 h-4.5 text-amber-500" />
              {direction === "credit" ? "افزایش امتیاز" : "کسر امتیاز"}
            </h3>
            <div className="rounded-lg bg-secondary/50 px-3 py-2.5 text-xs leading-5">
              کاربر: <b className="text-foreground">{target.name}</b>
              <span className="mx-2 text-muted-foreground">|</span>
              امتیاز فعلی: <b className="text-foreground tnum">{fa(target.loyaltyPoints)}</b>
            </div>
            <div>
              <Label className="text-xs mb-1.5">تعداد امتیاز</Label>
              <Input
                dir="ltr"
                inputMode="numeric"
                value={points}
                onChange={(e) => setPoints(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="h-10 text-left tnum font-bold"
                placeholder="100"
              />
            </div>
            <div>
              <Label className="text-xs mb-1.5">توضیح (اختیاری)</Label>
              <Textarea
                value={desc}
                onChange={(e) => setDesc(e.target.value.slice(0, 200))}
                className="text-xs min-h-16"
                placeholder="مثلاً: امتیاز کمپین خرید زمستانه"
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
              <Button className="flex-1" disabled={saving || !Number(points)} onClick={submitAdjust}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "ثبت تغییر"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
