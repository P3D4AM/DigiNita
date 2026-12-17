"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award, Check, CheckCircle2, Crown, Flame, Gift, Loader2, Lock, Medal, RefreshCw, Target, Trophy, Zap,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { gamifyCheckIn, gamifyClaim, useGamify } from "@/store/useGamify";
import { formatPrice, fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { SpinWheel } from "./SpinWheel";

/* ================================================================
   مرکز گیمیفیکیشن دیجی‌استور — سطح و XP، حضور روزانه،
   ماموریت‌ها، نشان‌ها، گردونه شانس و جدول قهرمانان
   ================================================================ */

const BADGE_CATEGORIES: { key: string; label: string }[] = [
  { key: "all", label: "همه" },
  { key: "shopping", label: "خرید" },
  { key: "social", label: "اجتماعی" },
  { key: "engagement", label: "تعامل" },
  { key: "special", label: "ویژه" },
];

type Tab = "overview" | "missions" | "badges" | "leaderboard";

export function GamificationHub() {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const navigate = useApp((s) => s.navigate);
  const profile = useGamify((s) => s.profile);
  const loading = useGamify((s) => s.loading);
  const fetchProfile = useGamify((s) => s.fetchProfile);
  const tick = useGamify((s) => s.tick);
  const [tab, setTab] = useState<Tab>("overview");
  const [checkBusy, setCheckBusy] = useState(false);
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimError, setClaimError] = useState("");
  const [wheelOpen, setWheelOpen] = useState(false);
  const [badgeCat, setBadgeCat] = useState("all");

  useEffect(() => {
    if (user?.id) fetchProfile(user.id);
  }, [user?.id, tick, fetchProfile]);

  if (!user) {
    return (
      <div className="bg-card rounded-xl py-20 text-center">
        <Trophy className="w-14 h-14 text-muted-foreground/40 mx-auto mb-4" />
        <h3 className="font-bold text-foreground mb-2">برای ورود به دنیای بازی دیجی‌استور وارد شوید</h3>
        <p className="text-sm text-muted-foreground mb-5">ماموریت‌ها، نشان‌ها، گردونه شانس و جایزه‌های روزانه منتظر شماست!</p>
        <Button onClick={() => setAuthOpen(true)} className="digi-gradient text-white hover:opacity-90">
          ورود | ثبت‌نام
        </Button>
      </div>
    );
  }

  if (loading && !profile) {
    return (
      <div className="max-w-5xl mx-auto space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
          <Skeleton className="h-56 rounded-2xl" />
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }
  if (!profile) return null;

  const { level, streak, missions, badges, spins, points, spinCount, referral, leaderboard, checkinRewards } = profile;
  const daily = missions.filter((m) => m.type === "daily");
  const weekly = missions.filter((m) => m.type === "weekly");
  const claimable = missions.filter((m) => m.progress >= m.goal && !m.claimed).length;
  const unlockedBadges = badges.filter((b) => b.unlocked).length;

  async function handleCheckIn() {
    setCheckBusy(true);
    setClaimError("");
    try {
      await gamifyCheckIn();
    } catch (e: any) {
      setClaimError(e.message);
    } finally {
      setCheckBusy(false);
    }
  }

  async function handleClaim(missionId: string) {
    setClaimingId(missionId);
    setClaimError("");
    try {
      await gamifyClaim(missionId);
    } catch (e: any) {
      setClaimError(e.message);
    } finally {
      setClaimingId(null);
    }
  }

  return (
    <div className="max-w-5xl mx-auto">
      {/* header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Trophy className="w-5 h-5 text-digi" />
            مرکز گیمیفیکیشن دیجی‌استور
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            بازی کنید، XP جمع کنید، نشان بگیرید و جایزه برنده شوید!
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => fetchProfile(user.id)}>
            <RefreshCw className="w-3.5 h-3.5" /> به‌روزرسانی
          </Button>
          <Button size="sm" className="gap-1.5 text-xs" onClick={() => navigate({ type: "loyalty" })}>
            <Award className="w-3.5 h-3.5" /> باشگاه مشتریان
          </Button>
        </div>
      </div>

      {claimError && (
        <p className="mb-4 text-xs text-digi bg-digi/10 border border-digi/20 rounded-lg px-3 py-2">{claimError}</p>
      )}

      {/* hero cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-5">
        {/* level */}
        <div className="rounded-2xl border border-border bg-card p-5 relative overflow-hidden">
          <div className="absolute -top-8 -left-8 w-32 h-32 rounded-full bg-violet-500/10 blur-2xl" />
          <div className="flex items-center gap-4">
            <LevelRing level={level.level} pct={level.progressPct} />
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground">سطح شما</p>
              <p className="font-extrabold text-lg text-foreground leading-6">
                {fa(level.level)}. {level.title}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1 tnum">
                {formatPrice(level.currentXp)} XP
                {level.toNext !== null && <> • {formatPrice(level.toNext)} XP تا سطح بعد</>}
              </p>
              <span className="inline-flex items-center gap-1 mt-2 text-[10px] font-bold text-violet-600 dark:text-violet-400 bg-violet-500/10 rounded-full px-2 py-0.5">
                <Zap className="w-3 h-3" /> XP با هر فعالیت جمع می‌شود
              </span>
            </div>
          </div>
        </div>

        {/* streak */}
        <div className="rounded-2xl border border-border bg-card p-5 relative overflow-hidden">
          <div className="absolute -top-8 -right-8 w-32 h-32 rounded-full bg-orange-500/10 blur-2xl" />
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Flame className={cn("w-5 h-5 text-orange-500", streak.current > 0 && "flame-pulse")} />
              <span className="font-bold text-sm">حضور روزانه</span>
            </div>
            <span className="text-xs text-muted-foreground">
              بهترین: <b className="text-foreground tnum">{fa(streak.best)}</b> روز
            </span>
          </div>
          {/* 7-day strip */}
          <div className="flex gap-1.5 mb-3" dir="rtl">
            {(() => {
              // روز فعلی چرخه ۷تایی
              const nextDay = streak.checkedInToday ? 0 : (streak.current % 7) + 1;
              return checkinRewards.map((r, i) => {
                const dayNo = i + 1;
                const filled = streak.checkedInToday ? dayNo <= streak.day : dayNo < nextDay;
                const isNext = !streak.checkedInToday && dayNo === nextDay;
                return (
                  <div key={i} className="flex-1 text-center">
                    <div
                      className={cn(
                        "h-9 rounded-lg grid place-items-center text-[10px] font-bold border transition-all",
                        filled
                          ? "bg-gradient-to-b from-orange-400 to-orange-500 text-white border-transparent shadow-sm"
                          : isNext
                            ? "border-orange-400/70 text-orange-500 border-dashed bg-orange-500/5 flame-pulse"
                            : "bg-secondary/60 text-muted-foreground border-transparent"
                      )}
                    >
                      {filled ? "✓" : fa(dayNo)}
                    </div>
                    <p className="text-[9px] text-muted-foreground mt-1 tnum leading-3">
                      {r.spins ? "🎡" : ""}{fa(r.points)}
                    </p>
                  </div>
                );
              });
            })()}
          </div>
          {streak.checkedInToday ? (
            <div className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 py-2 text-xs font-bold text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              امروز ثبت شد — استریک {fa(streak.current)} روزه
            </div>
          ) : (
            <Button
              onClick={handleCheckIn}
              disabled={checkBusy}
              className="w-full h-10 text-xs font-extrabold bg-gradient-to-l from-orange-500 to-amber-500 text-white hover:opacity-90 gap-1.5"
            >
              {checkBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Flame className="w-4 h-4" />}
              حضور امروز را ثبت کن (+{fa(checkinRewards[Math.max(0, ((streak.day) % 7))].points)} امتیاز)
            </Button>
          )}
        </div>

        {/* spin */}
        <div className="rounded-2xl border border-border bg-card p-5 relative overflow-hidden shine-sweep">
          <div className="absolute -bottom-8 -left-8 w-32 h-32 rounded-full bg-digi/10 blur-2xl" />
          <div className="flex items-center gap-2 mb-2">
            <span className="text-xl">🎡</span>
            <span className="font-bold text-sm">گردونه شانس</span>
            {spins > 0 && (
              <span className="ms-auto min-w-6 h-6 px-1.5 rounded-full digi-gradient text-white text-[11px] font-bold grid place-items-center tnum">
                {fa(spins)}
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground leading-5 mb-3">
            تا ۵۰۰ امتیاز باشگاه، XP و کد تخفیف برنده شوید. شانس جدید از ماموریت‌ها و حضور هفت‌روزه!
          </p>
          <Button
            onClick={() => setWheelOpen(true)}
            disabled={spins <= 0}
            className="w-full h-10 text-xs font-extrabold digi-gradient text-white hover:opacity-90"
          >
            {spins > 0 ? `بچرخان! (${fa(spins)} شانس)` : "شانس ندارید"}
          </Button>
          <p className="text-[10px] text-muted-foreground mt-2 text-center">
            مجموع چرخش‌های شما: <b className="tnum">{fa(spinCount)}</b> بار
          </p>
        </div>
      </div>

      {/* quick stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <button onClick={() => navigate({ type: "loyalty" })} className="rounded-xl border border-border bg-card p-3.5 text-right hover:border-digi/40 transition-colors">
          <p className="text-[10px] text-muted-foreground mb-1">امتیاز باشگاه</p>
          <p className="font-extrabold text-lg tnum text-emerald-600 dark:text-emerald-400">{formatPrice(points)}</p>
        </button>
        <button onClick={() => setTab("badges")} className="rounded-xl border border-border bg-card p-3.5 text-right hover:border-digi/40 transition-colors">
          <p className="text-[10px] text-muted-foreground mb-1">نشان‌های باز شده</p>
          <p className="font-extrabold text-lg tnum text-amber-600 dark:text-amber-400">{fa(unlockedBadges)}<span className="text-xs text-muted-foreground font-normal"> / {fa(badges.length)}</span></p>
        </button>
        <button onClick={() => setTab("missions")} className="rounded-xl border border-border bg-card p-3.5 text-right hover:border-digi/40 transition-colors relative">
          {claimable > 0 && <span className="absolute top-2 left-2 w-2.5 h-2.5 rounded-full bg-digi animate-pulse" />}
          <p className="text-[10px] text-muted-foreground mb-1">جایزه‌های آماده دریافت</p>
          <p className="font-extrabold text-lg tnum text-digi">{fa(claimable)}</p>
        </button>
        <button onClick={() => setTab("leaderboard")} className="rounded-xl border border-border bg-card p-3.5 text-right hover:border-digi/40 transition-colors">
          <p className="text-[10px] text-muted-foreground mb-1">رتبه شما</p>
          <p className="font-extrabold text-lg tnum text-violet-600 dark:text-violet-400">{fa(leaderboard.myRank)}<span className="text-xs text-muted-foreground font-normal"> از {fa(leaderboard.total)}</span></p>
        </button>
      </div>

      {/* tabs */}
      <div className="flex items-center gap-1.5 border-b border-border mb-4 overflow-x-auto no-scrollbar">
        {([
          { key: "overview", label: "ماموریت‌های امروز", icon: Target },
          { key: "missions", label: "همه ماموریت‌ها", icon: Gift },
          { key: "badges", label: "نشان‌ها", icon: Medal },
          { key: "leaderboard", label: "قهرمانان", icon: Crown },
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
            {t.key === "missions" && claimable > 0 && (
              <span className="min-w-4.5 h-4.5 px-1 rounded-full bg-digi text-white text-[9px] grid place-items-center">{fa(claimable)}</span>
            )}
          </button>
        ))}
      </div>

      {/* ---- overview / missions ---- */}
      {(tab === "overview" || tab === "missions") && (
        <div className="space-y-5">
          {(tab === "overview" ? daily : [...daily, ...weekly]).length > 0 && (
            <MissionList
              title={tab === "overview" ? "ماموریت‌های روزانه" : undefined}
              missions={tab === "overview" ? daily : daily}
              onClaim={handleClaim}
              claimingId={claimingId}
            />
          )}
          {tab === "missions" && (
            <MissionList title="ماموریت‌های هفتگی" missions={weekly} onClaim={handleClaim} claimingId={claimingId} />
          )}
        </div>
      )}

      {/* ---- badges ---- */}
      {tab === "badges" && (
        <div>
          <div className="flex items-center gap-1.5 mb-4 flex-wrap">
            {BADGE_CATEGORIES.map((c) => (
              <button
                key={c.key}
                onClick={() => setBadgeCat(c.key)}
                className={cn(
                  "px-3 py-1.5 rounded-full text-[11px] font-bold border transition-colors",
                  badgeCat === c.key ? "bg-digi text-white border-transparent" : "border-border text-muted-foreground hover:text-foreground"
                )}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {badges
              .filter((b) => badgeCat === "all" || b.category === badgeCat)
              .map((b) => (
                <div
                  key={b.id}
                  className={cn(
                    "rounded-2xl border p-4 text-center transition-all relative overflow-hidden",
                    b.unlocked ? "bg-card hover:shadow-md" : "bg-secondary/30 border-dashed opacity-75"
                  )}
                  style={b.unlocked ? { borderColor: `${b.color}55` } : undefined}
                >
                  {b.unlocked && (
                    <div className="absolute inset-x-0 top-0 h-1" style={{ background: `linear-gradient(90deg, transparent, ${b.color}, transparent)` }} />
                  )}
                  <div
                    className={cn("w-14 h-14 mx-auto rounded-2xl grid place-items-center text-2xl mb-2.5", !b.unlocked && "grayscale opacity-50")}
                    style={{ background: `${b.color}1f`, border: `1.5px solid ${b.color}44` }}
                  >
                    {b.unlocked ? b.icon : <Lock className="w-5 h-5 text-muted-foreground" />}
                  </div>
                  <p className={cn("text-xs font-extrabold mb-1", b.unlocked ? "text-foreground" : "text-muted-foreground")}>{b.title}</p>
                  <p className="text-[10px] text-muted-foreground leading-4 mb-2">{b.description}</p>
                  {b.unlocked ? (
                    <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 rounded-full px-2 py-0.5">
                      <Check className="w-3 h-3" /> باز شد
                    </span>
                  ) : (
                    <span className="text-[9px] font-bold text-muted-foreground/70">قفل — {fa(b.pointsReward)} امتیاز پاداش</span>
                  )}
                </div>
              ))}
          </div>
        </div>
      )}

      {/* ---- leaderboard ---- */}
      {tab === "leaderboard" && (
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-border flex items-center justify-between">
            <h2 className="font-bold text-sm flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-500" />
              جدول قهرمانان دیجی‌استور
            </h2>
            <span className="text-[11px] text-muted-foreground">بر اساس XP کل</span>
          </div>
          <ul className="divide-y divide-border/60">
            {leaderboard.top.map((u) => (
              <li key={u.id} className={cn("flex items-center gap-3 px-4 sm:px-5 py-3", u.isMe && "bg-digi/5")}>
                <span
                  className={cn(
                    "w-8 h-8 rounded-xl grid place-items-center text-xs font-extrabold shrink-0",
                    u.rank === 1 && "bg-gradient-to-b from-yellow-400 to-amber-500 text-white",
                    u.rank === 2 && "bg-gradient-to-b from-slate-300 to-slate-400 text-white",
                    u.rank === 3 && "bg-gradient-to-b from-amber-600 to-amber-700 text-white",
                    u.rank > 3 && "bg-secondary text-muted-foreground"
                  )}
                >
                  {fa(u.rank)}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-foreground truncate">
                    {u.name} {u.isMe && <span className="text-[9px] text-digi">(شما)</span>}
                  </p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">سطح {fa(u.level)} — {u.title}</p>
                </div>
                <span className="text-xs font-extrabold tnum text-violet-600 dark:text-violet-400 shrink-0">
                  {formatPrice(u.xp)} XP
                </span>
              </li>
            ))}
          </ul>
          <div className="px-4 sm:px-5 py-3 border-t border-border bg-secondary/30 flex items-center gap-3">
            <span className="w-8 h-8 rounded-xl grid place-items-center text-xs font-extrabold bg-digi/10 text-digi shrink-0 tnum">{fa(leaderboard.myRank)}</span>
            <p className="flex-1 text-xs font-bold">رتبه شما در دیجی‌استور</p>
            <span className="text-xs font-extrabold tnum text-violet-600 dark:text-violet-400">{formatPrice(profile.xp)} XP</span>
          </div>
        </div>
      )}

      {/* spin modal */}
      <SpinWheel open={wheelOpen} onClose={() => setWheelOpen(false)} spins={spins} />
    </div>
  );
}

/* ---------- حلقه سطح XP ---------- */
function LevelRing({ level, pct }: { level: number; pct: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const filled = (pct / 100) * c;
  return (
    <div className="relative w-[84px] h-[84px] shrink-0">
      <svg viewBox="0 0 84 84" className="w-full h-full -rotate-90">
        <circle cx="42" cy="42" r={r} fill="none" stroke="currentColor" className="text-border" strokeWidth="7" />
        <circle
          cx="42" cy="42" r={r} fill="none" stroke="url(#lvlgrad)" strokeWidth="7" strokeLinecap="round"
          strokeDasharray={`${filled} ${c - filled}`}
        />
        <defs>
          <linearGradient id="lvlgrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#06b6d4" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 grid place-items-center">
        <div className="text-center">
          <p className="text-lg font-extrabold leading-none tnum text-foreground">{fa(level)}</p>
          <p className="text-[8px] font-bold text-muted-foreground mt-0.5">سطح</p>
        </div>
      </div>
    </div>
  );
}

/* ---------- لیست ماموریت ---------- */
function MissionList({ title, missions, onClaim, claimingId }: {
  title?: string;
  missions: import("@/lib/types").GamifyMission[];
  onClaim: (id: string) => void;
  claimingId: string | null;
}) {
  if (!missions.length) return null;
  return (
    <div>
      {title && <h2 className="font-bold text-sm mb-3 flex items-center gap-2"><Target className="w-4 h-4 text-digi" />{title}</h2>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {missions.map((m) => {
          const done = m.progress >= m.goal;
          const pct = Math.min(100, Math.round((m.progress / m.goal) * 100));
          return (
            <div
              key={m.id}
              className={cn(
                "rounded-2xl border p-4 transition-all",
                m.claimed ? "border-emerald-500/25 bg-emerald-500/5" : done ? "border-digi/40 bg-card shadow-sm" : "border-border bg-card"
              )}
            >
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-secondary grid place-items-center text-lg shrink-0">{m.icon}</span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-extrabold text-foreground">{m.title}</p>
                    {m.claimed && (
                      <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 rounded-full px-2 py-0.5 shrink-0">
                        دریافت شد ✓
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-0.5 mb-2">{m.description}</p>
                  {/* progress */}
                  <div className="flex items-center gap-2 mb-2.5">
                    <div className="flex-1 h-1.5 rounded-full bg-border overflow-hidden">
                      <div
                        className={cn("h-full rounded-full transition-all duration-500", done ? "bg-emerald-500" : "digi-gradient")}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold tnum text-muted-foreground shrink-0">{fa(m.progress)}/{fa(m.goal)}</span>
                  </div>
                  {/* rewards + claim */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {m.xpReward > 0 && <Chip color="#06b6d4">⚡ {fa(m.xpReward)} XP</Chip>}
                      {m.pointsReward > 0 && <Chip color="#10b981">✨ {fa(m.pointsReward)} امتیاز</Chip>}
                      {m.spinReward > 0 && <Chip color="#f43f5e">🎡 {fa(m.spinReward)} شانس</Chip>}
                    </div>
                    {done && !m.claimed && (
                      <Button
                        size="sm"
                        onClick={() => onClaim(m.id)}
                        disabled={claimingId === m.id}
                        className="h-7 text-[10px] font-extrabold digi-gradient text-white hover:opacity-90 px-3"
                      >
                        {claimingId === m.id ? <Loader2 className="w-3 h-3 animate-spin" /> : "دریافت جایزه"}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Chip({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <span
      className="text-[9px] font-bold rounded-full px-2 py-0.5"
      style={{ color, background: `${color}14`, border: `1px solid ${color}33` }}
    >
      {children}
    </span>
  );
}
