"use client";

import { X } from "lucide-react";
import { useGamify } from "@/store/useGamify";

/* ================================================================
   توست‌های پاداش گیمیفیکیشن — گوشه پایین صفحه (فوق سبک)
   ================================================================ */

export function GamifyToasts() {
  const toasts = useGamify((s) => s.toasts);
  const dismiss = useGamify((s) => s.dismissToast);
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-4 left-4 z-[90] flex flex-col gap-2 max-w-[88vw] sm:max-w-sm" dir="rtl">
      {toasts.map((t) => (
        <button
          key={t.id}
          onClick={() => dismiss(t.id)}
          className="gamify-pop group flex items-center gap-2.5 bg-card/95 backdrop-blur border border-border shadow-xl rounded-2xl px-3.5 py-2.5 text-right hover:border-digi/40 transition-colors"
        >
          <span
            className="w-9 h-9 rounded-xl grid place-items-center text-lg shrink-0"
            style={{ background: `${t.color}1a`, border: `1px solid ${t.color}44` }}
          >
            {t.emoji}
          </span>
          <span className="text-xs font-bold text-foreground leading-5 flex-1 min-w-0">{t.text}</span>
          <X className="w-3.5 h-3.5 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
        </button>
      ))}
    </div>
  );
}
