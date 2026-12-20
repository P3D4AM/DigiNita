import crypto from "crypto";
import { db } from "@/lib/db";
import { webhookSignature } from "@/lib/jwt";
import { decryptSecret, isEncrypted } from "@/lib/crypto/secretBox";
import { enqueue } from "@/lib/queue";
import { safeFetch, validateOutboundUrl } from "@/lib/ssrf";

/* ================================================================
   Webhooks — ارسال خودکار رویدادها به سیستم‌های خارجی
   الگوی استاندارد Stripe/GitHub:
   - امضای HMAC-SHA256 در هدر X-DigiStore-Signature (t=timestamp,v1=mac)
   - تحویل از صف پردازش با retry و backoff نمایی
   - حداکثر ۵ تلاش؛ سپس وضعیت failed (dead-letter قابل retry دستی)
   ================================================================ */

export interface WebhookEventDef {
  key: string;
  label: string;
  desc: string;
  group: string;
}

/** رجیستری رویدادهای قابل اشتراک */
export const WEBHOOK_EVENTS: WebhookEventDef[] = [
  { key: "order.placed", label: "ثبت سفارش", desc: "خریدار سفارشی ثبت کرد", group: "سفارش‌ها" },
  { key: "order.status_changed", label: "تغییر وضعیت سفارش", desc: "وضعیت سفارش توسط ادمین تغییر کرد", group: "سفارش‌ها" },
  { key: "order.cancelled", label: "لغو سفارش", desc: "سفارش لغو شد", group: "سفارش‌ها" },
  { key: "shipment.created", label: "ثبت مرسوله", desc: "مرسوله سفارش در سیستم پست ثبت شد", group: "حمل و نقل" },
  { key: "shipment.status_changed", label: "تغییر وضعیت مرسوله", desc: "وضعیت مرسوله به‌روزرسانی شد", group: "حمل و نقل" },
  { key: "return.requested", label: "درخواست مرجوعی", desc: "خریدار درخواست مرجوعی ثبت کرد", group: "مرجوعی" },
  { key: "return.status_changed", label: "تغییر وضعیت مرجوعی", desc: "مرحله بررسی مرجوعی تغییر کرد", group: "مرجوعی" },
  { key: "return.refunded", label: "بازپرداخت", desc: "وجه مرجوعی به مشتری برگشت داده شد", group: "مرجوعی" },
  { key: "wallet.credited", label: "شارژ کیف پول", desc: "کیف پول کاربر شارژ شد", group: "مالی" },
  { key: "loyalty.earned", label: "کسب امتیاز", desc: "کاربر امتیاز باشگاه مشتریان کسب کرد", group: "مالی" },
  { key: "settlement.paid", label: "پرداخت تسویه فروشنده", desc: "تسویه فروشنده پرداخت شد", group: "مالی" },
  { key: "seller.requested", label: "درخواست فروشندگی", desc: "کاربر جدید درخواست فروشندگی داد", group: "فروشندگان" },
  { key: "seller.approved", label: "تأیید فروشنده", desc: "درخواست فروشندگی تأیید شد", group: "فروشندگان" },
  { key: "seller.rejected", label: "رد فروشنده", desc: "درخواست فروشندگی رد شد", group: "فروشندگان" },
  { key: "seller.suspended", label: "غیرفعال‌سازی فروشنده", desc: "فروشگاه توسط مدیر غیرفعال شد", group: "فروشندگان" },
  { key: "user.registered", label: "ثبت‌نام کاربر", desc: "حساب کاربری جدید ساخته شد", group: "کاربران" },
  { key: "comment.created", label: "ثبت دیدگاه", desc: "دیدگاه جدید روی محصول ثبت شد", group: "محتوا" },
  { key: "question.created", label: "ثبت پرسش", desc: "پرسش جدید روی محصول ثبت شد", group: "محتوا" },
];

export const WEBHOOK_EVENT_KEYS = WEBHOOK_EVENTS.map((e) => e.key);

/** انتشار رویداد به همه endpointهای مشترک — از صف پردازش */
export async function dispatchWebhookEvent(event: string, data: Record<string, unknown>) {
  try {
    const endpoints = await db.webhookEndpoint.findMany({ where: { active: true } });
    const targets = endpoints.filter((ep) =>
      (ep.events || "").split(",").map((s) => s.trim()).includes(event)
    );
    if (!targets.length) return;

    for (const ep of targets) {
      const delivery = await db.webhookDelivery.create({
        data: {
          endpointId: ep.id,
          event,
          payload: JSON.stringify({
            id: `evt_${crypto.randomBytes(8).toString("hex")}`,
            event,
            createdAt: new Date().toISOString(),
            data,
          }),
          status: "queued",
        },
      });
      await enqueue("webhook.deliver", { deliveryId: delivery.id }, { priority: 4, maxAttempts: 2 });
    }
  } catch (e) {
    /* فاز ۵ — خطا با Redaction مرکزی ثبت می‌شود (نه console خام) */
    const { structLog, errorInfo } = await import("@/lib/logger");
    structLog("error", "webhook_dispatch_failed", { route: "lib/webhooks", error: errorInfo(e) });
  }
}

/** زمان‌بندی retry وب‌هوک — ۱د، ۵د، ۳۰د، ۲س، ۶س */
const WEBHOOK_BACKOFF_MS = [60_000, 300_000, 1_800_000, 7_200_000, 21_600_000];

/**
 * فرار اختیاری شبکه داخلی — فقط برای توسعه/تست گیرنده لوکال.
 * پیش‌فرض خاموش؛ در production هرگز فعال نشود.
 */
function ssrfAllowPrivateNetwork(): boolean {
  return process.env.SSRF_ALLOW_PRIVATE === "true" && process.env.NODE_ENV !== "production";
}

export { ssrfAllowPrivateNetwork };

/**
 * اعتبارسنجی مقصد وب‌هوک (SSRF Guard).
 * hostname + DNS resolve + IP — هر آدرس باید عمومی باشد.
 */
export async function isWebhookUrlAllowed(url: string): Promise<{
  ok: boolean;
  reason?: string;
}> {
  const check = await validateOutboundUrl(url, {
    allowPrivateNetwork: ssrfAllowPrivateNetwork(),
  });
  return check.ok ? { ok: true } : { ok: false, reason: check.reason };
}

/** تحویل یک WebhookDelivery — توسط کارگر صف اجرا می‌شود */
export async function deliverWebhook(deliveryId: string) {
  const delivery = await db.webhookDelivery.findUnique({ where: { id: deliveryId }, include: { endpoint: true } });
  if (!delivery || !delivery.endpoint) return { skipped: true };
  if (delivery.status === "success") return { already: true };

  const ep = delivery.endpoint;
  const payload = delivery.payload;
  const timestamp = Math.floor(Date.now() / 1000);
  /* Phase 6.5 — راز در DB رمزنگاری‌شده است؛ برای امضا باز می‌شود */
  const secret = decryptSecret(ep.secret);
  const signature = webhookSignature(secret, timestamp, payload);

  await db.webhookDelivery.update({
    where: { id: delivery.id },
    data: { status: "delivering", attempts: { increment: 1 } },
  });

  const started = Date.now();
  try {
    /* ---------- SSRF Guard: اعتبارسنجی مقصد قبل از هر ارسال ----------
       مقصدهای داخلی/loopback/link-local/metadata بلاک می‌شوند.
       DNS resolve می‌شود و IP pin می‌شود (ضد rebinding)؛
       redirect فقط با re-validation کامل دنبال می‌شود. */
    const guard = await validateOutboundUrl(ep.url, {
      allowPrivateNetwork: ssrfAllowPrivateNetwork(),
    });
    if (!guard.ok) {
      /* مقصد ناامن — بدون retry مستقیم dead می‌شود (تلاش مجدد بی‌معنی است) */
      await db.webhookDelivery.update({
        where: { id: delivery.id },
        data: {
          status: "failed",
          error: `SSRF_BLOCKED (${guard.reason}) — مقصد وب‌هوک داخلی/غیرمجاز است`,
          durationMs: Date.now() - started,
          nextRetryAt: null,
        },
      });
      return { ok: false, dead: true, ssrfBlocked: true, reason: guard.reason };
    }

    const res = await safeFetch(ep.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent": "DigiStore-Webhooks/1.0",
        "X-DigiStore-Event": delivery.event,
        "X-DigiStore-Delivery": delivery.id,
        "X-DigiStore-Signature": signature,
        "X-DigiStore-Timestamp": String(timestamp),
      },
      body: payload,
      timeoutMs: 10_000,
      maxBytes: 256 * 1024,
      /* redirect دنبال می‌شود اما هر مقصد جدید مجدداً اعتبارسنجی می‌شود */
      followRedirects: true,
      maxRedirects: 3,
      allowPrivateNetwork: ssrfAllowPrivateNetwork(),
    });
    const durationMs = Date.now() - started;
    const ok = res.status >= 200 && res.status < 300;

    if (ok) {
      await db.webhookDelivery.update({
        where: { id: delivery.id },
        data: { status: "success", responseStatus: res.status, durationMs, deliveredAt: new Date(), error: null, nextRetryAt: null },
      });
      return { ok: true, status: res.status, durationMs };
    }
    throw new Error(`پاسخ HTTP ${res.status} از endpoint`);
  } catch (e: any) {
    const attempts = delivery.attempts + 1;
    const dead = attempts >= 5;
    const backoff = WEBHOOK_BACKOFF_MS[Math.min(attempts - 1, WEBHOOK_BACKOFF_MS.length - 1)];
    await db.webhookDelivery.update({
      where: { id: delivery.id },
      data: {
        status: dead ? "failed" : "queued",
        error: String(e?.message || e).slice(0, 300),
        durationMs: Date.now() - started,
        nextRetryAt: dead ? null : new Date(Date.now() + backoff),
      },
    });
    /* خطای SSRF هرگز retry نمی‌شود */
    if (String(e?.message || e).includes("SSRF_BLOCKED")) {
      await db.webhookDelivery.update({
        where: { id: delivery.id },
        data: { status: "failed", error: String(e?.message || e).slice(0, 300), nextRetryAt: null },
      });
      return { ok: false, dead: true, ssrfBlocked: true, error: String(e?.message || e) };
    }
    // زمان‌بندی تلاش بعدی به‌صورت کار تأخیری جدید در صف
    if (!dead) {
      await enqueue("webhook.deliver", { deliveryId: delivery.id }, { delayMs: backoff, priority: 6, maxAttempts: 2 });
      return { ok: false, scheduled: true, retryInMs: backoff, error: String(e?.message || e) };
    }
    return { ok: false, dead: true, error: String(e?.message || e) };
  }
}

/** تست اتصال endpoint — رویداد ping */
export async function pingWebhookEndpoint(endpointId: string) {
  const ep = await db.webhookEndpoint.findUnique({ where: { id: endpointId } });
  if (!ep) return { error: "endpoint یافت نشد" };
  const delivery = await db.webhookDelivery.create({
    data: {
      endpointId: ep.id,
      event: "ping",
      payload: JSON.stringify({
        id: `evt_${crypto.randomBytes(8).toString("hex")}`,
        event: "ping",
        createdAt: new Date().toISOString(),
        data: { message: "وب‌هوک دیجی‌استور با موفقیت متصل شد ✅", time: new Date().toISOString() },
      }),
      status: "queued",
    },
  });
  await enqueue("webhook.deliver", { deliveryId: delivery.id }, { priority: 2, maxAttempts: 2 });
  return { deliveryId: delivery.id };
}
