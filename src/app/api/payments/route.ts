import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/authenticate";
import { GATEWAYS } from "@/lib/gateways";
import { getPaymentGateway, paymentCallbackUrl } from "@/lib/payments";
import { nextGatewayOrderId } from "@/lib/payments/gatewayOrderId";
import { enforceRateLimit } from "@/lib/rateLimit";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   POST /api/payments — شروع/تلاش مجدد پرداخت آنلاین (Phase 3)

   بدنه: { orderId, gateway }
   - سفارش باید متعلق به کاربر توکن‌دار و در وضعیت awaiting_payment باشد
   - تلاش قبلی باز (pending/redirected) → failed (جایگزین شد)
   - رکورد Payment جدید (attemptNo++) + صدور نشست از درگاه
   هیچ Client-side چیزی سفارش را paid نمی‌کند — فقط Callback+verify.
   ================================================================ */

export const POST = withApi("/api/payments", async (req: NextRequest) => {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    /* Phase 6.3 — payment: ۱۰ پرداخت در دقیقه برای هر کاربر */
    const limited = await enforceRateLimit(req, "payment", { userId: user.id });
    if (limited) return limited;

    const { orderId, gateway } = await req.json();
    if (!orderId) return NextResponse.json({ error: "شناسه سفارش الزامی است" }, { status: 400 });

    const gwMeta = GATEWAYS.find((g) => g.id === gateway);
    if (!gwMeta) return NextResponse.json({ error: "درگاه پرداخت معتبر نیست" }, { status: 400 });

    const order = await db.order.findUnique({ where: { id: orderId } });
    if (!order) return NextResponse.json({ error: "سفارش یافت نشد" }, { status: 404 });
    if (order.userId !== user.id) {
      return NextResponse.json({ error: "این سفارش متعلق به شما نیست" }, { status: 403 });
    }
    if (order.status !== "awaiting_payment") {
      return NextResponse.json(
        { error: "این سفارش در انتظار پرداخت نیست", code: "NOT_AWAITING_PAYMENT" },
        { status: 409 }
      );
    }

    // تلاش‌های باز قبلی → failed (جایگزین شد)
    const stale = await db.payment.updateMany({
      where: { orderId: order.id, status: { in: ["pending", "redirected"] } },
      data: { status: "failed", message: "با تلاش جدید جایگزین شد" },
    });

    const lastAttempt = await db.payment.findFirst({
      where: { orderId: order.id },
      orderBy: { attemptNo: "desc" },
      select: { attemptNo: true },
    });

    /* ساخت نشست جدید با شناسه عددی پذیرنده (gatewayOrderId) —
       تصادم یکتایی (چندپروسه) با retry حل می‌شود */
    let payment: { id: string; attemptNo: number; expiresAt: Date | null; gatewayOrderId: number | null };
    for (let attempt = 0; ; attempt++) {
      try {
        payment = await db.payment.create({
          data: {
            userId: user.id,
            orderId: order.id,
            purpose: "order",
            gateway: gwMeta.id,
            amount: order.payable,
            status: "pending",
            attemptNo: (lastAttempt?.attemptNo || 0) + 1,
            expiresAt: new Date(Date.now() + 30 * 60 * 1000),
            gatewayOrderId: await nextGatewayOrderId(db),
          },
          select: { id: true, attemptNo: true, expiresAt: true, gatewayOrderId: true },
        });
        break;
      } catch (e: any) {
        const retryable =
          e?.code === "P2002" && JSON.stringify(e?.meta?.target || "").includes("gatewayOrderId");
        if (!retryable || attempt >= 4) throw e;
        await new Promise((res) => setTimeout(res, 40 + Math.random() * 120));
      }
    }

    const gw = await getPaymentGateway(gwMeta.id);
    if (!gw) {
      await db.payment.update({ where: { id: payment.id }, data: { status: "failed", message: "درگاه پیکربندی نشده است" } });
      return NextResponse.json({ error: "درگاه پرداخت در دسترس نیست" }, { status: 502 });
    }

    const creation = await gw.createPayment({
      paymentId: payment.id,
      orderId: order.id,
      amount: order.payable,
      callbackUrl: paymentCallbackUrl(gwMeta.id),
      description: `سفارش ${order.id.slice(-8)} دیجی‌استور`,
      mobile: user.phone,
      gatewayOrderId: payment.gatewayOrderId,
    });
    if (!creation.ok || !creation.authority) {
      await db.payment.update({
        where: { id: payment.id },
        data: { status: "failed", message: creation.message, raw: creation.raw ? JSON.stringify(creation.raw).slice(0, 4000) : null },
      });
      return NextResponse.json({ error: `صدور نشست پرداخت ناموفق بود: ${creation.message}`, code: "GATEWAY_CREATE_FAILED" }, { status: 502 });
    }

    await db.payment.update({
      where: { id: payment.id },
      data: { authority: creation.authority, status: "redirected", raw: creation.raw ? JSON.stringify(creation.raw).slice(0, 4000) : null },
    });

    return NextResponse.json({
      payment: {
        id: payment.id,
        status: "redirected",
        gateway: gwMeta.id,
        amount: order.payable,
        authority: creation.authority,
        gatewayOrderId: payment.gatewayOrderId,
        mode: gw.mode,
        redirectUrl: creation.redirectUrl,
        attemptNo: payment.attemptNo,
        expiresAt: payment.expiresAt?.toISOString(),
      },
      supersededAttempts: stale.count,
    });
  } catch (e) {
    logRouteError("/api/payments", e);
    return NextResponse.json({ error: "خطا در شروع پرداخت" }, { status: 500 });
  }
});
