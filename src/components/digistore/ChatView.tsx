"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Loader2, MessageCircle, Send, Store } from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { useChat } from "@/store/useChat";
import { fa } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { EmptyState } from "@/components/admin/shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/* ================================================================
   پیام‌های من — لیست گفتگوهای خریدار با فروشندگان + ترد پیام
   ================================================================ */

export function ChatView() {
  const user = useAuth((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const { conversations, totalUnread, loaded, activeThread, messages, sending } = useChat();
  const fetchConversations = useChat((s) => s.fetchConversations);
  const openThread = useChat((s) => s.openThread);
  const closeThread = useChat((s) => s.closeThread);
  const sendMessage = useChat((s) => s.sendMessage);
  const connectRealtime = useChat((s) => s.connectRealtime);
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!user) return;
    fetchConversations(user.id);
    // کانال بلادرنگ WebSocket — پیام‌ها بدون تاخیر می‌رسند
    connectRealtime(user.id);
    const t = setInterval(() => fetchConversations(user.id), 8000);
    return () => clearInterval(t);
  }, [user, fetchConversations, connectRealtime]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, activeThread]);

  const submit = useCallback(async () => {
    if (!user || !activeThread || !draft.trim()) return;
    const ok = await sendMessage(user.id, activeThread.id, draft);
    if (ok) setDraft("");
  }, [user, activeThread, draft, sendMessage]);

  /* ---------- ورود نشده ---------- */
  if (!user) {
    return (
      <div className="max-w-md mx-auto py-16 text-center">
        <span className="inline-grid w-16 h-16 rounded-2xl digi-gradient/15 bg-digi/10 place-items-center mb-4">
          <MessageCircle className="w-8 h-8 text-digi" />
        </span>
        <h2 className="font-extrabold text-lg mb-2">پیام‌های من</h2>
        <p className="text-sm text-muted-foreground mb-5 leading-6">
          برای گفتگو با فروشندگان و مشاهده پیام‌های خود، ابتدا وارد حساب کاربری شوید.
        </p>
        <Button onClick={() => setAuthOpen(true)} className="digi-gradient text-white hover:opacity-90">
          ورود | ثبت‌نام
        </Button>
      </div>
    );
  }

  /* ---------- ترد باز ---------- */
  if (activeThread) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="rounded-2xl border border-border bg-card overflow-hidden">
          {/* هدر ترد */}
          <div className="flex items-center gap-3 p-3.5 border-b border-border bg-secondary/30">
            <button
              onClick={closeThread}
              className="p-2 rounded-lg hover:bg-secondary"
              aria-label="بازگشت به لیست"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
            </button>
            <span className="w-10 h-10 rounded-xl digi-gradient/15 bg-digi/10 grid place-items-center text-xl shrink-0">
              {activeThread.sellerLogo}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-sm truncate">{activeThread.sellerName}</p>
              {activeThread.productTitle && (
                <p className="text-[11px] text-muted-foreground truncate">درباره: {activeThread.productTitle}</p>
              )}
            </div>
            <span className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              زنده
            </span>
          </div>

          {/* پیام‌ها */}
          <div ref={scrollRef} className="p-4 space-y-3 min-h-[320px] max-h-[50vh] overflow-y-auto">
            {messages.length === 0 && (
              <p className="text-center text-xs text-muted-foreground py-8">گفتگو را آغاز کنید…</p>
            )}
            {messages.map((m) => {
              const mine = m.senderType === "buyer";
              return (
                <div key={m.id} className={cn("flex", mine ? "justify-start" : "justify-end")}>
                  <div
                    className={cn(
                      "max-w-[78%] rounded-2xl px-3.5 py-2.5 text-xs leading-5 shadow-sm",
                      mine
                        ? "digi-gradient text-white rounded-ss-md"
                        : "bg-secondary text-foreground rounded-se-md"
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

          {/* ورودی */}
          <div className="p-3 border-t border-border flex items-center gap-2">
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && submit()}
              placeholder="پیام خود را بنویسید…"
              className="h-11 text-sm bg-background"
            />
            <Button
              onClick={submit}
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
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="font-extrabold text-lg flex items-center gap-2">
            <MessageCircle className="w-5 h-5 text-digi" />
            پیام‌های من
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            گفتگوهای زنده با فروشندگان دیجی‌استور
            {totalUnread > 0 && (
              <span className="ms-1.5 text-digi font-bold">({fa(totalUnread)} پیام جدید)</span>
            )}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card overflow-hidden">
        {!loaded ? (
          <div className="p-10 text-center text-muted-foreground text-sm">در حال بارگذاری…</div>
        ) : conversations.length === 0 ? (
          <div className="py-6">
            <EmptyState text="هنوز گفتگویی ندارید" />
            <div className="text-center pb-6">
              <Button
                variant="outline"
                onClick={() => navigate({ type: "sellers" })}
                className="gap-1.5 text-xs h-9"
              >
                <Store className="w-4 h-4" />
                مشاهده فروشندگان دیجی‌استور
              </Button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {conversations.map((c) => (
              <button
                key={c.id}
                onClick={() => openThread(user.id, c.id)}
                className="w-full flex items-center gap-3 p-3.5 hover:bg-secondary/40 transition-colors text-right"
              >
                <span className="relative w-11 h-11 rounded-xl bg-digi/10 grid place-items-center text-xl shrink-0">
                  {c.sellerLogo}
                  {c.unread > 0 && (
                    <span className="absolute -top-1 -end-1 min-w-5 h-5 px-1 rounded-full digi-gradient text-white text-[10px] font-bold grid place-items-center">
                      {fa(c.unread)}
                    </span>
                  )}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="flex items-center justify-between gap-2">
                    <b className="text-sm truncate">{c.sellerName}</b>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {new Date(c.lastMessageAt).toLocaleDateString("fa-IR", { month: "short", day: "numeric" })}
                    </span>
                  </span>
                  <span className="block text-xs text-muted-foreground truncate mt-0.5">{c.lastMessage}</span>
                  {c.productTitle && (
                    <span className="block text-[10px] text-muted-foreground/70 truncate mt-0.5">درباره: {c.productTitle}</span>
                  )}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ================================================================
   دیالوگ چت با فروشنده — از صفحه محصول باز می‌شود
   ================================================================ */
export function SellerChatDialog({
  open,
  onOpenChange,
  sellerId,
  sellerName,
  sellerLogo,
  productId,
  productTitle,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sellerId: string;
  sellerName: string;
  sellerLogo: string;
  productId?: string | null;
  productTitle?: string | null;
}) {
  const user = useAuth((s) => s.user);
  const { activeThread, messages, sending } = useChat();
  const startConversation = useChat((s) => s.startConversation);
  const openThread = useChat((s) => s.openThread);
  const closeThread = useChat((s) => s.closeThread);
  const sendMessage = useChat((s) => s.sendMessage);
  const connectRealtime = useChat((s) => s.connectRealtime);
  const [startError, setStartError] = useState("");
  const [draft, setDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const starting = open && !activeThread && !startError;

  useEffect(() => {
    if (!open || !user) return;
    // کانال بلادرنگ — پاسخ فروشنده همان لحظه (بدون انتظار برای poll)
    connectRealtime(user.id);
    let cancelled = false;
    let poll: ReturnType<typeof setInterval> | null = null;
    let stopPoll: ReturnType<typeof setTimeout> | null = null;
    startConversation(user.id, sellerId, productId).then((convId) => {
      if (cancelled) return;
      if (!convId) {
        setStartError("شروع گفتگو ناموفق بود — دوباره تلاش کنید");
        return;
      }
      openThread(user.id, convId);
      poll = setInterval(() => openThread(user.id, convId), 5000);
      stopPoll = setTimeout(() => { if (poll) clearInterval(poll); }, 5 * 60 * 1000);
    });
    return () => {
      cancelled = true;
      if (poll) clearInterval(poll);
      if (stopPoll) clearTimeout(stopPoll);
      setStartError("");
      closeThread();
    };
  }, [open, user, sellerId, productId, startConversation, openThread, closeThread, connectRealtime]);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages]);

  const submit = async () => {
    if (!user || !activeThread || !draft.trim()) return;
    const ok = await sendMessage(user.id, activeThread.id, draft);
    if (ok) setDraft("");
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4" dir="rtl">
      <div className="absolute inset-0 bg-black/50" onClick={() => onOpenChange(false)} />
      <div className="relative w-full max-w-md rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* هدر */}
        <div className="flex items-center gap-3 p-3.5 border-b border-border bg-secondary/30">
          <span className="w-10 h-10 rounded-xl bg-digi/10 grid place-items-center text-xl shrink-0">
            {sellerLogo}
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-bold text-sm truncate">گفتگو با {sellerName}</p>
            <p className="text-[10px] text-muted-foreground flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              پاسخ‌گویی معمولاً کمتر از چند ساعت
            </p>
          </div>
          <button
            onClick={() => onOpenChange(false)}
            className="p-2 rounded-lg hover:bg-secondary text-muted-foreground"
            aria-label="بستن"
          >
            ✕
          </button>
        </div>

        {productTitle && (
          <p className="px-4 py-2 text-[11px] text-muted-foreground bg-secondary/20 border-b border-border/60 truncate">
            درباره کالا: {productTitle}
          </p>
        )}

        {/* پیام‌ها */}
        <div ref={scrollRef} className="p-4 space-y-3 min-h-[240px] max-h-[45vh] overflow-y-auto">
          {starting ? (
            <div className="py-10 text-center">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-digi" />
              <p className="text-xs text-muted-foreground mt-2">در حال آماده‌سازی گفتگو…</p>
            </div>
          ) : startError ? (
            <div className="py-8 text-center">
              <p className="text-xs text-digi mb-3">{startError}</p>
              <button onClick={() => setStartError("")} className="text-xs font-bold text-digi underline">تلاش مجدد</button>
            </div>
          ) : messages.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-xs text-muted-foreground">سلام! هر سوالی درباره این کالا دارید بپرسید 👋</p>
            </div>
          ) : (
            messages.map((m) => {
              const mine = m.senderType === "buyer";
              return (
                <div key={m.id} className={cn("flex", mine ? "justify-start" : "justify-end")}>
                  <div
                    className={cn(
                      "max-w-[80%] rounded-2xl px-3.5 py-2.5 text-xs leading-5 shadow-sm",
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
            })
          )}
        </div>

        {/* ورودی */}
        <div className="p-3 border-t border-border flex items-center gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && submit()}
            placeholder="پیام خود را بنویسید…"
            className="h-10 text-sm bg-background"
            disabled={!user || starting}
          />
          <Button
            onClick={submit}
            disabled={sending || !draft.trim() || starting}
            size="icon"
            className="w-10 h-10 shrink-0 digi-gradient text-white hover:opacity-90"
            aria-label="ارسال"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4 -scale-x-100" />}
          </Button>
        </div>
      </div>
    </div>
  );
}
