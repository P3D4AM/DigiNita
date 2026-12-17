"use client";

import { create } from "zustand";
import type { NotificationItem } from "@/lib/types";
import { useRealtime } from "@/store/useRealtime";
import { authFetch } from "@/lib/apiClient";
import { useAuth } from "@/store/useApp";

/* ================================================================
   استور اعلان‌های زنده — هویت فقط از JWT (Phase 1.6)
   WebSocket (اصلی) + SSE (fallback با توکن) + poll
   SSE توکن را از query می‌فرستد (EventSource هدر نمی‌پذیرد)؛
   هویت سمت سرور از «توکن» استخراج می‌شود نه userId.
   ================================================================ */

interface NotificationState {
  items: NotificationItem[];
  unread: number;
  connected: boolean;
  /** اتصال WebSocket برقرار است (بلادرنگ) */
  wsConnected: boolean;
  open: boolean;
  /** آخرین اعلان جدید (برای توست) */
  lastNew: NotificationItem | null;
  fetch: (userId?: string) => Promise<void>;
  connect: (userId: string) => void;
  disconnect: () => void;
  markRead: (userId: string | undefined, id: string) => Promise<void>;
  markAllRead: (userId?: string) => Promise<void>;
  setOpen: (open: boolean) => void;
  clearLastNew: () => void;
}

let source: EventSource | null = null;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let unsubWs: (() => void) | null = null;
let unsubPresence: (() => void) | null = null;

export const useNotifications = create<NotificationState>((set, get) => ({
  items: [],
  unread: 0,
  connected: false,
  wsConnected: false,
  open: false,
  lastNew: null,

  fetch: async (_userId) => {
    try {
      const res = await authFetch("/api/notifications");
      const d = await res.json();
      set({ items: d.notifications || [], unread: d.unread || 0 });
    } catch {
      /* silent */
    }
  },

  connect: (userId) => {
    get().disconnect();
    get().fetch(userId);

    /* ---------- WebSocket: کانال بلادرنگ با JWT ---------- */
    const realtime = useRealtime.getState();
    realtime.connect();
    unsubWs = realtime.subscribe("notification:new", (n: NotificationItem) => {
      if (!n || !n.id) return;
      set((s) => {
        if (s.items.some((x) => x.id === n.id)) return s; // dedupe با SSE
        return {
          items: [n, ...s.items].slice(0, 50),
          lastNew: n,
          unread: s.unread + 1,
        };
      });
    });
    unsubPresence = realtime.subscribe("presence:online", () => {
      set({ wsConnected: useRealtime.getState().connected });
    });

    /* ---------- SSE: fallback اتصال زنده — توکن در query ---------- */
    try {
      const token = useAuth.getState().tokens?.accessToken;
      if (token) {
        const es = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(token)}`);
        source = es;

        es.addEventListener("init", (e) => {
          try {
            const d = JSON.parse((e as MessageEvent).data);
            set({ connected: true, unread: d.unread ?? get().unread });
          } catch {
            set({ connected: true });
          }
        });

        es.addEventListener("notification", (e) => {
          try {
            const n: NotificationItem = JSON.parse((e as MessageEvent).data);
            set((s) => ({
              items: [n, ...s.items.filter((x) => x.id !== n.id)].slice(0, 50),
              lastNew: s.items.some((x) => x.id === n.id) ? s.lastNew : n,
            }));
          } catch {
            /* bad payload */
          }
        });

        es.addEventListener("unread", (e) => {
          try {
            const d = JSON.parse((e as MessageEvent).data);
            set({ unread: d.unread ?? get().unread });
          } catch {
            /* ignore */
          }
        });

        es.onerror = () => {
          set({ connected: false });
          // EventSource به‌صورت خودکار reconnect می‌کند؛ اگر قطع ماند، fetch دوره‌ای جایگزین است
        };
      }
    } catch {
      set({ connected: false });
    }

    /* ---------- fallback: پول سبک هر ۳۰ ثانیه ---------- */
    pollTimer = setInterval(() => {
      const ws = useRealtime.getState().connected;
      set({ wsConnected: ws });
      if (!get().connected && !ws) get().fetch();
    }, 30000);
  },

  disconnect: () => {
    if (source) {
      source.close();
      source = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    // فقط لغو اشتراک — سوکت WebSocket مشترک است و در page.tsx مدیریت می‌شود
    unsubWs?.();
    unsubWs = null;
    unsubPresence?.();
    unsubPresence = null;
    set({ connected: false, wsConnected: false, items: [], unread: 0, open: false, lastNew: null });
  },

  markRead: async (_userId, id) => {
    set((s) => ({
      items: s.items.map((n) => (n.id === id ? { ...n, read: true } : n)),
      unread: Math.max(0, s.unread - (s.items.find((n) => n.id === id && !n.read) ? 1 : 0)),
    }));
    try {
      await authFetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "markRead", id }),
      });
    } catch {
      /* silent */
    }
  },

  markAllRead: async (_userId) => {
    set((s) => ({ items: s.items.map((n) => ({ ...n, read: true })), unread: 0 }));
    try {
      await authFetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "markAllRead" }),
      });
    } catch {
      /* silent */
    }
  },

  setOpen: (open) => set({ open }),
  clearLastNew: () => set({ lastNew: null }),
}));
