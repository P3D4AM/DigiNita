import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { getPaymentGateway, listGatewayStatuses, invalidateGatewayCredentialsCache } from "@/lib/payments";
import { writeGatewayCredentials } from "@/lib/payments/credentials";
import { formatPrice } from "@/lib/persian";

/* ================================================================
   /api/admin/payments — مدیریت پرداخت‌ها (Phase 3)

   GET  ?status=&gateway=&search=&page=  → لیست پرداخت‌ها + شمارش‌ها
        ?view=gateways                   → وضعیت/پیکربندی درگاه‌ها

   POST action=refund {paymentId, amount?}        → بازپرداخت از درگاه
        action=save-config {gateway, config}      → پیکربندی درگاه (Setting)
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
    console.error(e);
    return NextResponse.json({ error: "خطا در دریافت پرداخت‌ها" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const { action } = body;

    /* ---------- بازپرداخت از درگاه ---------- */
    if (action === "refund") {
      const { paymentId } = body;
      if (!paymentId) return NextResponse.json({ error: "شناسه پرداخت الزامی است" }, { status: 400 });

      const payment = await db.payment.findUnique({ where: { id: paymentId } });
      if (!payment) return NextResponse.json({ error: "پرداخت یافت نشد" }, { status: 404 });
      if (payment.status !== "verified") {
        return NextResponse.json(
          { error: "فقط پرداخت تأییدشده قابل بازپرداخت است", code: "NOT_VERIFIED" },
          { status: 409 }
        );
      }

      const already = payment.refundAmount || 0;
      const requested = Math.floor(Number(body.amount) > 0 ? Number(body.amount) : payment.amount - already);
      if (requested <= 0 || requested + already > payment.amount) {
        return NextResponse.json(
          { error: `مبلغ بازپرداخت نامعتبر است (باقیمانده قابل بازگشت: ${formatPrice(payment.amount - already)} تومان)` },
          { status: 400 }
        );
      }

      const gw = await getPaymentGateway(payment.gateway);
      if (!gw) return NextResponse.json({ error: "درگاه پرداخت ناشناخته است" }, { status: 400 });

      // فراخوانی درگاه — پول به کارت مشتری برمی‌گردد
      const refundResult = await gw.refundPayment({
        authority: payment.authority,
        reference: payment.reference,
        amount: requested,
        orderId: payment.orderId,
      });
      if (!refundResult.ok) {
        return NextResponse.json({ error: `بازپرداخت در درگاه ناموفق بود: ${refundResult.message}` }, { status: 502 });
      }

      const newRefunded = already + requested;
      const fully = newRefunded >= payment.amount;
      await db.payment.update({
        where: { id: payment.id },
        data: {
          status: fully ? "refunded" : "verified",
          refundAmount: newRefunded,
          refundedAt: fully ? new Date() : payment.refundedAt,
          reference: refundResult.reference || payment.reference,
          message: `بازپرداخت ${formatPrice(requested)} تومان از درگاه ${gw.name}`,
        },
      });

      return NextResponse.json({
        ok: true,
        refundedAmount: requested,
        totalRefunded: newRefunded,
        fullyRefunded: fully,
      });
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
        await writeGatewayCredentials(gid, incoming as import("@/lib/payments").GatewayCredentials);
      } catch (e: any) {
        const message = String(e?.message || "");
        if (message.includes("ENCRYPTION_KEY_MISSING")) {
          /* fail-closed: بدون کلید معتبر، plaintext ذخیره نمی‌شود */
          return NextResponse.json(
            { error: "کلید رمزنگاری (ENCRYPTION_KEY یا JWT_SECRET) تنظیم نیست — credentials درگاه فقط با کلید معتبر قابل ذخیره است", code: "ENCRYPTION_KEY_MISSING" },
            { status: 503 }
          );
        }
        console.error("[payments/save-config]", e);
        return NextResponse.json({ error: "ذخیره پیکربندی درگاه ناموفق بود" }, { status: 500 });
      }
      invalidateGatewayCredentialsCache();
      const statuses = await listGatewayStatuses();
      return NextResponse.json({ ok: true, gateways: statuses });
    }

    return NextResponse.json({ error: "action نامعتبر است" }, { status: 400 });
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "خطا در پردازش درخواست" }, { status: 500 });
  }
}
