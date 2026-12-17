"use client";

import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/* ================================================================
   جزیره تب‌های محصول (Phase 5.2) — محتوای هر تب از سرور به‌صورت
   ReactNode پاس می‌شود؛ همه پنل‌ها در HTML نهایی موجودند (پنهان
   با hidden) تا خزنده‌ها توضیح/مشخصات/دیدگاه‌ها را کامل ببینند.
   ================================================================ */

export interface ProductTabSpec {
  id: string;
  label: string;
  content: ReactNode;
}

export function ProductTabs({ tabs }: { tabs: ProductTabSpec[] }) {
  const [tab, setTab] = useState(tabs[0]?.id);
  return (
    <div className="bg-card rounded-xl mb-5 overflow-hidden">
      <div className="flex items-center border-b border-border overflow-x-auto no-scrollbar" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              "shrink-0 px-5 py-3.5 text-sm transition-colors border-b-2",
              tab === t.id
                ? "border-digi text-digi font-bold"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tabs.map((t) => (
        <div key={t.id} role="tabpanel" hidden={tab !== t.id} className="p-4 sm:p-6">
          {t.content}
        </div>
      ))}
    </div>
  );
}
