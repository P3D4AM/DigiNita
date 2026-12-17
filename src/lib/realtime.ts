/* ================================================================
   Realtime Emitter — پل Next.js → سرویس WebSocket
   اعلان‌ها، چت و رویدادهای زنده از طریق socket.io به کلاینت‌ها
   push می‌شوند. فراخوانی fire-and-forget است؛ قطع سرویس WS
   هیچ‌وقت مسیر اصلی کسب‌وکار را نمی‌شکند (fallback: SSE/poll).

   ⚠️ امنیت (Phase 0): WS_INTERNAL_SECRET باید از متغیر محیطی بیاید.
   هیچ مقدار پیش‌فرضی وجود ندارد — اعتبارسنجی در بوت سرور
   (instrumentation.ts) انجام می‌شود و نبودنش سرور را متوقف می‌کند.
   ================================================================ */

const WS_INTERNAL_URL = process.env.WS_INTERNAL_URL || "http://127.0.0.1:3004";

export type RealtimeEvent =
  | "notification:new"
  | "chat:message"
  | "order:status"
  | "order:created"
  | "order:paid"
  | "queue:job";

/** ارسال رویداد به یک روم (user:{id} یا admins) */
export async function emitRealtime(room: string, event: RealtimeEvent, payload: unknown): Promise<void> {
  const internalSecret = process.env.WS_INTERNAL_SECRET;
  if (!internalSecret) {
    // بدون Secret معتبر هیچ رویدادی ارسال نمی‌شود (بوت سرور بدون آن متوقف است)
    return;
  }
  try {
    await fetch(`${WS_INTERNAL_URL}/emit`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-secret": internalSecret },
      body: JSON.stringify({ room, event, payload }),
      signal: AbortSignal.timeout(2500),
    });
  } catch {
    /* سرویس WS در دسترس نیست — کلاینت‌ها از SSE/poll استفاده می‌کنند */
  }
}

/** رویداد برای یک کاربر خاص */
export function emitToUser(userId: string, event: RealtimeEvent, payload: unknown) {
  return emitRealtime(`user:${userId}`, event, payload);
}

/** رویداد برای همه مدیران (داشبورد زنده) */
export function emitToAdmins(event: RealtimeEvent, payload: unknown) {
  return emitRealtime("admins", event, payload);
}
