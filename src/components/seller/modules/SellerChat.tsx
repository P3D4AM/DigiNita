"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, MessageCircle, Send } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { sellerFetch, useSellerPanel } from "@/store/useSellerPanel";
import { useRealtime } from "@/store/useRealtime";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { EmptyState, ModuleHeader } from "@/components/admin/shared";
import type { ChatMsg, ChatThread } from "@/lib/types";

/* ================================================================
   چت با خریداران — صندوق ورودی فروشنده
   ================================================================ */

export function SellerChatInbox() {
  const user = useAuth((s) => s.user);
  const tick = useSellerPanel((s) => s.tick);
  const [conversations, setConversations] = useState<ChatThread[]>([]);
  const [active, setActive] = useState<ChatThread | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const loadList = useCallback(async () => {
    if (!user) return;
    try {
      const d = await sellerFetch(user)("/api/seller-panel/chat");
      setConversations(d.conversations);
      setLoading(false);
    } catch {
      setLoading(false);
    }
  }, [user]);

  const openThread = useCallback(async (convId: string) => {
    if (!user) return;
    try {
      const d = await sellerFetch(user)(`/api/seller-panel/chat?id=${convId}`);
      setActive(d.conversation);
      setMessages(d.messages || []);
      setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, unread: 0 } : c)));
    } catch {
      /* handled */
    }
  }, [user]);

  useEffect(() => { loadList(); }, [loadList, tick]);

  // کانال بلادرنگ WebSocket — پیام جدید از خریدار همان لحظه بارگذاری می‌شود
  useEffect(() => {
    const realtime = useRealtime.getState();
    realtime.connect();
    const unsub = realtime.subscribe("chat:message", (data: { conversationId: string }) => {
      if (!data?.conversationId) return;
      loadList();
      if (active && data.conversationId === active.id) openThread(active.id);
    });
    return unsub;
  }, [loadList, openThread, active]);

  // poll light: هر ۸ ثانیه لیست و ترد فعال را تازه کن (fallback)
  useEffect(() => {
    const t = setInterval(() => {
      loadList();
      if (active) openThread(active.id);
    }, 8000);
    return () => clearInterval(t);
  }, [loadList, openThread, active]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const send = async () => {
    if (!user || !active || !draft.trim()) return;
    setSending(true);
    try {
      const d = await sellerFetch(user)("/api/seller-panel/chat", {
        method: "POST",
        body: JSON.stringify({ action: "send", conversationId: active.id, body: draft }),
      });
      setMessages((prev) => [...prev, d.message]);
      setDraft("");
      setConversations((prev) =>
        prev.map((c) => (c.id === active.id ? { ...c, lastMessage: draft.slice(0, 80) } : c))
      );
    } catch {
      /* handled */
    } finally {
      setSending(false);
    }
  };

  /* ---------- ترد باز ---------- */
  if (active) {
    return (
      <div className="space-y-4">
        <ModuleHeader
          title={`گفتگو با ${active.buyerName}`}
          description="پاسخ سریع شما رضایت خریدار و امتیاز فروشگاه را بالا می‌برد"
        />
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          <div className="flex items-center gap-3 p-3.5 border-b border-border bg-secondary/30">
            <button onClick={() => setActive(null)} className="p-2 rounded-lg hover:bg-secondary" aria-label="بازگشت">
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <span className="w-10 h-10 rounded-xl bg-digi/10 grid place-items-center font-bold text-sm shrink-0">
              {active.buyerName.charAt(0)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-sm">{active.buyerName}</p>
              {active.productTitle && (
                <p className="text-[11px] text-muted-foreground truncate">درباره: {active.productTitle}</p>
              )}
            </div>
            <span className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              زنده
            </span>
          </div>

          <div ref={scrollRef} className="p-4 space-y-3 min-h-[320px] max-h-[52vh] overflow-y-auto admin-scroll">
            {messages.length === 0 && (
              <p className="text-center text-xs text-muted-foreground py-8">پیامی در این گفتگو نیست</p>
            )}
            {messages.map((m) => {
              const mine = m.senderType === "seller";
              return (
                <div key={m.id} className={cn("flex", mine ? "justify-start" : "justify-end")}>
                  <div
                    className={cn(
                      "max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs leading-5 shadow-sm",
                      mine ? "digi-gradient text-white rounded-ss-md" : "bg-secondary text-foreground rounded-se-md"
                    )}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <p className={cn("text-[9px] mt-1", mine ? "text-white/70" : "text-muted-foreground")}>
                      {new Date(m.createdAt).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-3 border-t border-border flex items-center gap-2">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
              placeholder="پاسخ خود را بنویسید…"
              className="h-11 text-sm bg-background"
            />
            <Button
              onClick={send}
              disabled={sending || !draft.trim()}
              size="icon"
              className="w-11 h-11 shrink-0 digi-gradient text-white hover:opacity-90"
              aria-label="ارسال"
            >
              {sending ? <Loader2 className="w-4.5 h-4.5 animate-spin" /> : <Send className="w-4.5 h-4.5 -scale-x-100" />}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- لیست گفتگوها ---------- */
  return (
    <div className="space-y-4">
      <ModuleHeader
        title="چت با خریداران"
        description={`${fa(conversations.length)} گفتگو — پاسخ‌گویی سریع = فروش بیشتر`}
      />
      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-sm text-muted-foreground">در حال بارگذاری…</div>
        ) : conversations.length === 0 ? (
          <EmptyState text="هنوز گفتگویی با خریداران ثبت نشده است" />
        ) : (
          <div className="divide-y divide-border/60">
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => openThread(c.id)}
                className="w-full flex items-center gap-3 p-3.5 hover:bg-secondary/40 transition-colors text-right"
              >
                <span className="relative w-11 h-11 rounded-xl bg-digi/10 grid place-items-center font-bold text-sm shrink-0">
                  {c.buyerName.charAt(0)}
                  {c.unread > 0 && (
                    <span className="absolute -top-1 -end-1 min-w-5 h-5 px-1 rounded-full digi-gradient text-white text-[10px] font-bold grid place-items-center">
                      {fa(c.unread)}
                    </span>
                  )}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center justify-between gap-2">
                    <b className="text-sm truncate">{c.buyerName}</b>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {new Date(c.lastMessageAt).toLocaleDateString("fa-IR", { month: "short", day: "numeric" })}
                    </span>
                  </span>
                  <span className="block text-xs text-muted-foreground truncate mt-0.5">{c.lastMessage}</span>
                  {c.productTitle && (
                    <span className="block text-[10px] text-muted-foreground/70 truncate mt-0.5">درباره: {c.productTitle}</span>
                  )}
                </span>
                <MessageCircle className="w-4 h-4 text-muted-foreground shrink-0" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
