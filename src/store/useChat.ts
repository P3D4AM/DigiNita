"use client";

import { create } from "zustand";
import type { ChatThread, ChatMsg } from "@/lib/types";
import { useRealtime } from "@/store/useRealtime";
import { authFetch } from "@/lib/apiClient";

/* ================================================================
   استور چت خریدار ↔ فروشنده — هویت فقط از JWT (Phase 1.6)
   - WebSocket بلادرنگ (chat:message با JWT) + poll سبک به‌عنوان fallback
   - ارسال پیام (optimistic) از طریق REST API — بدون ارسال userId
   ================================================================ */

interface ChatState {
  conversations: ChatThread[];
  totalUnread: number;
  loaded: boolean;
  /** گفتگوی باز در دیالوگ محصول */
  activeThread: ChatThread | null;
  messages: ChatMsg[];
  sending: boolean;
  fetchConversations: () => Promise<void>;
  openThread: (conversationId: string) => Promise<void>;
  closeThread: () => void;
  sendMessage: (conversationId: string, body: string) => Promise<boolean>;
  startConversation: (sellerId: string, productId?: string | null) => Promise<string | null>;
  /** فعال‌سازی کانال بلادرنگ WebSocket برای این کاربر */
  connectRealtime: (userId: string) => void;
}

let wsChatUserId: string | null = null;

export const useChat = create<ChatState>((set, get) => ({
  conversations: [],
  totalUnread: 0,
  loaded: false,
  activeThread: null,
  messages: [],
  sending: false,

  fetchConversations: async () => {
    try {
      const res = await authFetch("/api/chat", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      set({ conversations: d.conversations || [], totalUnread: d.totalUnread || 0, loaded: true });
    } catch {}
  },

  openThread: async (conversationId) => {
    try {
      const res = await authFetch(`/api/chat?id=${conversationId}`, { cache: "no-store" });
      if (!res.ok) throw new Error("خطا در دریافت پیام‌ها");
      const d = await res.json();
      set({ activeThread: d.conversation, messages: d.messages || [] });
      // بروزرسانی شمارنده
      const convs = get().conversations.map((c) =>
        c.id === conversationId ? { ...c, unread: 0 } : c
      );
      set({
        conversations: convs,
        totalUnread: convs.reduce((a, c) => a + c.unread, 0),
      });
    } catch {
      set({ activeThread: null, messages: [] });
    }
  },

  closeThread: () => set({ activeThread: null, messages: [] }),

  sendMessage: async (conversationId, body) => {
    const text = body.trim();
    if (!text) return false;
    set({ sending: true });
    try {
      const res = await authFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send", conversationId, body: text }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "خطا در ارسال");
      set((s) => ({
        messages: [...s.messages, d.message],
        conversations: s.conversations.map((c) =>
          c.id === conversationId ? { ...c, lastMessage: text.slice(0, 80) } : c
        ),
      }));
      return true;
    } catch {
      return false;
    } finally {
      set({ sending: false });
    }
  },

  startConversation: async (sellerId, productId) => {
    try {
      const res = await authFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", sellerId, productId: productId || null }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "خطا در آغاز گفتگو");
      return d.conversation.id as string;
    } catch {
      return null;
    }
  },

  connectRealtime: (userId) => {
    // idempotent — یک اشتراک برای هر کاربر
    if (wsChatUserId === userId) return;
    wsChatUserId = userId;
    const realtime = useRealtime.getState();
    realtime.connect();
    realtime.subscribe("chat:message", (data: { conversationId: string; message: ChatMsg }) => {
      const msg = data?.message;
      if (!msg?.id) return;
      const s = get();
      // پیام خودمان — قبلاً با پاسخ REST اضافه شده
      if (msg.senderId === userId) return;
      // گفتگوی فعال باز است؟ پیام را همان لحظه اضافه کن
      if (s.activeThread?.id === data.conversationId) {
        set({
          messages: s.messages.some((m) => m.id === msg.id) ? s.messages : [...s.messages, msg],
        });
      }
      // بروزرسانی لیست گفتگوها + شمارنده خوانده‌نشده
      set((st) => {
        const convExists = st.conversations.some((c) => c.id === data.conversationId);
        const wasActive = st.activeThread?.id === data.conversationId;
        const conversations = convExists
          ? st.conversations.map((c) =>
              c.id === data.conversationId
                ? { ...c, lastMessage: msg.body.slice(0, 80), unread: wasActive ? c.unread : c.unread + 1 }
                : c
            )
          : st.conversations; // گفتگوی جدید — fetch بعدی می‌آورد
        return {
          conversations,
          totalUnread: conversations.reduce((a, c) => a + (c.unread || 0), 0),
        };
      });
    });
  },
}));

/* ================================================================
   استور منوهای داینامیک سایت
   ================================================================ */
import type { SiteMenus } from "@/lib/types";

const EMPTY_MENUS: SiteMenus = {
  header: [],
  "footer-corp": [],
  "footer-help": [],
  "footer-guide": [],
  mobile: [],
};

interface MenuState {
  menus: SiteMenus;
  loaded: boolean;
  fetchMenus: () => Promise<void>;
}

export const useSiteMenus = create<MenuState>((set) => ({
  menus: EMPTY_MENUS,
  loaded: false,
  fetchMenus: async () => {
    try {
      /* بدون no-store — هدر Cache-Control خود API (max-age=120 + SWR) اعمال می‌شود
         تا ناوبری بین صفحات از کش مرورگر فوری بیاید */
      const res = await fetch("/api/menus");
      if (!res.ok) return;
      const d = await res.json();
      set({ menus: { ...EMPTY_MENUS, ...d }, loaded: true });
    } catch {}
  },
}));

/** تبدیل آدرس منو به اکشن ناوبری SPA */
export function menuNavigate(
  url: string,
  navigate: (view: any) => void,
  fallback?: () => void
) {
  if (url.startsWith("link:")) {
    const href = url.slice(5);
    if (typeof window !== "undefined") window.open(href, "_blank", "noopener");
    return;
  }
  if (url.startsWith("category:")) {
    navigate({ type: "category", categoryId: url.slice(9), title: undefined });
    return;
  }
  switch (url) {
    case "home": navigate({ type: "home" }); break;
    case "amazing": navigate({ type: "category", categoryId: "amazing", title: "پیشنهاد شگفت‌انگیز" }); break;
    case "best": navigate({ type: "category", categoryId: "bestseller", title: "پرفروش‌ترین‌ها" }); break;
    case "newest": navigate({ type: "category", categoryId: "newest", title: "جدیدترین‌ها" }); break;
    case "mostviewed": navigate({ type: "category", categoryId: "mostviewed", title: "پربازدیدترین‌ها" }); break;
    case "cart": navigate({ type: "cart" }); break;
    case "checkout": navigate({ type: "checkout" }); break;
    case "orders": navigate({ type: "orders" }); break;
    case "returns": navigate({ type: "returns" }); break;
    case "wishlist": navigate({ type: "wishlist" }); break;
    case "compare": navigate({ type: "compare" }); break;
    case "wallet": navigate({ type: "wallet" }); break;
    case "loyalty": navigate({ type: "loyalty" }); break;
    case "gamification": navigate({ type: "gamification" }); break;
    case "sellers": navigate({ type: "sellers" }); break;
    case "blog": navigate({ type: "blog" }); break;
    case "install-wizard": navigate({ type: "install-wizard" }); break;
    case "chat": navigate({ type: "chat" }); break;
    case "seller-panel": navigate({ type: "seller-panel" }); break;
    case "admin": navigate({ type: "admin" }); break;
    default:
      if (fallback) fallback();
      else navigate({ type: "home" });
  }
}
