"use client";

import { useEffect } from "react";
import { useAuth } from "@/store/useApp";
import { useRealtime } from "@/store/useRealtime";
import { useSiteMenus } from "@/store/useChat";
import { CartDrawer } from "@/components/digistore/CartDrawer";
import { AuthDialog } from "@/components/digistore/AuthDialog";
import { GamifyToasts } from "@/components/digistore/GamifyToasts";
import type { MenuItem } from "@/lib/types";

/* ================================================================
   Particles مشترک همه صفحات (Phase 5.1)
   در صفحات سروری، DigiStoreApp مانت نیست؛ این جزیره‌ی کلاینت همان
   Overlays سراسری (سبد، ورود، توست گیمیفیکیشن) + اتصال Realtime
   + هیدریشن منوها را فراهم می‌کند تا رفتار فروشگاه یکدست بماند.
   ================================================================ */

export function ClientOverlays({ initialMenus }: { initialMenus?: Record<string, MenuItem[]> }) {
  const authUser = useAuth((s) => s.user);
  const { loaded, fetchMenus } = useSiteMenus();

  /* اتصال Realtime (WebSocket با JWT) — هر زمان کاربر وارد باشد */
  useEffect(() => {
    if (authUser) {
      useRealtime.getState().connect();
    } else {
      useRealtime.getState().disconnect();
    }
  }, [authUser?.id]);

  /* منوهای سروری (کش‌شده) — بدون رفت‌وبرگشت اضافه؛ فقط در صورت نبود */
  useEffect(() => {
    if (!loaded && initialMenus && Object.values(initialMenus).some((v) => v?.length)) {
      useSiteMenus.setState({ menus: initialMenus as any, loaded: true });
    }
  }, [loaded, initialMenus]);

  return (
    <>
      <CartDrawer />
      <AuthDialog />
      <GamifyToasts />
    </>
  );
}
