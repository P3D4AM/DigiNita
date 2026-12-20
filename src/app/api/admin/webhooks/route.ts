import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/authGuards";
import { WEBHOOK_EVENTS, WEBHOOK_EVENT_KEYS, pingWebhookEndpoint } from "@/lib/webhooks";
import { generateWebhookSecret } from "@/lib/jwt";
import { enqueue } from "@/lib/queue";
import { encryptSecret, decryptSecret, maskSecret, encryptionKeySource } from "@/lib/crypto/secretBox";
import { validateOutboundUrl } from "@/lib/ssrf";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   مدیریت وب‌هوک‌ها — /api/admin/webhooks  (گارد JWT ادمین)
   GET  → رجیستری رویدادها + endpointها + deliveries + آمار
   POST → endpoint-save | endpoint-toggle | endpoint-delete |
          endpoint-rotate-secret | ping | retry-delivery

   Phase 6.5 — راز وب‌هوک با AES-256-GCM در DB رمزنگاری می‌شود؛
   در پاسخ‌ها فقط ماسک‌شده برمی‌گردد و مقدار خام فقط هنگام
   ساخت/بازتولید «یک‌بار» نمایش داده می‌شود.
   ================================================================ */

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  const url = req.nextUrl;
  const endpointId = url.searchParams.get("endpointId");
  const deliveryTab = url.searchParams.get("deliveries") || "all";

  const endpoints = await db.webhookEndpoint.findMany({
    orderBy: { createdAt: "desc" },
    include: { deliveries: { orderBy: { createdAt: "desc" }, take: 5 } },
  });

  // آمار تحویل
  const [totalDeliveries, successCount, failedCount, pendingCount] = await Promise.all([
    db.webhookDelivery.count(),
    db.webhookDelivery.count({ where: { status: "success" } }),
    db.webhookDelivery.count({ where: { status: "failed" } }),
    db.webhookDelivery.count({ where: { status: { in: ["queued", "delivering"] } } }),
  ]);
  const recentDeliveries = await db.webhookDelivery.findMany({
    where: endpointId ? { endpointId } : undefined,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { endpoint: { select: { name: true, url: true } } },
  });
  const filtered =
    deliveryTab === "all"
      ? recentDeliveries
      : recentDeliveries.filter((d) =>
          deliveryTab === "success" ? d.status === "success"
          : deliveryTab === "failed" ? d.status === "failed"
          : ["queued", "delivering"].includes(d.status)
        );

  return NextResponse.json({
    events: WEBHOOK_EVENTS,
    endpoints: endpoints.map((ep) => ({
      id: ep.id,
      name: ep.name,
      url: ep.url,
      /* Phase 6.5 — فقط ماسک؛ مقدار خام در DB رمزنگاری‌شده است */
      secretMasked: maskSecret(ep.secret),
      secretEncrypted: true,
      events: (ep.events || "").split(",").filter(Boolean),
      active: ep.active,
      createdAt: ep.createdAt.toISOString(),
      recentCount: ep.deliveries.length,
      lastDelivery: ep.deliveries[0]
        ? { status: ep.deliveries[0].status, at: ep.deliveries[0].createdAt.toISOString() }
        : null,
    })),
    deliveries: filtered.map((d) => ({
      id: d.id,
      endpointId: d.endpointId,
      endpointName: d.endpoint?.name || "—",
      event: d.event,
      status: d.status,
      attempts: d.attempts,
      responseStatus: d.responseStatus,
      durationMs: d.durationMs,
      error: d.error,
      payload: d.payload.length > 1200 ? d.payload.slice(0, 1200) + "…" : d.payload,
      nextRetryAt: d.nextRetryAt?.toISOString() || null,
      deliveredAt: d.deliveredAt?.toISOString() || null,
      createdAt: d.createdAt.toISOString(),
    })),
    stats: { totalDeliveries, successCount, failedCount, pendingCount },
    security: { secretAtRest: "AES-256-GCM", keySource: encryptionKeySource() },
  });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const { action } = body;

    /* ---------- ثبت/ویرایش endpoint ---------- */
    if (action === "endpoint-save") {
      const { id, name, url, events, active } = body;
      if (!name?.trim() || !url?.trim()) {
        return NextResponse.json({ error: "نام و آدرس URL الزامی است" }, { status: 400 });
      }
      if (!/^https?:\/\/.+/.test(url.trim())) {
        return NextResponse.json({ error: "آدرس URL نامعتبر است (باید با http/https شروع شود)" }, { status: 400 });
      }

      /* ---------- SSRF Guard — اعتبارسنجی مقصد هنگام ذخیره ----------
         مقصدهای داخلی (loopback/خصوصی/link-local/metadata) رد می‌شوند.
         توجه: اعتبارسنجی هنگام ذخیره کافی نیست — قبل از هر ارسال
         هم مجدداً انجام می‌شود (deliverWebhook). */
      const guard = await validateOutboundUrl(url.trim(), {
        allowPrivateNetwork: process.env.SSRF_ALLOW_PRIVATE === "true" && process.env.NODE_ENV !== "production",
      });
      if (!guard.ok) {
        return NextResponse.json(
          { error: `آدرس URL وب‌هوک مجاز نیست (${guard.reason}) — مقصدهای داخلی/خصوصی قابل استفاده نیستند`, code: "SSRF_BLOCKED" },
          { status: 400 }
        );
      }

      const validEvents = (events || []).filter((e: string) => WEBHOOK_EVENT_KEYS.includes(e));
      if (!validEvents.length) {
        return NextResponse.json({ error: "حداقل یک رویداد انتخاب کنید" }, { status: 400 });
      }
      if (id) {
        const updated = await db.webhookEndpoint.update({
          where: { id },
          data: {
            name: name.trim(),
            url: url.trim(),
            events: validEvents.join(","),
            ...(typeof active === "boolean" ? { active } : {}),
          },
        });
        return NextResponse.json({ ok: true, endpoint: { id: updated.id } });
      }
      const created = await db.webhookEndpoint.create({
        data: {
          name: name.trim(),
          url: url.trim(),
          /* Phase 6.5 — رمزنگاری در سکون */
          secret: encryptSecret(generateWebhookSecret()),
          events: validEvents.join(","),
          active: active !== false,
        },
      });
      /* راز خام فقط این یک‌بار برمی‌گردد (show once) */
      return NextResponse.json({ ok: true, endpoint: { id: created.id, secret: decryptSecret(created.secret), shownOnce: true } });
    }

    /* ---------- فعال/غیرفعال ---------- */
    if (action === "endpoint-toggle") {
      const { id } = body;
      const ep = await db.webhookEndpoint.findUnique({ where: { id } });
      if (!ep) return NextResponse.json({ error: "endpoint یافت نشد" }, { status: 404 });
      await db.webhookEndpoint.update({ where: { id }, data: { active: !ep.active } });
      return NextResponse.json({ ok: true, active: !ep.active });
    }

    /* ---------- حذف ---------- */
    if (action === "endpoint-delete") {
      const { id } = body;
      await db.webhookDelivery.deleteMany({ where: { endpointId: id } });
      await db.webhookEndpoint.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    /* ---------- بازتولید راز (secret rotation) ---------- */
    if (action === "endpoint-rotate-secret") {
      const { id } = body;
      const rawSecret = generateWebhookSecret();
      /* Phase 6.5 — راز جدید هم رمزنگاری‌شده ذخیره می‌شود */
      await db.webhookEndpoint.update({ where: { id }, data: { secret: encryptSecret(rawSecret) } });
      return NextResponse.json({ ok: true, secret: rawSecret, shownOnce: true });
    }

    /* ---------- تست اتصال ---------- */
    if (action === "ping") {
      const { id } = body;
      const r = await pingWebhookEndpoint(id);
      if (r.error) return NextResponse.json({ error: r.error }, { status: 404 });
      return NextResponse.json({ ok: true, ...r });
    }

    /* ---------- تلاش مجدد تحویل ناموفق ---------- */
    if (action === "retry-delivery") {
      const { id } = body;
      const d = await db.webhookDelivery.findUnique({ where: { id } });
      if (!d) return NextResponse.json({ error: "تحویل یافت نشد" }, { status: 404 });
      await db.webhookDelivery.update({
        where: { id },
        data: { status: "queued", attempts: 0, error: null, nextRetryAt: null },
      });
      await enqueue("webhook.deliver", { deliveryId: id }, { priority: 2, maxAttempts: 2 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/webhooks", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
