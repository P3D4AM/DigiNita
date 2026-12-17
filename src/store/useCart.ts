"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppliedCoupon, CartItem, ProductColor } from "@/lib/types";

interface CartState {
  items: CartItem[];
  /** discount code applied to this cart (validated server-side on apply) */
  coupon: AppliedCoupon | null;
  addToCart: (item: Omit<CartItem, "qty">, qty?: number) => boolean;
  removeFromCart: (productId: string, colorName?: string) => void;
  updateQty: (productId: string, qty: number, colorName?: string) => void;
  clearCart: () => void;
  setCoupon: (coupon: AppliedCoupon | null) => void;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      coupon: null,
      addToCart: (item, qty = 1) => {
        const key = (i: CartItem) => `${i.productId}__${i.color?.name || ""}`;
        const existing = get().items.find((i) => key(i) === key({ ...item, qty } as CartItem));
        if (existing) {
          if (existing.qty + qty > existing.stock) return false;
          set({
            items: get().items.map((i) =>
              key(i) === key(existing) ? { ...i, qty: i.qty + qty } : i
            ),
          });
          return true;
        }
        set({ items: [...get().items, { ...item, qty }] });
        return true;
      },
      removeFromCart: (productId, colorName) =>
        set({
          items: get().items.filter(
            (i) => !(i.productId === productId && (i.color?.name || "") === (colorName || ""))
          ),
        }),
      updateQty: (productId, qty, colorName) =>
        set({
          items: get()
            .items.map((i) =>
              i.productId === productId && (i.color?.name || "") === (colorName || "")
                ? { ...i, qty: Math.max(0, Math.min(qty, i.stock)) }
                : i
            )
            .filter((i) => i.qty > 0),
        }),
      clearCart: () => set({ items: [], coupon: null }),
      setCoupon: (coupon) => set({ coupon }),
    }),
    { name: "digistore-cart" }
  )
);

export const cartTotal = (items: CartItem[]) =>
  items.reduce((sum, i) => sum + i.price * i.qty, 0);

export const cartPayable = (items: CartItem[]) =>
  items.reduce(
    (sum, i) =>
      sum +
      (i.discount
        ? Math.round((i.price * (100 - i.discount)) / 100 / 1000) * 1000
        : i.price) *
        i.qty,
    0
  );
