/* ================================================================
   دفتر بازپرداخت (Refund Ledger) — مدل دوکاناله

   ─── اصلاح بنیادی (فاز ۱) ─────────────────────────────────────
   Payment دو مقدار مستقل دارد:
     • refundAmount        → «مواجهه مالی» = رزروهای باز + قطعی.
       سقفِ claim اتمیک با همین مقدار تضمین می‌شود (رزرو بیش از
       مبلغ پرداخت ممکن نیست).
     • confirmedRefundAmount → «بازپرداخت قطعی» = فقط جمع Refundهایی
       که status=success دارند.
   قواعد الزامی:
     - فقط رسیدن «قطعی» به amount، وضعیت Payment را refunded می‌کند.
     - اگر مجموع قطعی < amount باشد، پرداخت refunded نمی‌شود؛ حتی
       اگر تمام مبلغ در درخواست‌های باز رزرو شده باشد.
     - رد بانک → فقط رزرو «همان درخواست» آزاد می‌شود.
     - Timeout → رزرو تا تطبیق نگه‌داشته می‌شود.
     - تطبیق موفق → مبلغ از «رزرو» به «قطعی» منتقل می‌شود.
     - تطبیق ناموفق → رزرو آزاد و مانده واقعی قابل رزرو مجدد.
     - همه انتقال‌ها اتمیک و Idempotent اند (claim شرطی روی ردیف
       Refund — دوبار قطعی/دوبار آزادسازی ممکن نیست).

   ─── یکپارچگی اتمیک (فاز ۲) ──────────────────────────────────
   نهایی‌سازی موفق — یعنی: Refund→success + افزایش قطعی + تعیین
   وضعیت Payment + لغو سفارش + آزادسازی موجودی — همه در «یک»
   تراکنش DB انجام می‌شود (cancelOrderAfterFullRefundTx با tx
   مشترک). شکست هر جزء = rollback کامل؛ ردیف با gatewayOutcome
   مناسب برای بازیابی می‌ماند (Outbox).

   ─── Outbox/Recovery ─────────────────────────────────────────
   Refund.gatewayOutcome نتیجه دریافتی از درگاه را «پیش از
   نهایی‌سازی» ثبت می‌کند. اگر فرایند بین درگاه و DB کرش کند:
     success  → recoverStuckRefunds نهایی‌سازی را بدون تماس مجدد
               با بانک ادامه می‌دهد (idempotent)
     rejected → آزادسازی رزرو
     timeout/null+TTL → needs_reconciliation (هرگز ارسال مجدد
               خودکار به بانک نیست — فقط تصمیم مدیر)
   عملیات نامشخص بانکی بدون تطبیق مجدداً به بانک ارسال نمی‌شود.

   جریان سه‌فازی:
     فاز ۱ (تراکنش کوتاه): رزرو سقف با claim اتمیک + ردیف pending
     فاز ۲ (خارج تراکنش): فراخوانی درگاه + ثبت Outbox
     فاز ۳ (تراکنش کامل): نهایی‌سازی اتمیک همه‌جانبه
   ================================================================ */

import { db } from "@/lib/db";
import { getPaymentGateway } from "@/lib/payments";
import type { PaymentGateway } from "@/lib/payments/types";
import { cancelOrderAfterFullRefundTx, withLifecycleTxRetry } from "./lifecycle";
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
  /** جمع بازپرداخت «قطعی» (فقط Refundهای success) */
  totalRefunded?: number;
  /** مجموع رزروهای باز (pending + needs_reconciliation) */
  reservedAmount?: number;
  /** مانده قابل رزرو = amount − مواجهه (رزروها لحاظ شده) */
  remaining?: number;
  /** قطعی >= amount (فقط با مبلغ قطعی — نه رزرو) */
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

/** نمای خلاصه پرداخت برای محاسبه نتیجه‌ها */
interface PaymentTotals {
  amount: number;
  refundAmount: number;
  confirmedRefundAmount: number;
  orderId: string | null;
  status: string;
}

function totalsFromPayment(p: PaymentTotals | null | undefined, fallbackAmount = 0): {
  confirmed: number;
  reserved: number;
  remaining: number;
  fully: boolean;
} {
  const amount = p?.amount ?? fallbackAmount;
  const exposure = p?.refundAmount ?? 0;
  const confirmed = p?.confirmedRefundAmount ?? 0;
  const reserved = Math.max(0, exposure - confirmed);
  return {
    confirmed,
    reserved,
    remaining: Math.max(0, amount - exposure),
    fully: p ? confirmed >= amount : false,
  };
}

/** ترجمه وضعیت ردیف Refund به خروجی یکسان (درخواست تکراری) */
async function outcomeForRefund(refund: any, extra?: Partial<RefundOutcome>): Promise<RefundOutcome> {
  const payment: PaymentTotals | null = refund.paymentId
    ? await db.payment.findUnique({
        where: { id: refund.paymentId },
        select: { amount: true, refundAmount: true, confirmedRefundAmount: true, orderId: true, status: true },
      })
    : null;
  const t = totalsFromPayment(payment, refund.amount);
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
    totalRefunded: t.confirmed,
    reservedAmount: t.reserved,
    remaining: t.remaining,
    fullyRefunded: t.fully,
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
  /** پیش‌فرض = کل باقی‌مانده قابل رزرو */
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

  /* مانده قابل رزرو = amount − «مواجهه» (رزروهای باز را هم می‌بندد
     تا رزرو بیش از مبلغ پرداخت ممکن نباشد) */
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
     claim اتمیک: refundAmount (مواجهه) شرطی increment می‌شود؛ دو
     درخواست همزمان فقط اگر جمع‌شان در سقف جا شود هر دو رزرو می‌گیرند. */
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
              `سقف بازپرداخت هم‌زمان پر شد (مواجهه جاری: ${(fresh?.refundAmount ?? 0).toLocaleString("fa-IR")} از ${(fresh?.amount ?? payment.amount).toLocaleString("fa-IR")} تومان)`,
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

  /* ---------- ۴.۵) ثبت Outbox — نتیجه درگاه «پیش از» نهایی‌سازی ----------
     اگر فرایند بین اینجا و تراکنش نهایی کرش کند، Recovery دقیقاً
     همین نتیجه را بدون تماس مجدد با بانک دنبال می‌کند. */
  const outcomeKind: "success" | "rejected" | "timeout" =
    result.ok ? "success"
    : (result.kind === "timeout" || result.kind == null) ? "timeout"
    : "rejected";
  try {
    await db.refund.updateMany({
      where: { id: refundRow.id, status: "pending" },
      data: { gatewayOutcome: outcomeKind },
    });
  } catch {
    /* غیربحرانی — نهایی‌سازی ادامه می‌یابد؛ TTL بازیابی پوشش می‌دهد */
  }

  /* ---------- ۵а) موفق — قطعی + هماهنگی سفارش/موجودی (اتمیک) ---------- */
  if (result.ok) {
    return finalizeRefundSuccess({
      refundId: refundRow.id,
      gatewayRef: result.reference || null,
      message: result.message,
      raw,
      actorId,
      outcomeKind: "success",
    });
  }

  /* ---------- ۵ب) timeout/نامشخص — نیاز به تطبیق؛ رزرو می‌ماند ---------- */
  if (result.kind === "timeout" || result.kind == null) {
    await markRefundForReconciliation({
      refundId: refundRow.id,
      paymentId: payment.id,
      amount: requested,
      orderId: payment.orderId,
      message: result.message,
      raw,
      note: `بازپرداخت ${requested.toLocaleString("fa-IR")} تومان در وضعیت «نیازمند تطبیق» — رزرو سقف نگه‌داشته شد`,
      reason: reason || "بازپرداخت نامشخص (خطای شبکه درگاه)",
      actorId,
    });
    return {
      ok: false,
      duplicate: false,
      code: "REFUND_NEEDS_RECONCILIATION",
      message: `سرنوشت بازپرداخت در درگاه نامشخص است (${result.message}) — رزرو سقف نگه داشته شد تا تطبیق شود؛ تا روشن شدن وضعیت بازپرداخت جدیدی قابل ثبت نیست`,
      refundId: refundRow.id,
      status: "needs_reconciliation",
      refundedAmount: requested,
      /* قطعی تغییر نکرده — رزروِ در انتظار پاسخ بانک «برگشته» نیست */
      totalRefunded: payment.confirmedRefundAmount || 0,
      reservedAmount: (payment.refundAmount || 0) + requested - (payment.confirmedRefundAmount || 0),
      remaining: Math.max(0, payment.amount - (payment.refundAmount + requested)),
      fullyRefunded: false,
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
    outcomeKind: "rejected",
  });
}

/* ----------------------------------------------------------------
   قطعی‌سازی موفق — از مسیر موفق، تطبیق مدیر و Recovery مشترک است.

   همه در «یک» تراکنش اتمیک:
     Refund→success + افزایش confirmedRefundAmount + تعیین وضعیت
     Payment + لغو سفارش + آزادسازی موجودی + رویدادهای Audit.
   شکست هر جزء = rollback کل → خروجی خطا (نه موفق) → ردیف با
   gatewayOutcome='success' برای بازیابی می‌ماند.
   ---------------------------------------------------------------- */
async function finalizeRefundSuccess(params: {
  refundId: string;
  gatewayRef?: string | null;
  message?: string | null;
  raw?: string | null;
  actorId?: string | null;
  /** منبع نتیجه: مسیر موفق درگاه یا تطبیق مدیر */
  outcomeKind?: "success" | "reconciled:success";
}): Promise<RefundOutcome> {
  const { refundId, gatewayRef = null, message = null, raw = null, actorId = null, outcomeKind = "success" } = params;

  const applied: {
    duplicate: boolean;
    fully: boolean;
    orderId: string | null;
    confirmedTotal: number;
    amount: number;
    paymentId: string | null;
  } = { duplicate: false, fully: false, orderId: null, confirmedTotal: 0, amount: 0, paymentId: null };

  await withLifecycleTxRetry(() =>
    db.$transaction(
      async (tx) => {
        const refund = await tx.refund.findUnique({ where: { id: refundId } });
        if (!refund) throw new RefundError("ردیف بازپرداخت یافت نشد", 404, "REFUND_NOT_FOUND");

        /* claim اتمیک ردیف — مسیر موفق، reconcile و Recovery همه
           همین‌جا می‌رقصند؛ فقط یک برنده، تکرارها duplicate. */
        const claim = await tx.refund.updateMany({
          where: { id: refundId, status: { in: ["pending", "needs_reconciliation"] } },
          data: { status: "success", gatewayRef, message, raw, resolvedAt: new Date(), gatewayOutcome: outcomeKind },
        });
        if (claim.count === 0) {
          applied.duplicate = true; /* قبلاً قطعی شده (idempotent) */
          return;
        }

        /* انتقال رزرو → قطعی: افزایش confirmedRefundAmount دقیقاً
           یک‌بار (claim ردیف فوق تضمین کرده)؛ مواجهه ثابت می‌ماند. */
        const payment = await tx.payment.update({
          where: { id: refund.paymentId },
          data: { confirmedRefundAmount: { increment: refund.amount } },
        });
        applied.paymentId = payment.id;
        applied.amount = refund.amount;
        applied.confirmedTotal = payment.confirmedRefundAmount;

        /* فقط «قطعیِ کامل» وضعیت refunded می‌دهد — رزرو کافی نیست */
        const fully = payment.confirmedRefundAmount >= payment.amount;
        applied.fully = fully;
        applied.orderId = payment.orderId;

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
              message: `بازپرداخت قطعی ${payment.confirmedRefundAmount.toLocaleString("fa-IR")} از ${payment.amount.toLocaleString("fa-IR")} تومان`,
            },
          });
        }

        /* Audit Trail */
        if (payment.orderId) {
          await tx.orderEvent.create({
            data: {
              orderId: payment.orderId,
              type: "return_refund",
              actorId,
              actorRole: actorId ? "admin" : "system",
              reason: refund.reason || (outcomeKind === "reconciled:success" ? "تطبیق مدیر: بانک بازپرداخت را تأیید کرد" : "بازپرداخت موفق از درگاه"),
              note: `${refund.amount.toLocaleString("fa-IR")} تومان قطعی شد — جمع قطعی ${payment.confirmedRefundAmount.toLocaleString("fa-IR")} از ${payment.amount.toLocaleString("fa-IR")}${fully ? " (کامل)" : ""}`,
            },
          });
        }

        /* هماهنگی سفارش + موجودی — «همان تراکنش» (فاز ۲).
           سفارش shipped/delivered طبق قواعد مرجوعی حفظ می‌شود؛
           آزادسازی موجودی دقیقاً یک‌بار (claim اتمیک داخل همان tx). */
        if (fully && payment.orderId) {
          await cancelOrderAfterFullRefundTx(tx, {
            orderId: payment.orderId,
            paymentId: payment.id,
            refundTotal: payment.confirmedRefundAmount,
            actor: { actorId, actorRole: actorId ? "admin" : "system" },
          });
        }
      },
      { timeout: 20000, maxWait: 10000 }
    )
  );

  structLog("info", "refund_succeeded", {
    route: "orders/refunds",
    refundId,
    paymentId: applied.paymentId,
    amount: applied.amount,
    totalConfirmed: applied.confirmedTotal,
    fully: applied.fully,
    duplicate: applied.duplicate,
  });

  if (applied.duplicate) {
    /* نتیجه تکراری — وضعیت تازه را بخوان */
    const freshRefund = await db.refund.findUnique({ where: { id: refundId } });
    if (freshRefund) return outcomeForRefund(freshRefund);
    return {
      ok: true, duplicate: true, code: "REFUND_SUCCEEDED",
      message: "این درخواست بازپرداخت قبلاً با موفقیت انجام شده است",
      refundId, status: "success",
    };
  }

  return {
    ok: true,
    duplicate: false,
    code: applied.fully ? "REFUNDED_FULL" : "REFUNDED_PARTIAL",
    message: applied.fully
      ? "بازپرداخت کامل ثبت شد؛ سفارش لغو و موجودی آزاد شد"
      : `بازپرداخت جزئی ${applied.amount.toLocaleString("fa-IR")} تومان قطعی شد`,
    refundId,
    status: "success",
    refundedAmount: applied.amount,
    totalRefunded: applied.confirmedTotal,
    remaining: 0,
    fullyRefunded: applied.fully,
    orderId: applied.orderId,
  };
}

/* ----------------------------------------------------------------
   قطعی‌سازی شکست — رد صریح بانک (خودکار)، تطبیق مدیر یا Recovery.
   فقط «رزرو همان درخواست» آزاد می‌شود (refundAmount/مواجهه)؛
   مبلغ قطعی و وضعیت Payment دست‌نخورده می‌ماند.
   ---------------------------------------------------------------- */
async function finalizeRefundFailure(params: {
  refundId: string;
  message?: string | null;
  raw?: string | null;
  actorId?: string | null;
  /** true = رد خودکار درگاه/Recovery؛ false = تصمیم مدیر پس از تطبیق */
  auto: boolean;
  outcomeKind?: "rejected" | "reconciled:failed";
}): Promise<RefundOutcome> {
  const { refundId, message = null, raw = null, actorId = null, auto, outcomeKind } = params;
  let released = 0;
  let duplicate = false;

  await withLifecycleTxRetry(() =>
    db.$transaction(
      async (tx) => {
        const refund = await tx.refund.findUnique({ where: { id: refundId } });
        if (!refund) throw new RefundError("ردیف بازپرداخت یافت نشد", 404, "REFUND_NOT_FOUND");
        if (refund.status === "failed") {
          duplicate = true;
          return;
        }

        const claim = await tx.refund.updateMany({
          where: { id: refundId, status: { in: ["pending", "needs_reconciliation"] } },
          data: {
            status: "failed",
            message,
            raw,
            resolvedAt: new Date(),
            gatewayOutcome: outcomeKind || (auto ? "rejected" : "reconciled:failed"),
          },
        });
        if (claim.count === 0) {
          duplicate = true;
          return;
        }

        /* آزادسازی رزرو — شرط gte تضمین می‌کند هرگز زیر صفر نرود و
           ردیفِ failed دیگر claim نمی‌شود → دوبار آزادسازی ناممکن.
           ممیزی: اگر آزادسازی انجام نشد (rel.count === 0) یعنی رزروِ
           این درخواست در Payment نیست — ناسازگاری دفتر است؛ ادامهٔ
           «یک‌طرفه» (ثبت failed بدون آزادسازی) ممنوع: کل تراکنش
           rollback می‌شود، ردیف در وضعیت قبلی می‌ماند و خطا قابل
           مشاهده/بازیابی است (Recovery دوباره تلاش یا به تطبیق می‌برد). */
        const rel = await tx.payment.updateMany({
          where: { id: refund.paymentId, refundAmount: { gte: refund.amount } },
          data: { refundAmount: { decrement: refund.amount } },
        });
        if (rel.count === 0) {
          const payState = await tx.payment.findUnique({
            where: { id: refund.paymentId },
            select: { refundAmount: true, confirmedRefundAmount: true },
          });
          const err = new RefundError(
            `ناسازگاری دفتر: رزرو درخواست ${refund.amount.toLocaleString("fa-IR")} تومانی ${refundId} در Payment ${refund.paymentId} یافت نشد — ` +
              "تراکنش rollback شد و درخواست در وضعیت قبلی ماند؛ وضعیت Payment و Refund باید توسط تطبیق بررسی شود",
            409,
            "REFUND_RELEASE_INCONSISTENT",
          );
          /* قابلیت تشخیص در گزارش‌ها — قبل از throw تا در صورت بلاشدن
             رخداد هم ثبت شده باشد */
          structLog("error", "refund_release_inconsistent", {
            route: "orders/refunds",
            refundId,
            paymentId: refund.paymentId,
            amount: refund.amount,
            refundAmountNow: payState?.refundAmount ?? null,
            confirmedRefundAmount: payState?.confirmedRefundAmount ?? null,
            hint: "Payment.refundAmount کمتر از مبلغ رزروِ درخواست است — بازبینی دستی لازم",
          });
          throw err;
        }
        released = refund.amount;

        const payment = await tx.payment.findUnique({
          where: { id: refund.paymentId },
          select: { orderId: true },
        });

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
    duplicate,
  });

  const fresh = await db.payment.findUnique({
    where: { id: (await db.refund.findUnique({ where: { id: refundId } }))!.paymentId },
    select: { amount: true, refundAmount: true, confirmedRefundAmount: true, orderId: true, status: true },
  });
  const t = totalsFromPayment(fresh);

  return {
    ok: false,
    duplicate,
    code: auto ? "REFUND_REJECTED" : "REFUND_RECONCILED_FAILED",
    message: auto
      ? `بازپرداخت در درگاه ناموفق بود (پول حرکت نکرده است): ${message || ""}`
      : `تطبیق ثبت شد: بازپرداخت انجام نشده بود — رزرو ${released.toLocaleString("fa-IR")} تومان آزاد شد`,
    refundId,
    status: "failed",
    refundedAmount: 0,
    totalRefunded: t.confirmed,
    reservedAmount: t.reserved,
    remaining: t.remaining,
    fullyRefunded: false,
    orderId: fresh?.orderId ?? null,
  };
}

/* ----------------------------------------------------------------
   needs_reconciliation — درخواست‌های نامشخص (timeout/خروج از TTL)
   رزرو نگه داشته می‌شود تا تطبیق مدیر؛ وضعیت سفارش/موجودی دست‌نخورده.
   ---------------------------------------------------------------- */
async function markRefundForReconciliation(params: {
  refundId: string;
  paymentId: string;
  amount: number;
  orderId: string | null;
  message: string | null;
  raw?: string | null;
  note: string;
  reason: string;
  actorId?: string | null;
  /** نتیجه درگاه برای Audit — پیش‌فرض timeout (نامشخص)؛ برای مسیر ناسازگاریِ آزادسازی، نتیجه واقعی درگاه حفظ می‌شود */
  gatewayOutcome?: "timeout" | "rejected" | "success" | "reconciled:failed";
}): Promise<void> {
  const { refundId, paymentId, amount, orderId, message, raw = null, note, reason, actorId = null, gatewayOutcome = "timeout" } = params;
  await withLifecycleTxRetry(() =>
    db.$transaction(async (tx) => {
      await tx.refund.updateMany({
        where: { id: refundId, status: "pending" },
        data: {
          status: "needs_reconciliation",
          message,
          raw,
          resolvedAt: null,
          gatewayOutcome,
        },
      });
      if (orderId) {
        await tx.orderEvent.create({
          data: {
            orderId,
            type: "return_refund",
            actorId,
            actorRole: actorId ? "admin" : "system",
            reason,
            note: `${note} (مبلغ: ${amount.toLocaleString("fa-IR")} تومان)`,
          },
        });
      }
      /* paymentId صرفاً برای انسجام امضا؛ مواجهه تغییری نمی‌کند */
      void paymentId;
    })
  );
  structLog("error", "refund_needs_reconciliation", {
    route: "orders/refunds",
    refundId,
    paymentId,
    amount,
    error: { message: message || "unknown gateway outcome" },
  });
}

/* ----------------------------------------------------------------
   تطبیق بازپرداخت نامشخص — تصمیم مدیر پس از بررسی درگاه/بانک

   outcome="success": بانک پول را برگرانده → رزرو به «قطعی» منتقل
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
      outcomeKind: "reconciled:success",
    });
  }
  return finalizeRefundFailure({
    refundId,
    message: reason || "تطبیق مدیر: پول برگردانده نشده بود",
    actorId,
    auto: false,
    outcomeKind: "reconciled:failed",
  });
}

/* ----------------------------------------------------------------
   Recovery / Outbox Runner — بازیابی درخواست‌های معلق پس از
   Crash/Restart؛ «بدون تماس مجدد با بانک»:
     • pending + gatewayOutcome=success  → نهایی‌سازی موفق (idempotent)
     • pending + gatewayOutcome=rejected → رد + آزادسازی رزرو
     • pending + gatewayOutcome=timeout  → needs_reconciliation
     • pending + outcome=null + سن > TTL → needs_reconciliation
     • pending + outcome=null + تازه     → در جریان (دست نمی‌زنیم)
   اجرا: Startup (entrypoint) + دستی ادمین + اسکریپت CLI. Idempotent.
   ---------------------------------------------------------------- */
export interface RefundRecoveryReport {
  scanned: number;
  finalized: string[];
  released: string[];
  markedForReconciliation: string[];
  skippedInFlight: number;
  errors: { refundId: string; error: string }[];
}

export async function recoverStuckRefunds(opts: { pendingTtlMs?: number } = {}): Promise<RefundRecoveryReport> {
  const ttl = opts.pendingTtlMs ?? 15 * 60_000;
  const report: RefundRecoveryReport = {
    scanned: 0,
    finalized: [],
    released: [],
    markedForReconciliation: [],
    skippedInFlight: 0,
    errors: [],
  };

  const pendingRows = await db.refund.findMany({ where: { status: "pending" } });
  report.scanned = pendingRows.length;

  for (const row of pendingRows) {
    try {
      if (row.gatewayOutcome === "success") {
        await finalizeRefundSuccess({
          refundId: row.id,
          gatewayRef: row.gatewayRef,
          message: "بازیابی خودکار پس از Crash/Restart: درگاه پیش‌تر موفق را تأیید کرده بود",
          actorId: null,
          outcomeKind: "success",
        });
        report.finalized.push(row.id);
      } else if (row.gatewayOutcome === "rejected") {
        try {
          await finalizeRefundFailure({
            refundId: row.id,
            message: "بازیابی خودکار پس از Crash/Restart: درگاه پیش‌تر رد صریح داده بود",
            actorId: null,
            auto: true,
            outcomeKind: "rejected",
          });
          report.released.push(row.id);
        } catch (e: any) {
          if (e?.code === "REFUND_RELEASE_INCONSISTENT") {
            /* ناسازگاری دفتر: رزرو در Payment نیست. ردیف به‌جای ماندن در
               pending به صف تطبیق مدیر می‌رود (نتیجه درگاه حفظ می‌شود)
               تا از پنل قابل مشاهده و تعیین‌تکلیف باشد. */
            const payment = await db.payment.findUnique({
              where: { id: row.paymentId },
              select: { orderId: true },
            });
            await markRefundForReconciliation({
              refundId: row.id,
              paymentId: row.paymentId,
              amount: row.amount,
              orderId: payment?.orderId ?? null,
              message: "بازیابی: رزروِ این درخواست در Payment یافت نشد — نیازمند بازبینی دستی و تطبیق",
              note: "ناسازگاری دفتر در آزادسازی رزرو — درخواست به تطبیق مدیر ارجاع شد",
              reason: "Recovery: ناسازگاری آزادسازی رزرو",
              actorId: null,
              gatewayOutcome: "rejected",
            });
            report.markedForReconciliation.push(row.id);
          }
          throw e;
        }
      } else if (
        row.gatewayOutcome === "timeout" ||
        (row.gatewayOutcome == null && Date.now() - row.createdAt.getTime() > ttl)
      ) {
        const payment = await db.payment.findUnique({
          where: { id: row.paymentId },
          select: { orderId: true },
        });
        await markRefundForReconciliation({
          refundId: row.id,
          paymentId: row.paymentId,
          amount: row.amount,
          orderId: payment?.orderId ?? null,
          message: row.gatewayOutcome === "timeout"
            ? "بازیابی: پاسخ درگاه timeout بود — تعیین تکلیف با تطبیق مدیر"
            : "بازیابی: نتیجه درگاه ثبت نشده و TTL گذشت — تعیین تکلیف با تطبیق مدیر",
          note: "بازیابی خودکار درخواست معلق",
          reason: "Recovery درخواست نامشخص درگاه",
          actorId: null,
        });
        report.markedForReconciliation.push(row.id);
      } else {
        /* تازه و بدون نتیجه — احتمالاً در جریان؛ دست نمی‌زنیم */
        report.skippedInFlight++;
      }
    } catch (e: any) {
      report.errors.push({ refundId: row.id, error: String(e?.message || e).slice(0, 300) });
    }
  }

  structLog(report.errors.length ? "error" : "info", "refund_recovery_finished", {
    route: "orders/refunds",
    scanned: report.scanned,
    finalized: report.finalized.length,
    released: report.released.length,
    markedForReconciliation: report.markedForReconciliation.length,
    skippedInFlight: report.skippedInFlight,
    errors: report.errors.length,
  });

  return report;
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
    gatewayOutcome: r.gatewayOutcome,
    actorId: r.actorId,
    reason: r.reason,
    message: r.message,
    resolvedAt: r.resolvedAt?.toISOString() || null,
    createdAt: r.createdAt.toISOString(),
  }));
}
