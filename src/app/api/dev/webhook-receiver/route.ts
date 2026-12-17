import { NextRequest, NextResponse } from "next/server";
import { devApiEnabled } from "@/lib/runtimeFlags";
import { withApi } from "@/lib/logger";

/* ================================================================
   گیرنده تست وب‌هوک — POST /api/dev/webhook-receiver
   endpoint داخلی برای اثبات تحویل end-to-end در دمو:
     ۱) ثبت آخرین رویداد دریافتی در فایل لاگ
     ۲) پاسخ ۲۰۰ — امضای دریافتی را هم echo می‌کند

   Phase 7.3 — کل سطح /api/dev/* در production به‌صورت پیش‌فرض
   404 است (DEV_API_ENABLED=true برای فعال‌سازی صریح لازم است).
   ================================================================ */

const notFound = () =>
  NextResponse.json({ error: "Not Found" }, { status: 404 });

export const POST = withApi("/api/dev/webhook-receiver", async (req: NextRequest) => {
  if (!devApiEnabled()) return notFound();

  const body = await req.text();
  const signature = req.headers.get("x-digistore-signature");
  const event = req.headers.get("x-digistore-event");

  // پاسخ خطا برای تست retry (اگر ?fail=1)
  if (req.nextUrl.searchParams.get("fail") === "1") {
    return NextResponse.json({ received: false, note: "خطای شبیه‌سازی‌شده برای تست retry" }, { status: 500 });
  }

  return NextResponse.json({
    received: true,
    event,
    signature,
    bodyLength: body.length,
    at: new Date().toISOString(),
  });
});

export const GET = withApi("/api/dev/webhook-receiver", async () => {
  if (!devApiEnabled()) return notFound();
  return NextResponse.json({
    note: "این endpoint برای تست تحویل وب‌هوک است — POST بفرستید. ?fail=1 برای تست retry",
  });
});
