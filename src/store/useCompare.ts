"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

/**
 * Product comparison store — up to 4 products, persisted.
 */
interface CompareState {
  ids: string[];
  /** returns false when the list is full or already added */
  toggle: (id: string) => { ok: boolean; added: boolean; message?: string };
  remove: (id: string) => void;
  clear: () => void;
  has: (id: string) => boolean;
  isFull: () => boolean;
}

export const MAX_COMPARE = 4;

export const useCompare = create<CompareState>()(
  persist(
    (set, get) => ({
      ids: [],
      toggle: (id) => {
        const { ids } = get();
        if (ids.includes(id)) {
          set({ ids: ids.filter((x) => x !== id) });
          return { ok: true, added: false };
        }
        if (ids.length >= MAX_COMPARE) {
          return {
            ok: false,
            added: false,
            message: `حداکثر ${MAX_COMPARE} محصول را می‌توانید مقایسه کنید`,
          };
        }
        set({ ids: [...ids, id] });
        return { ok: true, added: true };
      },
      remove: (id) => set({ ids: get().ids.filter((x) => x !== id) }),
      clear: () => set({ ids: [] }),
      has: (id) => get().ids.includes(id),
      isFull: () => get().ids.length >= MAX_COMPARE,
    }),
    { name: "digistore-compare" }
  )
);
