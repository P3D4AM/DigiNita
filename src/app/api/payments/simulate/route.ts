import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth/authenticate";
import { getPaymentGateway } from "@/lib/payments";
import { generateBankReference } from "@/lib/payments/simulate";
import { processPaymentCallback } from "@/lib/payments/callback";
import { rateLimit, tooManyRequests } from "@/lib/rateLimit";
import { simulatePaymentsEnabled } from "@/lib/runtimeFlags";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   POST /api/payments/simulate — «صفحه بانک» شبیه‌سازی‌شده (سندباکس)

   نقش PSP را ایفا می‌کند؛ دقیقاً مثل فرم واقعی بانک:
     ۱) فرم کارت/OTP را می‌گیرد (اعتبارسنجی ساختاری)
     ۲) بانک پرداخت را نتیجه‌گیری می‌کند
        - کارت منتهی به 0000 یا CVV=000 → شبیه‌سازی «پرداخت ناموفق»
        - هر کارت معتبر دیگر → پرداخت موفق در بانک
     ۳) بانک نتیجه را با Callback به فروشگاه می‌فرستد →
        processPaymentCallback (verify سروری + اعمال idempotent)

   سفارش فقط از مسیر Callback+verify نهایی می‌شود؛ این API خودش
   هرگز وضعیت سفارش/کیف پول را مستقیم تغییر نمی‌دهد.

   فقط حالت simulated — درگاه real این endpoint را نمی‌پذیرد.
   Phase 7 — kill-switch: SIMULATE_PAYMENTS=false → 404 کامل
   (برای استقرار واقعی با درگاه‌های واقعی).
   ================================================================ */

export const POST = withApi("/api/payments/simulate", async (req: NextRequest) => {
  if (!simulatePaymentsEnabled()) {
    return NextResponse.json({ error: "Not Found" }, { status: 404 });
  }
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    /* Phase 6.3 — OTP: حداکثر ۵ تلاش «ناموفق» در دقیقه برای هر کاربر
       (مثل بانک واقعی: کد درست سهمیه نمی‌سوزاند؛ فقط تلاش ناموفق شمرده می‌شود)
       اینجا فقط «بررسی» می‌کنیم (peek) — مصرف در نقطه خطا انجام می‌شود */
    const otpPeek = await rateLimit(req, "otp", { userId: user.id, consume: false });
    if (!otpPeek.allowed) return tooManyRequests(otpPeek);

    const { authority, card, otp } = await req.json();
    if (!authority) return NextResponse.json({ error: "شناسه پرداخت بانکی الزامی است" }, { status: 400 });

    /* OTP ساختاراً نامعتبر = تلاش ناموفق → سهمیه مصرف شد */
    if (String(otp || "").length < 5) {
      await rateLimit(req, "otp", { userId: user.id });
      return NextResponse.json({ error: "کد تأیید ۵ رقمی نامعتبر است" }, { status: 400 });
    }

    const payment = await db.payment.findUnique({
      where: { authority: String(authority) },
      include: { order: { select: { id: true, status: true } } },
    });
    if (!payment) return NextResponse.json({ error: "نشست پرداخت یافت نشد" }, { status: 404 });

    // فقط صاحب پرداخت می‌تواند در فرم بانک بپردازد
    if (payment.userId !== user.id) {
      return NextResponse.json({ error: "این نشست پرداخت متعلق به شما نیست" }, { status: 403 });
    }

    const gw = await getPaymentGateway(payment.gateway);
    if (!gw) return NextResponse.json({ error: "درگاه پرداخت ناشناخته است" }, { status: 400 });
    if (gw.mode !== "simulated") {
      return NextResponse.json(
        { error: "این درگاه واقعی است — پرداخت فقط از طریق بانک انجام می‌شود", code: "REAL_GATEWAY" },
        { status: 400 }
      );
    }

    // اعتبارسنجی فرم بانک
    const num = String(card?.num || "").replace(/\s|-/g, "");
    const cvv = String(card?.cvv || "");
    if (num.length !== 16) return NextResponse.json({ error: "شماره کارت باید ۱۶ رقم باشد" }, { status: 400 });
    if (!/^\d{2}$/.test(String(card?.month || "")) || !/^\d{2}$/.test(String(card?.year || ""))) {
      return NextResponse.json({ error: "تاریخ انقضا نامعتبر است" }, { status: 400 });
    }
    if (cvv.length < 3) return NextResponse.json({ error: "CVV2 نامعتبر است" }, { status: 400 });

    // نشست باید باز باشد
    if (payment.status !== "pending" && payment.status !== "redirected") {
      return NextResponse.json(
        { error: "این نشست پرداخت قبلاً بسته شده است", code: "SESSION_CLOSED", paymentStatus: payment.status },
        { status: 409 }
      );
    }
    if (payment.expiresAt && payment.expiresAt < new Date()) {
      await db.payment.update({
        where: { id: payment.id },
        data: { status: "failed", message: "مهلت پرداخت منقضی شد" },
      });
      return NextResponse.json({ error: "مهلت پرداخت منقضی شد", code: "EXPIRED" }, { status: 409 });
    }
    if (payment.order && ["paid", "shipped", "delivered"].includes(payment.order.status)) {
      return NextResponse.json(
        { error: "این سفارش قبلاً پرداخت شده است", code: "ORDER_NOT_PAYABLE" },
        { status: 409 }
      );
    }
    // سفارش «لغوشده» مجاز است: بانک واقعی هم ممکن است پول مشتری را بگیرد؛
    // Callback سروری مبلغ را خودکار به کیف پول برمی‌گرداند (رفund خودکار)

    /* ---- نتیجه‌گیری بانک (شبیه‌سازی) ---- */
    const bankDeclines = num.endsWith("0000") || cvv === "000";

    if (bankDeclines) {
      /* رد بانک = تلاش ناموفق → سهمیه OTP مصرف شد (ضد brute-force) */
      await rateLimit(req, "otp", { userId: user.id });
      // بانک پرداخت را رد کرد → Callback ناموفق به فروشگاه
      const outcome = await processPaymentCallback({
        gateway: payment.gateway,
        authority: payment.authority!,
        result: "failed",
        amount: payment.amount,
        message: "پرداخت توسط بانک انجام نشد (موجودی/خطای کارت)",
      });
      return NextResponse.json({
        ok: false,
        duplicate: outcome.duplicate,
        message: "پرداخت ناموفق بود — کارت دیگری را امتحان کنید یا سفارش را دوباره اقدام کنید",
        paymentId: payment.id,
      });
    }

    // پرداخت موفق در بانک → Callback موفق + مرجع بانکی
    const bankRef = generateBankReference(payment.gateway);
    const cardPan = `**** ${num.slice(-4)}`;
    const outcome = await processPaymentCallback({
      gateway: payment.gateway,
      authority: payment.authority!,
      result: "success",
      amount: payment.amount,
      reference: bankRef,
      cardPan,
      message: "پرداخت با موفقیت انجام شد",
    });

    return NextResponse.json({
      ok: outcome.ok,
      duplicate: outcome.duplicate,
      message: outcome.message,
      paymentId: payment.id,
      orderId: payment.orderId,
    });
  } catch (e) {
    logRouteError("/api/payments/simulate", e);
    return NextResponse.json({ error: "خطا در پردازش پرداخت" }, { status: 500 });
  }
});
