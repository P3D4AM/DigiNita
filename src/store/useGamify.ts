"use client";

import { create } from "zustand";
import type { GamifyProfile, RewardDelta } from "@/lib/types";
import { fa } from "@/lib/persian";
import { authFetch } from "@/lib/apiClient";

/* ================================================================
   استور گیمیفیکیشن — هویت فقط از JWT (Phase 1.6)
   پروفایل، اکشن‌ها و توست‌های پاداش — بدون ارسال userId
   ================================================================ */

export interface RewardToast {
  id: number;
  kind: "xp" | "points" | "spin" | "badge" | "level" | "mission" | "streak" | "info";
  text: string;
  emoji: string;
  color: string;
}

let toastSeq = 1;

interface GamifyState {
  profile: GamifyProfile | null;
  loading: boolean;
  /** شمارنده فعالیت‌ها — هاب با تغییر آن دوباره پروفایل را می‌گیرد */
  tick: number;
  toasts: RewardToast[];
  fetchProfile: (userId?: string) => Promise<void>;
  reset: () => void;
  pushToast: (kind: RewardToast["kind"], text: string, emoji?: string, color?: string) => void;
  dismissToast: (id: number) => void;
  /** تبدیل delta سرور به توست‌های پاداش */
  applyDelta: (delta: RewardDelta | null | undefined) => void;
  /** ردیابی رویدادهای سمت کلاینت (fire-and-forget) */
  track: (userId: string | null | undefined, event: string, count?: number) => void;
  /** toast برای پاسخ‌های APIهای دیگر (کامنت/پرسش/سفارش/نظرسنجی) */
  notifyGamify: (gamify: any) => void;
}

const KIND_STYLE: Record<RewardToast["kind"], { emoji: string; color: string }> = {
  xp: { emoji: "⚡", color: "#06b6d4" },
  points: { emoji: "✨", color: "#10b981" },
  spin: { emoji: "🎡", color: "#f43f5e" },
  badge: { emoji: "🏅", color: "#f59e0b" },
  level: { emoji: "🎉", color: "#8b5cf6" },
  mission: { emoji: "🎯", color: "#ef4056" },
  streak: { emoji: "🔥", color: "#ea580c" },
  info: { emoji: "ℹ️", color: "#64748b" },
};

export const useGamify = create<GamifyState>()((set, get) => ({
  profile: null,
  loading: false,
  tick: 0,
  toasts: [],

  fetchProfile: async (_userId) => {
    set({ loading: true });
    try {
      const res = await authFetch("/api/gamification");
      if (!res.ok) return;
      const data = await res.json();
      if (data.level) set({ profile: data });
    } catch {
      /* silent */
    } finally {
      set({ loading: false });
    }
  },

  reset: () => set({ profile: null, toasts: [] }),

  pushToast: (kind, text, emoji, color) => {
    const style = KIND_STYLE[kind];
    const toast: RewardToast = {
      id: toastSeq++,
      kind,
      text,
      emoji: emoji || style.emoji,
      color: color || style.color,
    };
    set((s) => ({ toasts: [...s.toasts.slice(-5), toast] }));
    setTimeout(() => get().dismissToast(toast.id), 4200);
  },

  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  applyDelta: (delta) => {
    if (!delta) return;
    if (delta.pointsGained > 0) {
      get().pushToast("points", `+${fa(delta.pointsGained)} امتیاز باشگاه مشتریان`);
    }
    if (delta.xpGained > 0) {
      get().pushToast("xp", `+${fa(delta.xpGained)} XP تجربه`);
    }
    if (delta.spinsGained > 0) {
      get().pushToast("spin", `+${fa(delta.spinsGained)} شانس گردونه`);
    }
    for (const b of delta.badgesUnlocked || []) {
      get().pushToast("badge", `نشان «${b.title}» باز شد!`, b.icon, b.color);
    }
    for (const m of delta.missionsCompleted || []) {
      get().pushToast("mission", `ماموریت «${m.title}» کامل شد — آماده دریافت جایزه`, m.icon);
    }
    if (delta.levelUp) {
      get().pushToast("level", `سطح ${fa(delta.levelUp.to)} رسیدید — ${delta.levelUp.title}!`, "🎉", "#8b5cf6");
    }
    set((s) => ({ tick: s.tick + 1 }));
  },

  track: (userId, event, count = 1) => {
    if (!userId) return;
    authFetch("/api/gamification", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "event", event, count }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d) return;
        for (const m of d.missionsCompleted || []) {
          get().pushToast("mission", `ماموریت «${m.title}» کامل شد — آماده دریافت جایزه`, m.icon);
        }
        for (const b of d.badgesUnlocked || []) {
          get().pushToast("badge", `نشان «${b.title}» باز شد!`, b.icon, b.color);
        }
        if ((d.missionsCompleted || []).length) set((s) => ({ tick: s.tick + 1 }));
      })
      .catch(() => {});
  },

  notifyGamify: (gamify) => {
    if (!gamify) return;
    if (gamify.pointsGained) get().pushToast("points", `+${fa(gamify.pointsGained)} امتیاز باشگاه مشتریان`);
    if (gamify.xpGained) get().pushToast("xp", `+${fa(gamify.xpGained)} XP تجربه`);
    for (const b of gamify.badgesUnlocked || []) {
      get().pushToast("badge", `نشان «${b.title}» باز شد!`, b.icon, b.color);
    }
    for (const m of gamify.missionsCompleted || []) {
      get().pushToast("mission", `ماموریت «${m.title}» کامل شد — آماده دریافت جایزه`, m.icon);
    }
    if (gamify.levelUp) {
      get().pushToast("level", `سطح ${fa(gamify.levelUp.to)} رسیدید — ${gamify.levelUp.title}!`, "🎉", "#8b5cf6");
    }
    set((s) => ({ tick: s.tick + 1 }));
  },
}));

/* ---------- هلپرهای اکشن (fetch + toast در یک خط) — هویت از JWT ---------- */

export async function gamifyCheckIn() {
  const res = await authFetch("/api/gamification", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "checkin" }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "خطا");
  const store = useGamify.getState();
  store.pushToast("streak", `حضور روز ${fa(data.day)} ثبت شد — استریک ${fa(data.streak)} روزه 🔥`);
  store.applyDelta(data.delta);
  store.fetchProfile();
  return data;
}

export async function gamifyClaim(missionId: string) {
  const res = await authFetch("/api/gamification", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "claim", missionId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "خطا");
  const store = useGamify.getState();
  store.pushToast("mission", `جایزه ماموریت «${data.mission.title}» دریافت شد`);
  store.applyDelta(data.delta);
  store.fetchProfile();
  return data;
}

export async function gamifySpin() {
  const res = await authFetch("/api/gamification", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "spin" }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "خطا");
  return data;
}
