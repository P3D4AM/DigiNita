"use client";

import { useEffect, useRef } from "react";
import {
  Award, Bell, CheckCheck, Package, RotateCcw, Store, Trash2, Truck, Wallet, Wifi, WifiOff, X,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { useNotifications } from "@/store/useNotifications";
import { formatPrice } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/* ================================================================
   زنگ اعلان‌های زنده — دکمه در هدر + پنل کشویی اعلان‌ها (SSE)
   ================================================================ */

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  package: Package,
  truck: Truck,
  "rotate-ccw": RotateCcw,
  wallet: Wallet,
  award: Award,
  store: Store,
  bell: Bell,
};

const TYPE_STYLES: Record<string, string> = {
  order: "bg-digi/10 text-digi",
  return: "bg-violet-500/10 text-violet-500",
  shipping: "bg-blue-500/10 text-blue-500",
  wallet: "bg-success/10 text-success",
  loyalty: "bg-amber-500/10 text-amber-500",
  gamify: "bg-fuchsia-500/10 text-fuchsia-500",
  seller: "bg-teal-500/10 text-teal-500",
  system: "bg-secondary text-muted-foreground",
};

function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "چند لحظه پیش";
  if (diff < 3600) return `${formatPrice(Math.floor(diff / 60))} دقیقه پیش`;
  if (diff < 86400) return `${formatPrice(Math.floor(diff / 3600))} ساعت پیش`;
  if (diff < 7 * 86400) return `${formatPrice(Math.floor(diff / 86400))} روز پیش`;
  return new Intl.DateTimeFormat("fa-IR", { month: "short", day: "numeric" }).format(new Date(iso));
}

export function NotificationsBell({ mobile = false }: { mobile?: boolean }) {
  const user = useAuth((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const { items, unread, connected, open, setOpen, connect, disconnect, markRead, markAllRead, lastNew, clearLastNew } =
    useNotifications();
  const panelRef = useRef<HTMLDivElement>(null);

  /* اتصال SSE هنگام ورود کاربر */
  useEffect(() => {
    if (user?.id) connect(user.id);
    else disconnect();
    return () => disconnect();
  }, [user?.id, connect, disconnect]);

  /* توست اعلان جدید در لحظه (زنده) */
  useEffect(() => {
    if (lastNew) {
      toast(lastNew.title, {
        description: lastNew.body || undefined,
        duration: 5000,
      });
      clearLastNew();
    }
  }, [lastNew, clearLastNew]);

  /* بستن پنل با کلیک بیرون */
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open, setOpen]);

  if (!user) return null;

  const onOpen = async (id: string, link?: string | null) => {
    markRead(user.id, id);
    setOpen(false);
    if (link === "orders") navigate({ type: "orders" });
    else if (link === "returns") navigate({ type: "returns" });
    else if (link === "wallet") navigate({ type: "wallet" });
    else if (link === "loyalty") navigate({ type: "loyalty" });
    else if (link === "gamification") navigate({ type: "gamification" });
    else if (link === "sellers") navigate({ type: "sellers" });
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        onClick={() => setOpen(!open)}
        className={cn(
          "relative rounded-lg hover:bg-secondary text-foreground transition-colors",
          mobile ? "w-full flex items-center gap-3 p-2.5" : "p-2"
        )}
        aria-label="اعلان‌ها"
        title="اعلان‌های زنده"
      >
        <span className="relative">
          <Bell className={cn("w-5 h-5", unread > 0 && "text-digi")} />
          {unread > 0 && (
            <span className="absolute -top-1 -left-1 min-w-4.5 h-4.5 px-1 rounded-full digi-gradient text-white text-[9px] font-bold flex items-center justify-center tnum animate-pulse">
              {formatPrice(Math.min(unread, 99))}
            </span>
          )}
        </span>
        {mobile && (
          <span className="flex-1 text-right text-sm font-medium flex items-center justify-between">
            اعلان‌ها
            {unread > 0 && <span className="text-[10px] text-digi font-bold">{formatPrice(unread)} جدید</span>}
          </span>
        )}
        {connected && (
          <span
            className={cn(
              "absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-success",
              mobile && "hidden"
            )}
            title="اتصال زنده فعال است"
          />
        )}
      </button>

      {/* ===== پنل اعلان‌ها ===== */}
      {open && (
        <div
          className={cn(
            "z-50 animate-in fade-in slide-in-from-top-1 duration-150",
            /* موبایل: پنل تمام‌عرض ثابت زیر هدر — مانع سرریز افقی viewport */
            "fixed inset-x-3 top-16 sm:absolute sm:inset-x-auto sm:left-0 sm:top-full sm:pt-2",
            mobile && "hidden"
          )}
        >
          <div className="w-full sm:w-[min(92vw,380px)] bg-popover border border-border rounded-xl shadow-2xl overflow-hidden">
            {/* هدر پنل */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-secondary/40">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-extrabold">اعلان‌ها</h3>
                <span
                  className={cn(
                    "flex items-center gap-1 text-[10px] font-bold rounded-full px-1.5 py-0.5",
                    connected ? "bg-success/10 text-success" : "bg-secondary text-muted-foreground"
                  )}
                >
                  {connected ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                  {connected ? "زنده" : "آفلاین"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {unread > 0 && (
                  <button
                    onClick={() => markAllRead(user.id)}
                    className="flex items-center gap-1 text-[11px] text-digi hover:bg-digi/10 rounded-lg px-2 py-1 transition-colors"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    خواندن همه
                  </button>
                )}
                <button
                  onClick={() => setOpen(false)}
                  className="p-1 rounded-lg hover:bg-secondary"
                  aria-label="بستن"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* لیست اعلان‌ها */}
            <div className="max-h-[min(420px,60dvh)] overflow-y-auto overscroll-contain">
              {items.length === 0 ? (
                <div className="py-12 text-center">
                  <Bell className="w-10 h-10 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-sm font-bold text-foreground mb-1">اعلانی ندارید</p>
                  <p className="text-xs text-muted-foreground">
                    وضعیت سفارش‌ها، مرسوله‌ها و مرجوعی‌ها اینجا نمایش داده می‌شود
                  </p>
                </div>
              ) : (
                items.map((n) => {
                  const Icon = ICONS[n.icon] || Bell;
                  return (
                    <button
                      key={n.id}
                      onClick={() => onOpen(n.id, n.link)}
                      className={cn(
                        "w-full flex gap-3 px-4 py-3 text-right border-b border-border/50 last:border-0 hover:bg-secondary/50 transition-colors",
                        !n.read && "bg-digi/[0.04]"
                      )}
                    >
                      <span
                        className={cn(
                          "w-9 h-9 rounded-full grid place-items-center shrink-0",
                          TYPE_STYLES[n.type] || TYPE_STYLES.system
                        )}
                      >
                        <Icon className="w-4.5 h-4.5" />
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-1.5">
                          <span className={cn("text-xs font-bold line-clamp-1 flex-1 text-right", !n.read ? "text-foreground" : "text-muted-foreground")}>
                            {n.title}
                          </span>
                          {!n.read && <span className="w-2 h-2 rounded-full digi-gradient shrink-0" />}
                        </span>
                        {n.body && (
                          <span className="block text-[11px] leading-5 text-muted-foreground line-clamp-2 mt-0.5">
                            {n.body}
                          </span>
                        )}
                        <span className="block text-[10px] text-muted-foreground/70 mt-1">{timeAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {/* فوتر پنل */}
            <div className="flex items-center justify-between px-4 py-2.5 border-t border-border bg-secondary/30 text-[10px] text-muted-foreground">
              <span className="flex items-center gap-1">
                <Trash2 className="w-3 h-3" />
                اعلان‌ها تا ۵۰ مورد اخیر نگه داشته می‌شوند
              </span>
              <span>{formatPrice(items.length)} اعلان</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** نسخه موبایل: لیست ساده اعلان‌ها برای منوی همبرگری (بدون پاپ‌اور) */
export function MobileNotificationsList() {
  const user = useAuth((s) => s.user);
  const { items, unread, connected, markRead, markAllRead } = useNotifications();

  if (!user) return null;

  return (
    <div className="border-t border-border pt-3 mt-3">
      <div className="flex items-center justify-between px-2 mb-2">
        <h4 className="text-xs font-extrabold flex items-center gap-1.5">
          <Bell className="w-3.5 h-3.5 text-digi" />
          اعلان‌ها
          {unread > 0 && (
            <span className="digi-gradient text-white text-[9px] rounded-full px-1.5 py-0.5 tnum">{formatPrice(unread)}</span>
          )}
          <span
            className={cn(
              "text-[9px] font-bold rounded-full px-1.5 py-0.5",
              connected ? "bg-success/10 text-success" : "bg-secondary text-muted-foreground"
            )}
          >
            {connected ? "زنده" : "آفلاین"}
          </span>
        </h4>
        {unread > 0 && (
          <button onClick={() => markAllRead(user.id)} className="text-[10px] text-digi font-bold">
            خواندن همه
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <p className="text-[11px] text-muted-foreground px-2 py-2">اعلانی ندارید</p>
      ) : (
        <div className="space-y-1 max-h-64 overflow-y-auto">
          {items.slice(0, 8).map((n) => {
            const Icon = ICONS[n.icon] || Bell;
            return (
              <button
                key={n.id}
                onClick={() => markRead(user.id, n.id)}
                className={cn(
                  "w-full flex gap-2.5 p-2 rounded-lg text-right",
                  n.read ? "opacity-60" : "bg-secondary/50"
                )}
              >
                <span className={cn("w-7 h-7 rounded-full grid place-items-center shrink-0", TYPE_STYLES[n.type] || TYPE_STYLES.system)}>
                  <Icon className="w-3.5 h-3.5" />
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[11px] font-bold line-clamp-1">{n.title}</span>
                  <span className="block text-[10px] text-muted-foreground line-clamp-1 mt-0.5">{n.body}</span>
                  <span className="block text-[9px] text-muted-foreground/60 mt-0.5">{timeAgo(n.createdAt)}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
