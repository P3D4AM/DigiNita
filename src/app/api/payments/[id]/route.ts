import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/authenticate";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   GET /api/payments/[id] — وضعیت پرداخت برای Poll کلاینت (Phase 3)

   - فقط صاحب پرداخت یا ادمین
   - انقضای تنبل: نشست باز (pending/redirected) که expiresAt آن
     گذشته → failed («منقضی شد») بدون نیاز به cron
   ================================================================ */

export const GET = withApi("/api/payments/[id]", async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const { id } = await ctx.params;
    const payment = await db.payment.findUnique({
      where: { id },
      include: { order: { select: { id: true, status: true, payable: true } } },
    });
    if (!payment) return NextResponse.json({ error: "پرداخت یافت نشد" }, { status: 404 });

    if (payment.userId !== user.id && user.role !== "admin" && user.role !== "super_admin") {
      return NextResponse.json({ error: "این پرداخت متعلق به شما نیست" }, { status: 403 });
    }

    // انقضای تنبل نشست باز
    if (
      (payment.status === "pending" || payment.status === "redirected") &&
      payment.expiresAt &&
      payment.expiresAt < new Date()
    ) {
      await db.payment.update({
        where: { id: payment.id },
        data: { status: "failed", message: "مهلت پرداخت منقضی شد — دوباره تلاش کنید" },
      });
      payment.status = "failed";
      payment.message = "مهلت پرداخت منقضی شد — دوباره تلاش کنید";
    }

    return NextResponse.json({
      payment: {
        id: payment.id,
        orderId: payment.orderId,
        purpose: payment.purpose,
        gateway: payment.gateway,
        amount: payment.amount,
        authority: payment.authority,
        reference: payment.reference,
        status: payment.status,
        message: payment.message,
        cardPan: payment.cardPan,
        attemptNo: payment.attemptNo,
        expiresAt: payment.expiresAt?.toISOString() || null,
        verifiedAt: payment.verifiedAt?.toISOString() || null,
        refundedAt: payment.refundedAt?.toISOString() || null,
        refundAmount: payment.refundAmount,
        createdAt: payment.createdAt.toISOString(),
      },
      order: payment.order,
    });
  } catch (e) {
    logRouteError("/api/payments/[id]", e);
    return NextResponse.json({ error: "خطا در دریافت وضعیت پرداخت" }, { status: 500 });
  }
});
