import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { CARRIERS, SHIPPING_METHODS } from "@/lib/shipping";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { verifyApiKey } from "@/lib/authGuards";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   حمل و نقل — سمت کاربر (هویت فقط از JWT — Phase 1.6)
   GET ?orderId= → مرسوله‌های یک سفارش (تایم‌لاین رهگیری)
   GET (بدون پارامتر) → رجیستری روش‌ها و شرکت‌های حمل
   ================================================================ */

function serialize(s: any) {
  return {
    id: s.id,
    orderId: s.orderId,
    userId: s.userId,
    carrierId: s.carrierId,
    trackingCode: s.trackingCode,
    status: s.status,
    events: JSON.parse(s.events || "[]"),
    cost: s.cost,
    estimatedFrom: s.estimatedFrom?.toISOString() || null,
    estimatedTo: s.estimatedTo?.toISOString() || null,
    createdAt: s.createdAt.toISOString(),
    updatedAt: s.updatedAt?.toISOString(),
  };
}

export async function GET(req: NextRequest) {
  // API Key (X-API-Key) — نرم‌افزارهای خارجی؛ کلید نامعتبر رد می‌شود
  const apiKey = req.headers.get("x-api-key");
  if (apiKey) {
    const k = await verifyApiKey(req);
    if (!k.ok) {
      return NextResponse.json({ error: "API Key نامعتبر یا غیرفعال است", code: "INVALID_API_KEY" }, { status: 401 });
    }
  }
  try {
    const orderId = req.nextUrl.searchParams.get("orderId");

    if (!orderId) {
      // بدون Authorization و بدون پارامتر → رجیستری عمومی روش‌های حمل
      const hasAuthHeader =
        req.headers.get("authorization") || req.headers.get("Authorization");
      if (!hasAuthHeader && !req.nextUrl.searchParams.get("userId")) {
        return NextResponse.json({ methods: SHIPPING_METHODS, carriers: CARRIERS });
      }
      // لیست مرسوله‌های کاربر — هویت فقط از JWT (Phase 1.6)
      const auth = await requireAuth(req);
      if (!auth.ok) return auth.response;
      const mismatch = identityMismatch(auth.user, req.nextUrl.searchParams.get("userId"));
      if (mismatch) return mismatch;

      const shipments = await db.shipment.findMany({
        where: { userId: auth.user.id },
        orderBy: { createdAt: "desc" },
      });
      return NextResponse.json({ shipments: shipments.map(serialize) });
    }

    // رهگیری با orderId — فقط صاحب سفارش (یا API Key معتبر) می‌بیند
    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      const auth = await requireAuth(req);
      if (!auth.ok) return auth.response;
      const order = await db.order.findFirst({
        where: { id: orderId, userId: auth.user.id },
        select: { id: true },
      });
      if (!order) {
        return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 });
      }
    }

    const shipments = await db.shipment.findMany({
      where: { orderId },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ shipments: shipments.map(serialize) });
  } catch (e) {
    logRouteError("/api/shipments", e);
    return NextResponse.json({ shipments: [] });
  }
}
