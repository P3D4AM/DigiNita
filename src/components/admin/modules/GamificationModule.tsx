"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Award, BadgePercent, Coins, Flame, Loader2, Pencil, Plus, Sparkles, Target, Trash2, Trophy, Users, Zap,
} from "lucide-react";
import { useAdmin, adminFetch } from "@/store/useAdmin";
import { useAuth } from "@/store/useApp";
import { fa, formatPrice } from "@/lib/persian";
import { KpiCard, SectionCard, Th, Td, ModuleHeader, EmptyState, TableSkeleton } from "../shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ================================================================
   ماژول مدیریت گیمیفیکیشن — ماموریت‌ها، نشان‌ها، گردونه شانس، کاربران
   ================================================================ */

interface MissionRow {
  id: string; key: string; title: string; description: string; type: string; event: string;
  goal: number; xpReward: number; pointsReward: number; spinReward: number; icon: string;
  active: boolean; sortOrder: number;
}
interface BadgeRow {
  id: string; key: string; title: string; description: string; icon: string; color: string;
  category: string; xpReward: number; pointsReward: number; unlockCount: number;
}
interface PrizeRow {
  id: string; title: string; type: string; value: number; couponCode: string | null;
  color: string; weight: number; active: boolean; sortOrder: number;
}
interface TopUser {
  id: string; name: string; phone: string; xp: number; spins: number; streak: number;
  loyaltyPoints: number; level: number; levelTitle: string; tier: string;
}

const MISSION_EVENTS = [
  { key: "checkin", label: "حضور روزانه" },
  { key: "product_view", label: "مشاهده محصول" },
  { key: "add_to_cart", label: "افزودن به سبد" },
  { key: "review", label: "ثبت دیدگاه" },
  { key: "question", label: "ثبت پرسش" },
  { key: "order", label: "ثبت سفارش" },
  { key: "spin", label: "چرخش گردونه" },
  { key: "compare", label: "مقایسه محصول" },
  { key: "poll_vote", label: "مشارکت در نظرسنجی" },
  { key: "referral", label: "معرفی دوست" },
];

type Tab = "missions" | "badges" | "prizes" | "users";

export function GamificationModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const [tab, setTab] = useState<Tab>("missions");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)("/api/admin/gamification");
      setData(d);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  const act = async (payload: Record<string, unknown>, successMsg: string) => {
    if (!user) return;
    try {
      await adminFetch(user)("/api/admin/gamification", { method: "POST", body: JSON.stringify(payload) });
      toast.success(successMsg);
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[...Array(4)].map((_, i) => <div key={i} className="h-24 rounded-xl bg-secondary/50 animate-pulse" />)}
        </div>
        <TableSkeleton rows={6} cols={5} />
      </div>
    );
  }
  if (!data) return <EmptyState text="داده‌ای برای نمایش نیست" />;

  const { missions, badges, prizes, stats, topUsers, spinLogs } = data;

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="مدیریت گیمیفیکیشن"
        description="ماموریت‌ها، نشان‌ها، گردونه شانس و پاداش‌های کاربران — موتور تعامل فروشگاه"
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="کل XP توزیع‌شده" value={formatPrice(stats.totalXp)} icon={Zap} tone="violet" />
        <KpiCard title="کل امتیاز باشگاه" value={formatPrice(stats.totalPoints)} icon={Coins} tone="green" />
        <KpiCard title="چرخش گردونه" value={`${formatPrice(stats.totalSpins)} بار`} icon={Sparkles} tone="digi" />
        <KpiCard title="حضور امروز" value={`${formatPrice(stats.checkinsToday)} کاربر`} icon={Flame} tone="amber" />
        <KpiCard title="جایزه‌های دریافتی" value={`${formatPrice(stats.totalClaims)} ماموریت`} icon={Target} tone="violet" />
        <KpiCard title="نشان‌های باز شده" value={formatPrice(stats.unlockedBadges)} icon={Award} tone="amber" />
        <KpiCard title="معرفی‌های موفق" value={formatPrice(stats.referralCount)} icon={Users} tone="green" />
        <KpiCard title="ماموریت‌های فعال" value={`${formatPrice(missions.filter((m: MissionRow) => m.active).length)} از ${formatPrice(missions.length)}`} icon={BadgePercent} tone="digi" />
      </div>

      {/* tabs */}
      <div className="flex items-center gap-1.5 border-b border-border overflow-x-auto no-scrollbar">
        {([
          { key: "missions", label: "ماموریت‌ها", icon: Target },
          { key: "badges", label: "نشان‌ها", icon: Award },
          { key: "prizes", label: "گردونه شانس", icon: Sparkles },
          { key: "users", label: "کاربران برتر", icon: Trophy },
        ] as { key: Tab; label: string; icon: any }[]).map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              "flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold border-b-2 -mb-px transition-colors whitespace-nowrap",
              tab === t.key ? "text-digi border-digi" : "text-muted-foreground border-transparent hover:text-foreground"
            )}
          >
            <t.icon className="w-4 h-4" />
            {t.label}
          </button>
        ))}
      </div>

      {/* ===== missions ===== */}
      {tab === "missions" && (
        <SectionCard title="ماموریت‌های فعال و غیرفعال">
          <MissionTable missions={missions} act={act} />
        </SectionCard>
      )}

      {/* ===== badges ===== */}
      {tab === "badges" && (
        <SectionCard title="نشان‌ها (Achievements)">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {badges.map((b: BadgeRow) => (
              <div key={b.id} className="rounded-xl border border-border p-3.5 text-center relative">
                <div
                  className="w-12 h-12 mx-auto rounded-2xl grid place-items-center text-2xl mb-2"
                  style={{ background: `${b.color}1a`, border: `1.5px solid ${b.color}44` }}
                >
                  {b.icon}
                </div>
                <p className="text-xs font-extrabold">{b.title}</p>
                <p className="text-[10px] text-muted-foreground mt-1 leading-4 h-8 overflow-hidden">{b.description}</p>
                <div className="flex items-center justify-center gap-2 mt-2 text-[10px]">
                  <span className="text-violet-600 dark:text-violet-400 font-bold">⚡ {fa(b.xpReward)}</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">✨ {fa(b.pointsReward)}</span>
                  <span className="text-muted-foreground">| {fa(b.unlockCount)} کاربر</span>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground mt-4 text-center leading-5">
            نشان‌ها به‌صورت خودکار با رسیدن کاربران به شرط هر نشان باز می‌شوند. برای اعطای دستی، از تب «کاربران برتر» اقدام کنید.
          </p>
        </SectionCard>
      )}

      {/* ===== prizes ===== */}
      {tab === "prizes" && (
        <SectionCard title="جوایز گردونه شانس">
          <PrizeTable prizes={prizes} act={act} />
        </SectionCard>
      )}

      {/* ===== users ===== */}
      {tab === "users" && (
        <SectionCard title="کاربران برتر">
          <UserTable users={topUsers} badges={badges} act={act} />
        </SectionCard>
      )}

      {/* spin logs */}
      <SectionCard
        title="آخرین جوایز گردونه"
        action={<span className="text-[11px] text-muted-foreground">{formatPrice(spinLogs.length)} رکورد اخیر</span>}
      >
        {spinLogs.length ? (
          <ul className="divide-y divide-border/60">
            {spinLogs.map((s: any) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5 text-xs">
                <span className="w-8 h-8 rounded-lg bg-secondary grid place-items-center">🎡</span>
                <span className="font-bold flex-1 min-w-0 truncate">{s.label}</span>
                <span className="text-muted-foreground">{s.user}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState text="هنوز چرخشی ثبت نشده است" />
        )}
      </SectionCard>
    </div>
  );
}

/* ---------- جدول ماموریت‌ها ---------- */
function MissionTable({ missions, act }: { missions: MissionRow[]; act: (p: any, msg: string) => Promise<void> }) {
  const [editing, setEditing] = useState<MissionRow | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!editing) return;
    setSaving(true);
    await act({ action: "mission-save", mission: editing }, "ماموریت ذخیره شد");
    setSaving(false);
    setEditing(null);
  }

  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-sm">ماموریت‌ها ({formatPrice(missions.length)})</h3>
        <Button
          size="sm"
          className="h-8 text-xs gap-1"
          onClick={() => setEditing({
            id: "", key: "", title: "", description: "", type: "daily", event: "product_view",
            goal: 1, xpReward: 10, pointsReward: 10, spinReward: 0, icon: "🎯", active: true, sortOrder: 99,
          })}
        >
          <Plus className="w-3.5 h-3.5" /> ماموریت جدید
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[760px]">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <Th>ماموریت</Th>
              <Th>نوع</Th>
              <Th>رویداد</Th>
              <Th>هدف</Th>
              <Th>پاداش</Th>
              <Th>وضعیت</Th>
              <Th>عملیات</Th>
            </tr>
          </thead>
          <tbody>
            {missions.map((m) => (
              <tr key={m.id} className="border-b border-border/50 hover:bg-secondary/30">
                <Td>
                  <div className="flex items-center gap-2">
                    <span className="text-lg">{m.icon}</span>
                    <div>
                      <p className="font-bold">{m.title}</p>
                      <p className="text-[10px] text-muted-foreground">{m.description}</p>
                    </div>
                  </div>
                </Td>
                <Td>
                  <span className={cn("text-[10px] font-bold rounded-full px-2 py-0.5", m.type === "daily" ? "bg-amber-500/10 text-amber-600 dark:text-amber-400" : "bg-violet-500/10 text-violet-600 dark:text-violet-400")}>
                    {m.type === "daily" ? "روزانه" : "هفتگی"}
                  </span>
                </Td>
                <Td className="text-muted-foreground">{MISSION_EVENTS.find((e) => e.key === m.event)?.label || m.event}</Td>
                <Td className="tnum">{fa(m.goal)}×</Td>
                <Td>
                  <div className="flex items-center gap-1 text-[10px] font-bold">
                    <span className="text-violet-600 dark:text-violet-400">⚡{fa(m.xpReward)}</span>
                    <span className="text-emerald-600 dark:text-emerald-400">✨{fa(m.pointsReward)}</span>
                    {m.spinReward > 0 && <span className="text-rose-500">🎡{fa(m.spinReward)}</span>}
                  </div>
                </Td>
                <Td>
                  <button
                    onClick={() => act({ action: "mission-toggle", id: m.id }, m.active ? "ماموریت غیرفعال شد" : "ماموریت فعال شد")}
                    className={cn(
                      "text-[10px] font-bold rounded-full px-2.5 py-1 transition-colors",
                      m.active ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-secondary text-muted-foreground"
                    )}
                  >
                    {m.active ? "فعال" : "غیرفعال"}
                  </button>
                </Td>
                <Td>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setEditing(m)} className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground" title="ویرایش">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => { if (confirm(`ماموریت «${m.title}» حذف شود؟`)) act({ action: "mission-delete", id: m.id }, "ماموریت حذف شد"); }}
                      className="p-1.5 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* editor dialog */}
      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setEditing(null)} />
          <div className="relative w-full max-w-lg bg-card border border-border rounded-2xl shadow-2xl p-5 space-y-3.5 max-h-[90vh] overflow-y-auto admin-scroll">
            <h3 className="font-extrabold text-sm">{editing.id ? "ویرایش ماموریت" : "ماموریت جدید"}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">عنوان</Label>
                <Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">کلید یکتا (لاتین)</Label>
                <Input dir="ltr" value={editing.key} onChange={(e) => setEditing({ ...editing, key: e.target.value })} className="h-9 text-xs" disabled={!!editing.id} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">توضیح</Label>
              <Input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className="h-9 text-xs" />
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">نوع دوره</Label>
                <select
                  value={editing.type}
                  onChange={(e) => setEditing({ ...editing, type: e.target.value })}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
                >
                  <option value="daily">روزانه</option>
                  <option value="weekly">هفتگی</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">رویداد</Label>
                <select
                  value={editing.event}
                  onChange={(e) => setEditing({ ...editing, event: e.target.value })}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
                >
                  {MISSION_EVENTS.map((ev) => <option key={ev.key} value={ev.key}>{ev.label}</option>)}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">هدف (تعداد)</Label>
                <Input type="number" min={1} value={editing.goal} onChange={(e) => setEditing({ ...editing, goal: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
            </div>
            <div className="grid grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">آیکون</Label>
                <Input value={editing.icon} onChange={(e) => setEditing({ ...editing, icon: e.target.value })} className="h-9 text-xs text-center" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">XP</Label>
                <Input type="number" value={editing.xpReward} onChange={(e) => setEditing({ ...editing, xpReward: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">امتیاز</Label>
                <Input type="number" value={editing.pointsReward} onChange={(e) => setEditing({ ...editing, pointsReward: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">شانس گردونه</Label>
                <Input type="number" value={editing.spinReward} onChange={(e) => setEditing({ ...editing, spinReward: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Button onClick={save} disabled={saving} className="h-9 text-xs flex-1 gap-1.5">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                ذخیره
              </Button>
              <Button variant="outline" onClick={() => setEditing(null)} className="h-9 text-xs">انصراف</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- جدول جوایز گردونه ---------- */
function PrizeTable({ prizes, act }: { prizes: PrizeRow[]; act: (p: any, msg: string) => Promise<void> }) {
  const [editing, setEditing] = useState<PrizeRow | null>(null);
  const [saving, setSaving] = useState(false);
  const totalWeight = prizes.filter((p) => p.active).reduce((s, p) => s + p.weight, 0);

  async function save() {
    if (!editing) return;
    setSaving(true);
    await act({ action: "prize-save", prize: editing }, "جایزه ذخیره شد");
    setSaving(false);
    setEditing(null);
  }

  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-sm">
          جوایز گردونه شانس
          <span className="text-[11px] font-normal text-muted-foreground ms-2">مجموع وزن فعال: {formatPrice(totalWeight)}</span>
        </h3>
        <Button
          size="sm"
          className="h-8 text-xs gap-1"
          onClick={() => setEditing({ id: "", title: "", type: "points", value: 100, couponCode: "", color: "#ef4056", weight: 10, active: true, sortOrder: 99 })}
        >
          <Plus className="w-3.5 h-3.5" /> جایزه جدید
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[680px]">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <Th>جایزه</Th>
              <Th>نوع</Th>
              <Th>مقدار</Th>
              <Th>احتمال</Th>
              <Th>وضعیت</Th>
              <Th>عملیات</Th>
            </tr>
          </thead>
          <tbody>
            {prizes.map((p) => (
              <tr key={p.id} className="border-b border-border/50 hover:bg-secondary/30">
                <Td>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full shrink-0" style={{ background: p.color }} />
                    <span className="font-bold">{p.title}</span>
                  </div>
                </Td>
                <Td className="text-muted-foreground">
                  {p.type === "points" ? "امتیاز" : p.type === "xp" ? "XP" : p.type === "coupon" ? `کد ${p.couponCode || "—"}` : "بدون جایزه"}
                </Td>
                <Td className="tnum">{formatPrice(p.value)}</Td>
                <Td>
                  <span className="tnum font-bold text-foreground">
                    {totalWeight ? fa(Math.round((p.weight / totalWeight) * 100)) : "۰"}٪
                  </span>
                </Td>
                <Td>
                  <button
                    onClick={() => act({ action: "prize-toggle", id: p.id }, p.active ? "جایزه غیرفعال شد" : "جایزه فعال شد")}
                    className={cn(
                      "text-[10px] font-bold rounded-full px-2.5 py-1 transition-colors",
                      p.active ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-secondary text-muted-foreground"
                    )}
                  >
                    {p.active ? "فعال" : "غیرفعال"}
                  </button>
                </Td>
                <Td>
                  <div className="flex items-center gap-1">
                    <button onClick={() => setEditing(p)} className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-foreground" title="ویرایش">
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => { if (confirm(`جایزه «${p.title}» حذف شود؟`)) act({ action: "prize-delete", id: p.id }, "جایزه حذف شد"); }}
                      className="p-1.5 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi"
                      title="حذف"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setEditing(null)} />
          <div className="relative w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl p-5 space-y-3.5">
            <h3 className="font-extrabold text-sm">{editing.id ? "ویرایش جایزه" : "جایزه جدید"}</h3>
            <div className="space-y-1.5">
              <Label className="text-xs">عنوان</Label>
              <Input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className="h-9 text-xs" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">نوع</Label>
                <select
                  value={editing.type}
                  onChange={(e) => setEditing({ ...editing, type: e.target.value })}
                  className="w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
                >
                  <option value="points">امتیاز باشگاه</option>
                  <option value="xp">XP تجربه</option>
                  <option value="coupon">کد تخفیف</option>
                  <option value="none">بدون جایزه</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">مقدار</Label>
                <Input type="number" value={editing.value} onChange={(e) => setEditing({ ...editing, value: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
            </div>
            {editing.type === "coupon" && (
              <div className="space-y-1.5">
                <Label className="text-xs">کد تخفیف (باید از قبل تعریف شده باشد)</Label>
                <Input dir="ltr" value={editing.couponCode || ""} onChange={(e) => setEditing({ ...editing, couponCode: e.target.value.toUpperCase() })} className="h-9 text-xs" />
              </div>
            )}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">وزن احتمال</Label>
                <Input type="number" min={1} value={editing.weight} onChange={(e) => setEditing({ ...editing, weight: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">رنگ</Label>
                <Input type="color" value={editing.color} onChange={(e) => setEditing({ ...editing, color: e.target.value })} className="h-9 p-1" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">ترتیب</Label>
                <Input type="number" value={editing.sortOrder} onChange={(e) => setEditing({ ...editing, sortOrder: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Button onClick={save} disabled={saving} className="h-9 text-xs flex-1 gap-1.5">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                ذخیره
              </Button>
              <Button variant="outline" onClick={() => setEditing(null)} className="h-9 text-xs">انصراف</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- کاربران برتر + تنظیم دستی ---------- */
function UserTable({ users, badges, act }: { users: TopUser[]; badges: BadgeRow[]; act: (p: any, msg: string) => Promise<void> }) {
  const [target, setTarget] = useState<TopUser | null>(null);
  const [form, setForm] = useState({ xp: 0, points: 0, spins: 0, badgeId: "" });
  const [saving, setSaving] = useState(false);

  async function apply() {
    if (!target) return;
    setSaving(true);
    if (form.badgeId) {
      await act({ action: "badge-grant", badgeId: form.badgeId, userId: target.id }, "نشان اعطا شد");
    }
    if (form.xp || form.points || form.spins) {
      await act({ action: "user-adjust", userId: target.id, xp: form.xp, points: form.points, spins: form.spins }, "پاداش‌ها اعمال شد");
    }
    setSaving(false);
    setTarget(null);
    setForm({ xp: 0, points: 0, spins: 0, badgeId: "" });
  }

  return (
    <>
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-bold text-sm">کاربران برتر بر اساس XP</h3>
        <span className="text-[11px] text-muted-foreground">{formatPrice(users.length)} کاربر</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs min-w-[720px]">
          <thead>
            <tr className="border-b border-border text-muted-foreground">
              <Th>#</Th>
              <Th>کاربر</Th>
              <Th>سطح</Th>
              <Th>XP</Th>
              <Th>امتیاز باشگاه</Th>
              <Th>سطح VIP</Th>
              <Th>شانس</Th>
              <Th>عملیات</Th>
            </tr>
          </thead>
          <tbody>
            {users.map((u, i) => (
              <tr key={u.id} className="border-b border-border/50 hover:bg-secondary/30">
                <Td className="tnum">{fa(i + 1)}</Td>
                <Td>
                  <p className="font-bold">{u.name}</p>
                  <p className="text-[10px] text-muted-foreground" dir="ltr">{u.phone}</p>
                </Td>
                <Td>
                  <span className="text-[10px] font-bold text-violet-600 dark:text-violet-400">
                    {fa(u.level)} — {u.levelTitle}
                  </span>
                </Td>
                <Td className="tnum font-bold">{formatPrice(u.xp)}</Td>
                <Td className="tnum">{formatPrice(u.loyaltyPoints)}</Td>
                <Td className="text-muted-foreground">{u.tier}</Td>
                <Td className="tnum">🎡 {fa(u.spins)}</Td>
                <Td>
                  <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={() => setTarget(u)}>
                    پاداش دستی
                  </Button>
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {target && (
        <div className="fixed inset-0 z-50 grid place-items-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => setTarget(null)} />
          <div className="relative w-full max-w-md bg-card border border-border rounded-2xl shadow-2xl p-5 space-y-3.5">
            <h3 className="font-extrabold text-sm">پاداش دستی برای {target.name}</h3>
            <p className="text-[11px] text-muted-foreground leading-5">
              فعلی: {formatPrice(target.xp)} XP • {formatPrice(target.loyaltyPoints)} امتیاز • {fa(target.spins)} شانس گردونه
            </p>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">+XP</Label>
                <Input type="number" value={form.xp} onChange={(e) => setForm({ ...form, xp: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">+امتیاز</Label>
                <Input type="number" value={form.points} onChange={(e) => setForm({ ...form, points: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">+شانس گردونه</Label>
                <Input type="number" value={form.spins} onChange={(e) => setForm({ ...form, spins: Number(e.target.value) })} className="h-9 text-xs" dir="ltr" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">اعطای نشان (اختیاری)</Label>
              <select
                value={form.badgeId}
                onChange={(e) => setForm({ ...form, badgeId: e.target.value })}
                className="w-full h-9 rounded-lg border border-border bg-background px-2 text-xs"
              >
                <option value="">— انتخاب کنید —</option>
                {badges.map((b) => (
                  <option key={b.id} value={b.id}>{b.icon} {b.title}</option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Button onClick={apply} disabled={saving} className="h-9 text-xs flex-1 gap-1.5">
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                اعمال
              </Button>
              <Button variant="outline" onClick={() => setTarget(null)} className="h-9 text-xs">انصراف</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
