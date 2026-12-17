"use client";

import { create } from "zustand";
import type { Socket } from "socket.io-client";
import { useAuth } from "@/store/useApp";

/* ================================================================
   Realtime Client — WebSocket (socket.io)
   اتصال با JWT (احراز هویت handshake)؛ در صورت منقضی شدن توکن،
   به‌صورت شفاف تمدید و اتصال مجدد برقرار می‌شود.
   رویدادها: notification:new | chat:message | order:status |
             order:created | queue:job | presence:online
   ================================================================ */

type EventListener = (payload: any) => void;

interface RealtimeState {
  connected: boolean;
  online: number;
  connect: () => void;
  disconnect: () => void;
  /** اشتراک در رویداد — خروجی: تابع لغو اشتراک */
  subscribe: (event: string, cb: EventListener) => () => void;
}

let socket: Socket | null = null;
let listeners = new Map<string, Set<EventListener>>();
let connecting = false;
let socketUserId: string | null = null;

function applyListeners(s: Socket) {
  // شنونده‌های همه رویدادها را روی سوکت جدید هم نصب کن (بعد از reconnect)
  for (const event of listeners.keys()) {
    s.on(event, (payload: any) => {
      listeners.get(event)?.forEach((cb) => {
        try {
          cb(payload);
        } catch {
          /* listener error */
        }
      });
    });
  }
}

async function tokenForConnect(): Promise<string | null> {
  const st = useAuth.getState();
  if (!st.user) return null;
  if (st.tokens?.accessToken) return st.tokens.accessToken;
  return null;
}

async function refreshForSocket(): Promise<string | null> {
  const st = useAuth.getState();
  if (!st.tokens?.refreshToken) return null;
  try {
    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: st.tokens.refreshToken }),
    });
    if (!res.ok) return null;
    const d = await res.json();
    if (d.accessToken && d.refreshToken) {
      useAuth.getState().setTokens({ accessToken: d.accessToken, refreshToken: d.refreshToken });
      return d.accessToken as string;
    }
  } catch {}
  return null;
}

async function createSocket() {
  if (connecting) return;
  connecting = true;
  try {
    const { io } = await import("socket.io-client");
    let token = await tokenForConnect();
    if (!token) return; // کاربر وارد نشده

    const s = io("/?XTransformPort=3003", {
      auth: { token },
      transports: ["websocket", "polling"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
      timeout: 8000,
    });

    socket = s;
    applyListeners(s);

    s.on("connect", () => {
      useRealtime.setState({ connected: true });
    });

    s.on("disconnect", () => {
      useRealtime.setState({ connected: false });
    });

    s.on("presence:online", (d: any) => {
      useRealtime.setState({ online: d?.online ?? 0 });
    });

    // خطای احراز هویت (توکن منقضی) → تمدید شفاف + اتصال مجدد
    s.on("connect_error", async (err: Error) => {
      useRealtime.setState({ connected: false });
      if (String(err?.message || "").includes("unauthorized")) {
        const fresh = await refreshForSocket();
        if (fresh && socket) {
          socket.auth = { token: fresh };
          socket.disconnect().connect();
        }
      }
    });
  } finally {
    connecting = false;
  }
}

export const useRealtime = create<RealtimeState>((set, get) => ({
  connected: false,
  online: 0,

  connect: () => {
    if (typeof window === "undefined") return;
    const st = useAuth.getState();
    const uid = st.user?.id || null;

    // تغییر کاربر (مثلاً ورود مدیر بعد از کاربر عادی) → اتصال قبلی به نام کاربر قدیمی است؛
    // باید با توکن جدید از نو وصل شویم تا روم‌های درست (user:{id} و admins) ساخته شود
    if (uid && socketUserId && socketUserId !== uid) {
      socket?.removeAllListeners();
      socket?.disconnect();
      socket = null;
      socketUserId = null;
    }

    if (!uid) return; // کاربر وارد نشده

    if (socket?.connected) return;

    if (socket) {
      // اتصال موجود اما قطع — توکن تازه برای handshake بعدی
      const t = useAuth.getState().tokens?.accessToken;
      if (t) socket.auth = { token: t };
      socketUserId = uid;
      if (!socket.connected) socket.connect();
      return;
    }
    socketUserId = uid;
    createSocket();
  },

  disconnect: () => {
    socket?.disconnect();
    socket = null;
    listeners = new Map();
    set({ connected: false, online: 0 });
  },

  subscribe: (event, cb) => {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(cb);

    // اگر سوکت فعال است، همین حالا هم نصب کن
    if (socket && !socket.hasListeners(event)) {
      socket.on(event, (payload: any) => {
        listeners.get(event)?.forEach((fn) => {
          try {
            fn(payload);
          } catch {}
        });
      });
    }
    return () => {
      listeners.get(event)?.delete(cb);
    };
  },
}));
