"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { UserInfo } from "@/lib/types";
import { viewToUrl, urlToView, SERVER_VIEWS, type View } from "@/lib/routes";

/* نوع View از lib/routes صادر می‌شود تا تک‌منبع حقیقت باشد */
export type { View };

/* ================================================================
   احراز هویت — OAuth2 / JWT
   کنار پروفایل کاربر، جفت توکن (access + refresh) نگهداری می‌شود.
   logout به‌صورت خودکار refresh token را در سرور باطل می‌کند.
   ================================================================ */

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
}

interface AuthState {
  user: UserInfo | null;
  tokens: AuthTokens | null;
  login: (user: UserInfo, tokens?: AuthTokens) => void;
  setTokens: (tokens: AuthTokens) => void;
  logout: () => void;
}

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      tokens: null,
      login: (user, tokens) =>
        set({ user, ...(tokens ? { tokens } : {}) }),
      setTokens: (tokens) => set({ tokens }),
      logout: () => {
        // ابطال refresh token در سرور (fire-and-forget)
        const rt = get().tokens?.refreshToken;
        if (rt && typeof window !== "undefined") {
          fetch("/api/auth/refresh", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ refreshToken: rt, action: "revoke" }),
          }).catch(() => {});
        }
        set({ user: null, tokens: null });
      },
    }),
    { name: "digistore-auth" }
  )
);

interface WishlistState {
  ids: string[];
  toggle: (id: string) => boolean;
  has: (id: string) => boolean;
}

export const useWishlist = create<WishlistState>()(
  persist(
    (set, get) => ({
      ids: [],
      toggle: (id) => {
        const exists = get().ids.includes(id);
        set({ ids: exists ? get().ids.filter((x) => x !== id) : [...get().ids, id] });
        return !exists;
      },
      has: (id) => get().ids.includes(id),
    }),
    { name: "digistore-wishlist" }
  )
);

interface AppState {
  view: View;
  history: View[];
  authOpen: boolean;
  cartOpen: boolean;
  /** SPA فعال است؟ (DigiStoreApp مانت است) — در صفحات سروری false است */
  spaActive: boolean;
  navigate: (view: View) => void;
  goBack: () => void;
  setAuthOpen: (open: boolean) => void;
  setCartOpen: (open: boolean) => void;
  setSpaActive: (active: boolean) => void;
}

export const useApp = create<AppState>((set, get) => ({
  view: { type: "home" },
  history: [],
  authOpen: false,
  cartOpen: false,
  spaActive: false,
  navigate: (view) => {
    /* ===== Phase 5 — ناوبری صفحات سئو = سند جدید =====
       product/category/seller/blog/post/home مسیرهای سروری‌اند؛
       رفتن به آن‌ها با location.assign انجام می‌شود تا HTML سمت
       سرور (Prisma → HTML) رندر شود، نه ویوی کلاینت SPA. */
    const url = viewToUrl(view);
    const isServerView = SERVER_VIEWS.has(view.type);
    if (typeof window !== "undefined" && (isServerView || !get().spaActive)) {
      window.location.assign(url);
      return;
    }
    set({ view, history: [...get().history.slice(-10), get().view], cartOpen: false });
    /* URL همگام با نما — برای سئو و لینک‌دهی عمیق */
    if (typeof window !== "undefined") {
      if (window.location.pathname + window.location.search !== url) {
        window.history.pushState({}, "", url);
      }
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  },
  goBack: () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
      return;
    }
    set({ view: { type: "home" } });
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "instant" });
  },
  setAuthOpen: (open) => set({ authOpen: open }),
  setCartOpen: (open) => set({ cartOpen: open }),
  setSpaActive: (active) => set({ spaActive: active }),
}));

/* ================================================================
   یکپارچگی مرورگر:
   • دکمه Back/Forward مرورگر → popstate → به‌روزرسانی نما
   • بارگذاری مستقیم URL عمیق (deep-link) در اولین mount انجام می‌شود
     (در DigiStoreApp) تا مغایرت hydration پیش نیاید.
   ================================================================ */
if (typeof window !== "undefined") {
  window.addEventListener("popstate", () => {
    const v = urlToView(window.location.pathname, window.location.search);
    /* دفاعی: اگر مقصد popstate صفحه سروری است، سند جدید بارگذاری شود */
    if (v && SERVER_VIEWS.has(v.type)) {
      window.location.replace(viewToUrl(v));
      return;
    }
    useApp.setState({ view: v ?? { type: "home" }, cartOpen: false });
    window.scrollTo({ top: 0, behavior: "instant" });
  });
}
