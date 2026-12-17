/* ================================================================
   درگاه بانک صادرات (سپهر/SEP) — implementation واقعی PaymentGateway

   حالت real (با SADERAT_TERMINAL_ID):
     createPayment → POST {INIT_URL}  {TermId, Amount(ریال), ResNum, RedirectURL}
                  → Token → redirectUrl = {PAY_URL}?Token=…
     verifyPayment → POST {VERIFY_URL} {Token} → تطبیق مبلغ + ResCode
     refundPayment → POST {REFUND_URL} {Token, Amount} (Reverse)
   حالت simulated: هسته مشترک بانک شبیه‌سازی‌شده.
   ================================================================ */

import type {
  CreatePaymentInput,
  PaymentRequestResult,
  PaymentVerification,
  PaymentGateway,
  RefundInput,
  RefundResult,
  GatewayCredentials,
} from "../types";
import {
  simulatedCreatePayment,
  simulatedVerify,
  simulatedRefund,
  fetchWithTimeout,
} from "../simulate";

const DEFAULTS = {
  initUrl: "https://sep.shaparak.ir/Payments/InitPayment",
  payUrl: "https://sep.shaparak.ir/Payments/Pay",
  verifyUrl: "https://sep.shaparak.ir/Payments/VerifyPayment",
  refundUrl: "https://sep.shaparak.ir/Payments/ReversePayment",
};

export class SaderatGateway implements PaymentGateway {
  readonly id = "saderat" as const;
  readonly name = "بانک صادرات";
  readonly mode: "simulated" | "real";
  private creds: GatewayCredentials;

  constructor(creds: GatewayCredentials) {
    this.creds = creds;
    this.mode = creds.mode;
  }

  async createPayment(input: CreatePaymentInput): Promise<PaymentRequestResult> {
    if (this.mode === "simulated") {
      const sim = simulatedCreatePayment(this.id);
      return { ok: true, authority: sim.authority, redirectUrl: null, message: "نشست پرداخت صادر شد", raw: { simulated: true } };
    }

    try {
      const res = await fetchWithTimeout(process.env.SADERAT_INIT_URL || DEFAULTS.initUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          TermId: this.creds.terminalId,
          Amount: input.amount * 10, // تومان → ریال
          ResNum: input.paymentId,
          RedirectURL: input.callbackUrl,
          CellNumber: input.mobile || undefined,
          Date: new Date().toISOString().slice(0, 10).replace(/-/g, ""),
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      const token = data?.Token || data?.token;
      if (!res.ok || !token) {
        return { ok: false, authority: null, redirectUrl: null, message: data?.Message || "خطای درگاه صادرات در صدور توکن", raw: data };
      }
      return {
        ok: true,
        authority: String(token),
        redirectUrl: `${process.env.SADERAT_PAY_URL || DEFAULTS.payUrl}?Token=${encodeURIComponent(String(token))}`,
        message: "توکن پرداخت صادر شد",
        raw: data,
      };
    } catch (e: any) {
      return { ok: false, authority: null, redirectUrl: null, message: `ارتباط با درگاه صادرات برقرار نشد: ${e?.message || e}` };
    }
  }

  async verifyPayment(input: { authority: string; amount: number; orderId: string | null; reference?: string | null }): Promise<PaymentVerification> {
    if (this.mode === "simulated") {
      const sim = simulatedVerify({ gatewayId: this.id, authority: input.authority, amount: input.amount });
      return { ok: sim.ok, amount: sim.amount, reference: sim.reference, cardPan: null, message: sim.message, raw: sim.raw };
    }

    try {
      const res = await fetchWithTimeout(process.env.SADERAT_VERIFY_URL || DEFAULTS.verifyUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ Token: input.authority }),
      });
      const data: any = await res.json().catch(() => ({}));
      const success = res.ok && Number(data?.ResCode ?? data?.status ?? 1) === 0;
      if (!success) {
        return { ok: false, reference: null, message: data?.Message || "تأیید پرداخت در درگاه صادرات ناموفق بود", raw: data };
      }
      // تطبیق مبلغ — امنیت مالی: مبلغ بانک باید برابر مبلغ فروشگاه باشد
      const bankAmount = Math.round(Number(data?.Amount ?? 0) / 10); // ریال → تومان
      if (bankAmount && bankAmount !== input.amount) {
        return { ok: false, reference: null, message: `مبلغ تأییدشده بانک (${bankAmount}) با مبلغ سفارش (${input.amount}) برابر نیست`, raw: data };
      }
      return {
        ok: true,
        amount: bankAmount || input.amount,
        reference: String(data?.RRN || data?.RefNum || input.reference || ""),
        cardPan: data?.MaskedCardNumber || null,
        message: "پرداخت توسط درگاه صادرات تأیید شد",
        raw: data,
      };
    } catch (e: any) {
      return { ok: false, reference: null, message: `ارتباط با درگاه صادرات در verify برقرار نشد: ${e?.message || e}` };
    }
  }

  async refundPayment(input: RefundInput): Promise<RefundResult> {
    if (this.mode === "simulated") {
      return simulatedRefund(this.id, input.amount);
    }
    try {
      const res = await fetchWithTimeout(process.env.SADERAT_REFUND_URL || DEFAULTS.refundUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ Token: input.authority, Amount: input.amount * 10 }),
      });
      const data: any = await res.json().catch(() => ({}));
      const ok = res.ok && Number(data?.ResCode ?? 1) === 0;
      return { ok, reference: ok ? String(data?.RRN || "") : null, kind: ok ? undefined : "rejected", message: ok ? "بازپرداخت در درگاه صادرات ثبت شد" : data?.Message || "بازپرداخت ناموفق بود", raw: data };
    } catch (e: any) {
      return { ok: false, reference: null, kind: "timeout", message: `ارتباط با درگاه صادرات در بازپرداخت برقرار نشد: ${e?.message || e}` };
    }
  }
}
