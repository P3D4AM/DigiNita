"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SellerSection =
  | "dashboard"
  | "products"
  | "orders"
  | "settlements"
  | "chat"
  | "profile";

interface SellerPanelState {
  section: SellerSection;
  sidebarOpen: boolean;
  tick: number;
  setSection: (s: SellerSection) => void;
  setSidebarOpen: (open: boolean) => void;
  refresh: () => void;
}

export const useSellerPanel = create<SellerPanelState>()(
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
    { name: "digistore-seller-panel", partialize: (s) => ({ section: s.section }) as SellerPanelState }
  )
);

/**
 * درخواست احرازهویت‌شده پنل فروشنده — OAuth2 JWT Bearer
 * ⚠️ هدر legacy «x-seller-user-id» حذف شد — در Production فقط JWT پذیرفته می‌شود.
 */
export function sellerFetch(user: { id: string } | null) {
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
