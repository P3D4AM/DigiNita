import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { listGatewayStatuses, invalidateGatewayCredentialsCache } from "@/lib/payments";
import { writeGatewayCredentials } from "@/lib/payments/credentials";
import { processGatewayRefund, reconcileRefund, listPaymentRefunds, recoverStuckRefunds, RefundError } from "@/lib/orders/refunds";
import { runUnpaidOrderCleanup } from "@/lib/orders/cleanup";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   /api/admin/payments — مدیریت پرداخت‌ها (Phase 3 + 2.2 مالی)

   GET  ?status=&gateway=&search=&page=  → لیست پرداخت‌ها + شمارش‌ها
        ?view=gateways                   → وضعیت/پیکربندی درگاه‌ها
        ?view=refunds&paymentId=         → دفتر بازپرداخت یک پرداخت

   POST action=refund {paymentId, amount?, reason?}
        هدر Idempotency-Key (یا idemKey بدنه) → تکرار = همان نتیجه
        مسیر از lib/orders/refunds می‌گذرد: رزرو اتمیک سقف + دفتر
        Refund + جداکردن timeout (needs_reconciliation) از رد صریح.
   POST action=reconcile-refund {refundId, outcome: success|failed, reason}
        تعیین تکلیف بازپرداخت نامشخص پس از بررسی پنل بانک.
        reason (علت تصمیم) الزامی است — Audit قابل پیگیری.
   POST action=recover-refunds → بازیابی Outbox درخواست‌های معلق
        (pending با نتیجه درگاه ثبت‌شده) بدون تماس مجدد با بانک.
   POST action=cleanup-unpaid → اجرای دستی Cleanup سفارش‌های پرداخت‌نشده
   POST action=save-config {gateway, config} → پیکربندی درگاه (Setting)
   ================================================================ */

const STATUS_LABELS: Record<string, string> = {
  pending: "در انتظار",
  redirected: "در درگاه",
  success: "موفق (در تأیید)",
  failed: "ناموفق",
  verified: "تأییدشده",
  refunded: "بازپرداخت‌شده",
};

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sp = req.nextUrl.searchParams;

    /* ---------- نمای پیکربندی درگاه‌ها ---------- */
    if (sp.get("view") === "gateways") {
      const gateways = await listGatewayStatuses();
      return NextResponse.json({ gateways });
    }

    /* ---------- Phase 2.2 — دفتر بازپرداخت یک پرداخت ---------- */
    if (sp.get("view") === "refunds") {
      const paymentId = sp.get("paymentId") || "";
      if (!paymentId) return NextResponse.json({ error: "paymentId الزامی است" }, { status: 400 });
      const payment = await db.payment.findUnique({ where: { id: paymentId } });
      if (!payment) return NextResponse.json({ error: "پرداخت یافت نشد" }, { status: 404 });
      const refunds = await listPaymentRefunds(paymentId);
      /* فاز اصلاح نهایی — دفتر دوکاناله: قطعی/رزرو تفکیک می‌شود */
      const confirmed = payment.confirmedRefundAmount || 0;
      const reserved = Math.max(0, (payment.refundAmount || 0) - confirmed);
      return NextResponse.json({
        paymentId,
        amount: payment.amount,
        refundAmount: payment.refundAmount, /* مواجهه = رزرو + قطعی */
        confirmedRefundAmount: confirmed,
        reservedAmount: reserved,
        remaining: Math.max(0, payment.amount - (payment.refundAmount || 0)),
        status: payment.status,
        orderId: payment.orderId,
        refunds,
      });
    }

    const status = sp.get("status") || "";
    const gateway = sp.get("gateway") || "";
    const search = (sp.get("search") || "").trim();
    const page = Math.max(1, Number(sp.get("page")) || 1);
    const perPage = Math.min(100, Math.max(5, Number(sp.get("perPage")) || 15));

    const where: any = {};
    if (status) where.status = status;
    if (gateway) where.gateway = gateway;
    if (search) {
      where.OR = [
        { authority: { contains: search } },
        { reference: { contains: search } },
        { orderId: { contains: search } },
        { user: { is: { name: { contains: search } } } },
        { user: { is: { phone: { contains: search } } } },
      ];
    }

    const [total, payments, statusCounts, gatewaySums] = await Promise.all([
      db.payment.count({ where }),
      db.payment.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * perPage,
        take: perPage,
        include: {
          user: { select: { id: true, name: true, phone: true } },
          order: { select: { id: true, status: true, payable: true } },
        },
      }),
      db.payment.groupBy({ by: ["status"], _count: { _all: true } }),
      db.payment.groupBy({ by: ["gateway"], _count: { _all: true }, _sum: { amount: true } }),
    ]);

    const counts: Record<string, number> = { all: 0 };
    for (const row of statusCounts) {
      counts[row.status] = row._count._all;
      counts.all += row._count._all;
    }

    return NextResponse.json({
      payments: payments.map((p) => ({
        id: p.id,
        orderId: p.orderId,
        orderStatus: p.order?.status || null,
        purpose: p.purpose,
        gateway: p.gateway,
        amount: p.amount,
        authority: p.authority,
        reference: p.reference,
        status: p.status,
        statusLabel: STATUS_LABELS[p.status] || p.status,
        message: p.message,
        cardPan: p.cardPan,
        attemptNo: p.attemptNo,
        refundAmount: p.refundAmount,
        confirmedRefundAmount: p.confirmedRefundAmount,
        customer: p.user?.name || "—",
        customerPhone: p.user?.phone || "",
        verifiedAt: p.verifiedAt?.toISOString() || null,
        refundedAt: p.refundedAt?.toISOString() || null,
        createdAt: p.createdAt.toISOString(),
      })),
      total,
      page,
      perPage,
      pages: Math.ceil(total / perPage) || 1,
      counts,
      gatewaySums: gatewaySums.map((g) => ({
        gateway: g.gateway,
        count: g._count._all,
        sum: g._sum.amount || 0,
      })),
    });
  } catch (e) {
    logRouteError("/api/admin/payments", e);
    return NextResponse.json({ error: "خطا در دریافت پرداخت‌ها" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const { action } = body;

    /* ---------- بازپرداخت از درگاه — Phase 2.2 (دفتر + رزرو اتمیک) ---------- */
    if (action === "refund") {
      const { paymentId } = body;
      if (!paymentId) return NextResponse.json({ error: "شناسه پرداخت الزامی است" }, { status: 400 });

      /* Idempotency-Key: هدر استاندارد یا idemKey بدنه — تکرار درخواست
         با همان کلید همان نتیجه را برمی‌گرداند (بدون پول دوباره) */
      const idemKey =
        (req.headers.get("idempotency-key") || "").trim() ||
        (typeof body.idemKey === "string" ? body.idemKey.trim() : "") ||
        null;

      try {
        const outcome = await processGatewayRefund({
          paymentId: String(paymentId),
          amount: body.amount != null ? Number(body.amount) : null,
          actorId: admin.id,
          reason: typeof body.reason === "string" ? body.reason.slice(0, 500) : null,
          idemKey: idemKey && idemKey.length >= 8 ? idemKey : null,
        });
        return NextResponse.json(
          {
            ok: outcome.ok,
            duplicate: outcome.duplicate,
            code: outcome.code,
            message: outcome.message,
            refundId: outcome.refundId,
            refundStatus: outcome.status,
            refundedAmount: outcome.refundedAmount,
            totalRefunded: outcome.totalRefunded, /* قطعی (نه رزرو) */
            reservedAmount: outcome.reservedAmount,
            remaining: outcome.remaining,
            fullyRefunded: outcome.fullyRefunded,
          },
          { status: outcome.ok ? 200 : outcome.code === "REFUND_NEEDS_RECONCILIATION" ? 202 : 409 }
        );
      } catch (re: any) {
        if (re instanceof RefundError || re?.name === "RefundError") {
          return NextResponse.json({ error: re.message, code: re.code }, { status: re.status || 409 });
        }
        logRouteError("/api/admin/payments:refund", re, { action: "refund" });
        return NextResponse.json({ error: "خطای غیرمنتظره در بازپرداخت" }, { status: 500 });
      }
    }

    /* ---------- Phase 2.2 — تطبیق بازپرداخت نامشخص ---------- */
    if (action === "reconcile-refund") {
      const { refundId, outcome, reason } = body;
      if (!refundId || !["success", "failed"].includes(outcome)) {
        return NextResponse.json(
          { error: "refundId و outcome (success|failed) الزامی است" },
          { status: 400 }
        );
      }
      /* علت تصمیم الزامی است — Audit قابل پیگیری (فاز ۳) */
      const decisionReason = typeof reason === "string" ? reason.trim() : "";
      if (decisionReason.length < 5) {
        return NextResponse.json(
          { error: "ثبت «علت تصمیم» الزامی است — دست‌کمه ۵ کاراکتر توضیح پس از بررسی پنل بانک" },
          { status: 400 }
        );
      }
      try {
        const result = await reconcileRefund({
          refundId: String(refundId),
          outcome,
          actorId: admin.id,
          reason: decisionReason.slice(0, 500),
          gatewayRef: typeof body.gatewayRef === "string" ? body.gatewayRef.slice(0, 200) : null,
        });
        return NextResponse.json(
          {
            ok: result.ok,
            duplicate: result.duplicate,
            code: result.code,
            message: result.message,
            refundId: result.refundId,
            refundStatus: result.status,
            totalRefunded: result.totalRefunded,
            remaining: result.remaining,
          },
          { status: result.ok ? 200 : 409 }
        );
      } catch (re: any) {
        if (re instanceof RefundError || re?.name === "RefundError") {
          return NextResponse.json({ error: re.message, code: re.code }, { status: re.status || 409 });
        }
        logRouteError("/api/admin/payments:reconcile-refund", re, { action: "reconcile-refund" });
        return NextResponse.json({ error: "خطای غیرمنتظره در تطبیق" }, { status: 500 });
      }
    }

    /* ---------- فاز ۲ — بازیابی درخواست‌های معلق (Outbox/Recovery) ----------
       درخواست‌های pending با نتیجه درگاه ثبت‌شده را بدون تماس مجدد با
       بانک تعیین تکلیف می‌کند (پس از Crash/Restart). Idempotent. */
    if (action === "recover-refunds") {
      try {
        const report = await recoverStuckRefunds();
        return NextResponse.json({ ok: true, report });
      } catch (re: any) {
        logRouteError("/api/admin/payments:recover-refunds", re);
        return NextResponse.json({ error: "خطا در بازیابی درخواست‌های معلق" }, { status: 500 });
      }
    }

    /* ---------- Phase 2.2 — اجرای دستی Cleanup پرداخت‌نشده‌ها ---------- */
    if (action === "cleanup-unpaid") {
      const summary = await runUnpaidOrderCleanup();
      return NextResponse.json({ ok: summary.ok, summary });
    }

    /* ---------- ذخیره پیکربندی درگاه ----------
       Phase امنیتی: credentials فقط از لایه مرکزی credentials.ts
       می‌گذرد و با AES-256-GCM در DB ذخیره می‌شود — plaintext ممنوع.
       فیلد خالی = حفظ مقدار قبلی (merge). */
    if (action === "save-config") {
      const { gateway: gid, config } = body;
      if (!["saderat", "mellat", "aqaypardakht"].includes(gid)) {
        return NextResponse.json({ error: "درگاه نامعتبر است" }, { status: 400 });
      }
      const incoming: Record<string, string> = { mode: config?.mode === "real" ? "real" : "simulated" };
      for (const k of ["terminalId", "merchantId", "username", "password", "apiKey"] as const) {
        if (typeof config?.[k] === "string" && config[k].trim()) incoming[k] = config[k].trim();
      }
      try {
        await writeGatewayCredentials(gid, incoming as unknown as import("@/lib/payments").GatewayCredentials);
      } catch (e: any) {
        const message = String(e?.message || "");
        if (message.includes("ENCRYPTION_KEY_MISSING")) {
          /* fail-closed: بدون کلید معتبر، plaintext ذخیره نمی‌شود */
          return NextResponse.json(
            { error: "کلید رمزنگاری (ENCRYPTION_KEY — در Production مستقل و اجباری) تنظیم نیست — credentials درگاه فقط با کلید معتبر قابل ذخیره است", code: "ENCRYPTION_KEY_MISSING" },
            { status: 503 }
          );
        }
        logRouteError("/api/admin/payments:save-config", e, { action: "save-config" });
        return NextResponse.json({ error: "ذخیره پیکربندی درگاه ناموفق بود" }, { status: 500 });
      }
      invalidateGatewayCredentialsCache();
      const statuses = await listGatewayStatuses();
      return NextResponse.json({ ok: true, gateways: statuses });
    }

    return NextResponse.json({ error: "action نامعتبر است" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/payments", e);
    return NextResponse.json({ error: "خطا در پردازش درخواست" }, { status: 500 });
  }
}
