"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { PageBuilderModule } from "@/components/admin/modules/PageBuilderModule";

/* ================================================================
   صفحه‌ساز — حالت تمام‌صفحه (تب جدید)
   بدون سایدبار ادمین؛ فقط ویرایشگر. احراز هویت از همان session
   فروشگاه (localStorage) خوانده می‌شود — نیازمند نقش مدیر است.
   ================================================================ */

function FullscreenBuilderInner() {
  const sp = useSearchParams();
  const initialSlug = sp.get("page") || undefined;
  const user = useAuth((s) => s.user);
  const [booting, setBooting] = useState(true);

  /* یک مکث کوتاه تا zustand-persist از localStorage بخواند */
  useEffect(() => {
    const t = setTimeout(() => setBooting(false), 300);
    return () => clearTimeout(t);
  }, []);

  if (booting) {
    return (
      <div className="h-screen grid place-items-center">
        <Loader2 className="w-8 h-8 animate-spin text-digi" />
      </div>
    );
  }

  if (!user || user.role !== "admin") {
    return (
      <div className="h-screen grid place-items-center p-6">
        <div className="max-w-sm w-full rounded-2xl border border-border bg-card p-8 text-center flex flex-col items-center gap-4">
          <span className="w-14 h-14 rounded-2xl bg-rose-500/10 text-rose-500 grid place-items-center">
            <ShieldAlert className="w-7 h-7" />
          </span>
          <h1 className="font-extrabold text-base">دسترسی مدیر لازم است</h1>
          <p className="text-xs text-muted-foreground leading-6">
            برای استفاده از صفحه‌ساز تمام‌صفحه، ابتدا با حساب مدیر وارد شوید.
          </p>
          <Link
            href="/admin"
            className="px-6 py-2.5 rounded-full digi-gradient text-white text-sm font-bold"
          >
            ورود به پنل مدیریت
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col overflow-hidden p-3 gap-2">
      <div className="flex-1 min-h-0 flex flex-col overflow-y-auto">
        <PageBuilderModule fullscreen initialSlug={initialSlug} />
      </div>
    </div>
  );
}

export default function FullscreenBuilderPage() {
  return (
    <Suspense
      fallback={
        <div className="h-screen grid place-items-center">
          <Loader2 className="w-8 h-8 animate-spin text-digi" />
        </div>
      }
    >
      <FullscreenBuilderInner />
    </Suspense>
  );
}
