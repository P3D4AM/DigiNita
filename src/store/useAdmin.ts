"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type AdminSection =
  | "dashboard"
  | "analytics"
  | "products"
  | "orders"
  | "payments"
  | "returns"
  | "shipping"
  | "marketplace"
  | "categories"
  | "comments"
  | "questions"
  | "coupons"
  | "menus"
  | "media"
  | "blog"
  | "pagebuilder"
  | "optimizer"
  | "seo"
  | "users"
  | "wallet"
  | "loyalty"
  | "gamification"
  | "polls"
  | "notifications"
  | "webhooks"
  | "queue"
  | "api"
  | "settings";

interface AdminState {
  section: AdminSection;
  sidebarOpen: boolean;
  /** bump to trigger data refetch in modules */
  tick: number;
  setSection: (s: AdminSection) => void;
  setSidebarOpen: (open: boolean) => void;
  refresh: () => void;
}

export const useAdmin = create<AdminState>()(
  persist(
    (set) => ({
      section: "dashboard",
      sidebarOpen: true,
      tick: 0,
      setSection: (section) => {
        set({ section });
        if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "instant" });
      },
      setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
      refresh: () => set((s) => ({ tick: s.tick + 1 })),
    }),
    { name: "digistore-admin", partialize: (s) => ({ section: s.section }) as AdminState }
  )
);

/**
 * Authenticated admin fetch helper — OAuth2 JWT Bearer
 * توکن دسترسی از استور useAuth خوانده و در هدر Authorization قرار می‌گیرد.
 * ⚠️ هدر legacy «x-admin-id» حذف شد — در Production فقط JWT پذیرفته می‌شود.
 */
export function adminFetch(user: { id: string; role?: string } | null) {
  return async (url: string, init?: RequestInit) => {
    const { authFetch } = await import("@/lib/apiClient");
    const res = await authFetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error || "خطای سرور");
    return data;
  };
}
