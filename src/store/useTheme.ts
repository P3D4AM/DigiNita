"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Accent theme ids — must match the [data-accent="…"] CSS rules in globals.css */
export type AccentTheme = "digi" | "ocean" | "violet" | "green" | "orange";

export const ACCENTS: { id: AccentTheme; label: string; color: string; desc: string }[] = [
  { id: "digi", label: "دیجی‌کالا", color: "#ef4056", desc: "قرمز کلاسیک دیجی‌کالا" },
  { id: "ocean", label: "اقیانوس", color: "#0d9488", desc: "فیروزه‌ای آرام" },
  { id: "violet", label: "بنفش", color: "#7c3aed", desc: "بنفش مدرن" },
  { id: "green", label: "سبز", color: "#16a34a", desc: "سبز طبیعی" },
  { id: "orange", label: "نارنجی", color: "#ea580c", desc: "نارنجی پرانرژی" },
];

interface AccentState {
  accent: AccentTheme;
  setAccent: (a: AccentTheme) => void;
}

export const useAccentTheme = create<AccentState>()(
  persist(
    (set) => ({
      accent: "digi",
      setAccent: (accent) => {
        set({ accent });
        if (typeof document !== "undefined") {
          document.documentElement.setAttribute("data-accent", accent);
        }
      },
    }),
    {
      name: "digistore-accent",
      onRehydrateStorage: () => (state) => {
        // re-apply the accent attribute after hydration (SSR default = digi)
        if (state?.accent && typeof document !== "undefined") {
          document.documentElement.setAttribute("data-accent", state.accent);
        }
      },
    }
  )
);
