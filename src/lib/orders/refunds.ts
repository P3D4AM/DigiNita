/* ================================================================
   Phase 2.2 مالی — دفتر بازپرداخت (Refund Ledger)

   مشکلات مسیر قدیمی admin/payments (action=refund):
     ۱) سقف بازپرداخت بیرون از تراکنش خوانده می‌شد → دو درخواست
        همزمان هر دو «باقیمانده» را می‌دیدند و از سقف می‌گذشتند.
     ۲) فراخوانی درگاه قبل از هرگونه ثبت/رزرو → در Timeout هیچ
        اثری نمی‌ماند و «تلاش مجدد» یعنی بازپرداخت دوباره در بانک.
     ۳) Idempotency-Key وجود نداشت → تکرار درخواست = پول دوباره.
     ۴) سفارش/موجودی/کیف پول پس از بازپرداخت کامل هماهنگ نمی‌شد.

   طراحی جدید — سه فاز جدا:
     فاز ۱ (تراکنش کوتاه): «رزرو سقف» با claim اتمیک روی Payment:
        UPDATE Payment SET refundAmount = refundAmount + X
        WHERE id=? AND status='verified'
          AND refundAmount + X <= amount
        + ساخت ردیف Refund(pending). فقط یک برنده؛ بازنده CAP_EXCEEDED.
     فاز ۲ (خارج تراکنش): فراخوانی درگاه — timeout بانک هیچ‌وقت
        تراکنش DB را باز نگه نمی‌دارد.
     فاز ۳ (تراکنش کوتاه): تعیین تکلیف:
        - ok                         → success (+ در بازپرداخت کامل:
                                     Payment=refunded + لغو سفارش +
                                     آزادسازی موجودی)
        - رد صریح بانک (rejected)    → failed + «آزادسازی رزرو»
        - خطای شبکه/وقت‌گذشت(timeout)→ needs_reconciliation و رزرو
                                     «نگه‌داشته» می‌ماند تا تطبیق
                                     مدیر؛ درخواست جدید تا روشن شدن
                                     وضعیت قابل رزرو نیست (سقف پر).
   ================================================================ */

import { db } from "@/lib/db";
import { getPaymentGateway } from "@/lib/payments";
import type { PaymentGateway } from "@/lib/payments/types";
import { cancelOrderAfterFullRefund, withLifecycleTxRetry } from "./lifecycle";
import { structLog } from "@/lib/logger";

export type RefundStatus = "pending" | "success" | "failed" | "needs_reconciliation";

export interface RefundOutcome {
  ok: boolean;
  /** true = درخواست تکراری (idemKey) یا همزمانِ قبلاً تعیین‌تکلیف‌شده */
  duplicate: boolean;
  code: string;
  message: string;
  refundId?: string;
  status?: RefundStatus;
  refundedAmount?: number;
  totalRefunded?: number;
  remaining?: number;
  fullyRefunded?: boolean;
  orderId?: string | null;
  paymentId?: string;
}

export class RefundError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 409, code = "REFUND_ERROR") {
    super(message);
    this.name = "RefundError";
    this.status = status;
    this.code = code;
  }
}

/** ترجمه وضعیت ردیف Refund به خروجی یکسان */
async function outcomeForRefund(refund: any, extra?: Partial<RefundOutcome>): Promise<RefundOutcome> {
  const payment = refund.paymentId
    ? await db.payment.findUnique({ where: { id: refund.paymentId }, select: { amount: true, refundAmount: true, orderId: true, status: true } })
    : null;
  const total = payment?.refundAmount ?? refund.amount;
  return {
    ok: refund.status === "success",
    duplicate: true,
    code:
      refund.status === "success" ? "REFUND_SUCCEEDED"
      : refund.status === "failed" ? "REFUND_FAILED"
      : refund.status === "needs_reconciliation" ? "REFUND_NEEDS_RECONCILIATION"
      : "REFUND_IN_PROGRESS",
    message:
      refund.status === "success" ? "این درخواست بازپرداخت قبلاً با موفقیت انجام شده است"
      : refund.status === "failed" ? `درخواست بازپرداخت قبلاً ناموفق بوده است: ${refund.message || ""}`
      : refund.status === "needs_reconciliation" ? "این بازپرداخت در انتظار تطبیق با درگاه است (سرنوشت پول نامشخص)"
      : "این درخواست بازپرداخت در حال انجام است",
    refundId: refund.id,
    status: refund.status,
    refundedAmount: refund.amount,
    totalRefunded: total,
    remaining: Math.max(0, (payment?.amount ?? refund.amount) - total),
    fullyRefunded: payment ? total >= payment.amount : false,
    orderId: payment?.orderId ?? null,
    paymentId: refund.paymentId,
    ...extra,
  };
}

/** درگاه‌هایی که Reversal آن‌ها فقط «کل» تراکنش را برمی‌گرداند */
const FULL_ONLY_GATEWAYS = new Set(["mellat"]);

/* ----------------------------------------------------------------
   بازپرداخت از درگاه — مسیر واحد ادمین

   پارامتر gateway فقط برای تزریق در تست استفاده می‌شود؛ مسیر
   واقعی آن را از رجیستری می‌گیرد.
   ---------------------------------------------------------------- */
export async function processGatewayRefund(params: {
  paymentId: string;
  /** پیش‌فرض = کل باقی‌مانده قابل بازگشت */
  amount?: number | null;
  actorId?: string | null;
  reason?: string | null;
  /** کلید Idempotency (هدر Idempotency-Key یا بدنه) — یکتا در سطح سیستم */
  idemKey?: string | null;
  /** تزریق درگاه (تست) */
  gateway?: PaymentGateway;
}): Promise<RefundOutcome> {
  const { paymentId, actorId = null, reason = null, idemKey = null } = params;

  /* ---------- ۰) Idempotency — همان کلید، همان نتیجه ---------- */
  if (idemKey) {
    const existing = await db.refund.findUnique({ where: { idemKey } });
    if (existing) return outcomeForRefund(existing);
  }

  /* ---------- ۱) اعتبارسنجی اولیه (بدون رزرو) ---------- */
  const payment = await db.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new RefundError("پرداخت یافت نشد", 404, "PAYMENT_NOT_FOUND");

  if (payment.status !== "verified") {
    if (payment.status === "refunded") {
      throw new RefundError("این پرداخت قبلاً به‌طور کامل بازگردانده شده است", 409, "ALREADY_FULLY_REFUNDED");
    }
    throw new RefundError("فقط پرداخت تأییدشده (verified) قابل بازپرداخت است", 409, "NOT_VERIFIED");
  }

  if (payment.purpose !== "order" || !payment.orderId) {
    /* شارژ کیف پول: مانده کیف پول در verify اعتبار گرفته؛ بازگشت
       کارتی بدون بدهکار کردن کیف پول = ناخالصی دفتر کل → رد. */
    throw new RefundError(
      "بازپرداخت فقط برای پرداخت‌های «سفارش» تعریف شده است — برای شارژ کیف پول از مسیر تناظر دستی استفاده کنید",
      409, "REFUND_NOT_APPLICABLE"
    );
  }

  const remaining = payment.amount - (payment.refundAmount || 0);
  const requested = Math.floor(
    params.amount == null ? remaining : Number(params.amount)
  );
  if (remaining <= 0) {
    throw new RefundError("باقیمانده قابل بازگشتی برای این پرداخت وجود ندارد", 409, "NO_REMAINING");
  }
  if (!Number.isFinite(requested) || requested <= 0) {
    throw new RefundError("مبلغ بازپرداخت باید عددی مثبت باشد", 400, "INVALID_AMOUNT");
  }
  if (requested > remaining) {
    throw new RefundError(
      `مبلغ بازپرداخت از باقی‌مانده (${remaining.toLocaleString("fa-IR")} تومان) بیشتر است`,
      400, "OVER_REFUND"
    );
  }
  if (FULL_ONLY_GATEWAYS.has(payment.gateway) && requested < payment.amount) {
    throw new RefundError(
      "درگاه ملت (bpReversalRequest) فقط بازگشت «کل» مبلغ تراکنش را پشتیبانی می‌کند — بازپرداخت جزئی ممکن نیست",
      400, "PARTIAL_NOT_SUPPORTED"
    );
  }

  /* ---------- ۲) درگاه — قبل از رزرو (شبکه بیرون تراکنش) ---------- */
  const gw = params.gateway ?? (await getPaymentGateway(payment.gateway));
  if (!gw) throw new RefundError("درگاه پرداخت ناشناخته است", 400, "GATEWAY_UNKNOWN");

  /* ---------- ۳) رزرو سقف + ردیف Refund — تراکنش کوتاه ----------
     claim اتمیک: refundAmount شرطی increment می‌شود؛ دو درخواست
     همزمان فقط اگر جمع‌شان در سقف جا شود هر دو رزرو می‌گیرند. */
  let refundRow: any;
  try {
    refundRow = await withLifecycleTxRetry(() =>
      db.$transaction(
        async (tx) => {
          const claim = await tx.payment.updateMany({
            where: {
              id: payment.id,
              status: "verified",
              refundAmount: { lte: payment.amount - requested },
            },
            data: { refundAmount: { increment: requested } },
          });
          if (claim.count === 0) {
            /* رقابت یا پر شدن سقف — وضعیت تازه را بخوان برای پیام درست */
            const fresh = await tx.payment.findUnique({
              where: { id: payment.id },
              select: { status: true, refundAmount: true, amount: true },
            });
            if (fresh && fresh.status !== "verified") {
              throw new RefundError("این پرداخت هم‌زمان در مسیر دیگری تکلیف یافت", 409, "NOT_VERIFIED");
            }
            throw new RefundError(
              `سقف بازپرداخت هم‌زمان پر شد (رزرو جاری: ${(fresh?.refundAmount ?? 0).toLocaleString("fa-IR")} از ${(fresh?.amount ?? payment.amount).toLocaleString("fa-IR")} تومان)`,
              409, "REFUND_CAP_EXCEEDED"
            );
          }
          const row = await tx.refund.create({
            data: {
              paymentId: payment.id,
              amount: requested,
              status: "pending",
              idemKey: idemKey || null,
              gateway: payment.gateway,
              actorId,
              reason,
            },
          });
          return row;
        },
        { timeout: 15000, maxWait: 10000 }
      )
    );
  } catch (e: any) {
    /* برخورد یکتایی idemKey = درخواست تکراری همزمان — نتیجهٔ همان کلید را برگردان */
    if (e?.code === "P2002" && idemKey && JSON.stringify(e?.meta?.target || "").includes("idemKey")) {
      const existing = await db.refund.findUnique({ where: { idemKey } });
      if (existing) return outcomeForRefund(existing);
    }
    if (e instanceof RefundError || e?.name === "RefundError") throw e;
    throw e;
  }

  /* ---------- ۴) فراخوانی درگاه — خارج از هر تراکنش ---------- */
  let result: Awaited<ReturnType<PaymentGateway["refundPayment"]>>;
  try {
    result = await gw.refundPayment({
      authority: payment.authority,
      reference: payment.reference,
      amount: requested,
      orderId: payment.orderId,
      paymentId: payment.id,
      gatewayOrderId: payment.gatewayOrderId,
      fullAmount: payment.amount,
    });
  } catch (e: any) {
    /* استثنای خام شبکه هم مثل timeout: نامشخص */
    result = { ok: false, reference: null, kind: "timeout", message: `خطای غیرمنتظره در فراخوانی درگاه: ${e?.message || e}` };
  }

  const raw = result.raw ? JSON.stringify(result.raw).slice(0, 4000) : null;

  /* ---------- ۵а) موفق — قطعی + هماهنگی سفارش/موجودی ---------- */
  if (result.ok) {
    return finalizeRefundSuccess({
      refundId: refundRow.id,
      gatewayRef: result.reference || null,
      message: result.message,
      raw,
      actorId,
    });
  }

  /* ---------- ۵ب) timeout/نامشخص — نیاز به تطبیق؛ رزرو می‌ماند ---------- */
  if (result.kind === "timeout" || result.kind == null) {
    await withLifecycleTxRetry(() =>
      db.$transaction(async (tx) => {
        await tx.refund.updateMany({
          where: { id: refundRow.id, status: "pending" },
          data: {
            status: "needs_reconciliation",
            message: result.message,
            raw,
            resolvedAt: null,
          },
        });
        await tx.orderEvent.create({
          data: {
            orderId: payment.orderId!,
            type: "return_refund",
            actorId,
            actorRole: actorId ? "admin" : "system",
            reason: reason || "بازپرداخت نامشخص (خطای شبکه درگاه)",
            note: `بازپرداخت ${requested.toLocaleString("fa-IR")} تومان در وضعیت «نیازمند تطبیق» — رزرو سقف نگه‌داشته شد`,
          },
        });
      })
    );
    structLog("error", "refund_needs_reconciliation", {
      route: "orders/refunds",
      paymentId: payment.id,
      refundId: refundRow.id,
      amount: requested,
      error: { message: result.message },
    });
    return {
      ok: false,
      duplicate: false,
      code: "REFUND_NEEDS_RECONCILIATION",
      message: `سرنوشت بازپرداخت در درگاه نامشخص است (${result.message}) — رزرو سقف نگه داشته شد تا تطبیق شود؛ تا روشن شدن وضعیت بازپرداخت جدیدی قابل ثبت نیست`,
      refundId: refundRow.id,
      status: "needs_reconciliation",
      refundedAmount: requested,
      totalRefunded: payment.refundAmount + requested,
      remaining: Math.max(0, payment.amount - (payment.refundAmount + requested)),
      fullyRefunded: payment.refundAmount + requested >= payment.amount,
      orderId: payment.orderId,
      paymentId: payment.id,
    };
  }

  /* ---------- ۵ج) رد صریح بانک — failed + آزادسازی رزرو ---------- */
  return finalizeRefundFailure({
    refundId: refundRow.id,
    message: result.message,
    raw,
    actorId,
    auto: true,
  });
}

/* ----------------------------------------------------------------
   قطعی‌سازی موفقیت — از مسیر موفق و reconcile مشترک است
   ---------------------------------------------------------------- */
async function finalizeRefundSuccess(params: {
  refundId: string;
  gatewayRef?: string | null;
  message?: string | null;
  raw?: string | null;
  actorId?: string | null;
}): Promise<RefundOutcome> {
  const { refundId, gatewayRef = null, message = null, raw = null, actorId = null } = params;

  const applied: { fully: boolean; orderId: string | null; total: number; amount: number } = {
    fully: false, orderId: null, total: 0, amount: 0,
  };

  await withLifecycleTxRetry(() =>
    db.$transaction(
      async (tx) => {
        const refund = await tx.refund.findUnique({ where: { id: refundId } });
        if (!refund) throw new RefundError("ردیف بازپرداخت یافت نشد", 404, "REFUND_NOT_FOUND");
        if (refund.status === "success") return; // قبلاً قطعی شده (idempotent)

        /* claim اتمیک ردیف — reconcile و مسیر موفق هر دو همین‌جا می‌رقصند */
        const claim = await tx.refund.updateMany({
          where: { id: refundId, status: { in: ["pending", "needs_reconciliation"] } },
          data: { status: "success", gatewayRef, message, raw, resolvedAt: new Date() },
        });
        if (claim.count === 0) return;

        const payment = await tx.payment.findUnique({ where: { id: refund.paymentId } });
        if (!payment) return;

        const total = payment.refundAmount || 0;
        const fully = total >= payment.amount;
        applied.fully = fully;
        applied.orderId = payment.orderId;
        applied.total = total;
        applied.amount = refund.amount;

        if (fully && payment.status === "verified") {
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: "refunded",
              refundedAt: new Date(),
              message: message || `بازپرداخت کامل ${payment.amount.toLocaleString("fa-IR")} تومان`,
            },
          });
        } else if (!fully) {
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              message: `بازپرداخت جزئی ${total.toLocaleString("fa-IR")} از ${payment.amount.toLocaleString("fa-IR")} تومان`,
            },
          });
        }

        if (payment.orderId) {
          await tx.orderEvent.create({
            data: {
              orderId: payment.orderId,
              type: "return_refund",
              actorId,
              actorRole: actorId ? "admin" : "system",
              reason: refund.reason || "بازپرداخت موفق از درگاه",
              note: `${refund.amount.toLocaleString("fa-IR")} تومان برگشت — جمع بازپرداخت ${total.toLocaleString("fa-IR")} از ${payment.amount.toLocaleString("fa-IR")}${fully ? " (کامل)" : ""}`,
            },
          });
        }
      },
      { timeout: 15000, maxWait: 10000 }
    )
  );

  /* بازپرداخت کامل سفارش آنلاین → لغو + آزادسازی موجودی (idempotent) */
  if (applied.fully && applied.orderId) {
    try {
      await cancelOrderAfterFullRefund({
        orderId: applied.orderId,
        paymentId: (await db.refund.findUnique({ where: { id: refundId } }))!.paymentId,
        refundTotal: applied.total,
        actor: { actorId, actorRole: actorId ? "admin" : "system" },
      });
    } catch (e) {
      /* لغو نشد (مثلاً مسیر همزمان جلو زد) — بازپرداخت قطعی است؛ خطا لاگ شد */
      structLog("error", "refund_cancel_order_failed", {
        route: "orders/refunds",
        refundId,
        orderId: applied.orderId,
        error: { message: (e as Error)?.message, stack: (e as Error)?.stack },
      });
    }
  }

  structLog("info", "refund_succeeded", {
    route: "orders/refunds",
    refundId,
    paymentId: (await db.refund.findUnique({ where: { id: refundId } }))?.paymentId,
    amount: applied.amount,
    total: applied.total,
    fully: applied.fully,
  });

  return {
    ok: true,
    duplicate: false,
    code: applied.fully ? "REFUNDED_FULL" : "REFUNDED_PARTIAL",
    message: applied.fully
      ? "بازپرداخت کامل ثبت شد؛ سفارش لغو و موجودی آزاد شد"
      : `بازپرداخت جزئی ${applied.amount.toLocaleString("fa-IR")} تومان ثبت شد`,
    refundId,
    status: "success",
    refundedAmount: applied.amount,
    totalRefunded: applied.total,
    remaining: 0,
    fullyRefunded: applied.fully,
    orderId: applied.orderId,
  };
}

/* ----------------------------------------------------------------
   قطعی‌سازی شکست — رد صریح بانک (خودکار) یا تطبیق مدیر
   رزرو سقف آزاد می‌شود (اتمیک، هرگز زیر صفر نمی‌رود).
   ---------------------------------------------------------------- */
async function finalizeRefundFailure(params: {
  refundId: string;
  message?: string | null;
  raw?: string | null;
  actorId?: string | null;
  /** true = رد خودکار درگاه؛ false = تصمیم مدیر پس از تطبیق */
  auto: boolean;
}): Promise<RefundOutcome> {
  const { refundId, message = null, raw = null, actorId = null, auto } = params;
  let released = 0;
  let paymentAmount = 0;

  await withLifecycleTxRetry(() =>
    db.$transaction(
      async (tx) => {
        const refund = await tx.refund.findUnique({ where: { id: refundId } });
        if (!refund) throw new RefundError("ردیف بازپرداخت یافت نشد", 404, "REFUND_NOT_FOUND");
        if (refund.status === "failed") return;

        const claim = await tx.refund.updateMany({
          where: { id: refundId, status: { in: ["pending", "needs_reconciliation"] } },
          data: { status: "failed", message, raw, resolvedAt: new Date() },
        });
        if (claim.count === 0) return;

        /* آزادسازی رزرو — شرط gte تضمین می‌کند هرگز منفی نشود و
           دوباره‌ آزادسازی ناممکن است (رفص failed دیگر claim نمی‌شود). */
        const rel = await tx.payment.updateMany({
          where: { id: refund.paymentId, refundAmount: { gte: refund.amount } },
          data: { refundAmount: { decrement: refund.amount } },
        });
        if (rel.count > 0) released = refund.amount;

        const payment = await tx.payment.findUnique({
          where: { id: refund.paymentId },
          select: { amount: true, orderId: true },
        });
        paymentAmount = payment?.amount ?? refund.amount;

        if (payment?.orderId) {
          await tx.orderEvent.create({
            data: {
              orderId: payment.orderId,
              type: "return_refund",
              actorId,
              actorRole: actorId ? "admin" : "system",
              reason: auto ? "بازپرداخت توسط درگاه رد شد" : "تطبیق مدیر: بازپرداخت انجام نشده بود",
              note: `رزرو ${refund.amount.toLocaleString("fa-IR")} تومان آزاد شد — ${message || ""}`.slice(0, 400),
            },
          });
        }
      },
      { timeout: 15000, maxWait: 10000 }
    )
  );

  structLog("info", "refund_failed", {
    route: "orders/refunds",
    refundId,
    released,
    auto,
  });

  const fresh = await db.payment.findUnique({
    where: { id: (await db.refund.findUnique({ where: { id: refundId } }))!.paymentId },
    select: { refundAmount: true, orderId: true },
  });

  return {
    ok: false,
    duplicate: false,
    code: auto ? "REFUND_REJECTED" : "REFUND_RECONCILED_FAILED",
    message: auto
      ? `بازپرداخت در درگاه ناموفق بود (پول حرکت نکرده است): ${message || ""}`
      : `تطبیق ثبت شد: بازپرداخت انجام نشده بود — رزرو ${released.toLocaleString("fa-IR")} تومان آزاد شد`,
    refundId,
    status: "failed",
    refundedAmount: 0,
    totalRefunded: fresh?.refundAmount ?? 0,
    remaining: Math.max(0, paymentAmount - (fresh?.refundAmount ?? 0)),
    fullyRefunded: false,
    orderId: fresh?.orderId ?? null,
  };
}

/* ----------------------------------------------------------------
   تطبیق بازپرداخت نامشخص — تصمیم مدیر پس از بررسی درگاه/بانک

   outcome="success": بانک پول را برگرانده (از پنل بانک تأیید شد)
   outcome="failed" : پول هرگز حرکت نکرده → رزرو آزاد می‌شود
   ---------------------------------------------------------------- */
export async function reconcileRefund(params: {
  refundId: string;
  outcome: "success" | "failed";
  actorId?: string | null;
  reason?: string | null;
  gatewayRef?: string | null;
}): Promise<RefundOutcome> {
  const { refundId, outcome, actorId = null, reason = null, gatewayRef = null } = params;

  const refund = await db.refund.findUnique({ where: { id: refundId } });
  if (!refund) throw new RefundError("ردیف بازپرداخت یافت نشد", 404, "REFUND_NOT_FOUND");
  if (refund.status !== "needs_reconciliation") {
    /* pending = درگاه هنوز در پروسه است؛ success/failed = قطعی شده */
    return outcomeForRefund(refund);
  }

  if (outcome === "success") {
    return finalizeRefundSuccess({
      refundId,
      gatewayRef,
      message: reason || "تطبیق مدیر: بانک بازپرداخت را تأیید کرد",
      actorId,
    });
  }
  return finalizeRefundFailure({
    refundId,
    message: reason || "تطبیق مدیر: پول برگردانده نشده بود",
    actorId,
    auto: false,
  });
}

/** لیست دفتر بازپرداخت یک پرداخت (UI/گزارش ادمین) */
export async function listPaymentRefunds(paymentId: string) {
  const refunds = await db.refund.findMany({
    where: { paymentId },
    orderBy: { createdAt: "desc" },
  });
  return refunds.map((r) => ({
    id: r.id,
    paymentId: r.paymentId,
    amount: r.amount,
    status: r.status,
    idemKey: r.idemKey,
    gateway: r.gateway,
    gatewayRef: r.gatewayRef,
    actorId: r.actorId,
    reason: r.reason,
    message: r.message,
    resolvedAt: r.resolvedAt?.toISOString() || null,
    createdAt: r.createdAt.toISOString(),
  }));
}
