/* ================================================================
   درگاه آقای پرداخت (AqayPardakht) — implementation واقعی

   حالت real (با AQAYPARDAKHT_API_KEY):
     createPayment → POST /api/v2/create {merchant, amount, callback}
                  → track_id → redirectUrl = startpay/{track_id}
     verifyPayment → POST /api/v2/verify {merchant, track_id, amount}
                  → code=100 (تأیید) | 101 (قبلاً تأییدشده)
     refundPayment → POST /api/v2/refund {merchant, track_id, amount}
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

const API_BASE = "https://panel.aqayepardakht.ir/api/v2";

export class AqayPardakhtGateway implements PaymentGateway {
  readonly id = "aqaypardakht" as const;
  readonly name = "آقای پرداخت";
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
      const res = await fetchWithTimeout(`${process.env.AQAY_API_BASE || API_BASE}/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          merchant: this.creds.apiKey,
          amount: input.amount, // آقای پرداخت مبلغ به تومان می‌پذیرد
          callback: input.callbackUrl,
          invoice_id: input.paymentId,
          description: input.description || undefined,
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      const trackId = data?.data?.track_id ?? data?.track_id;
      if (!res.ok || !trackId) {
        return { ok: false, authority: null, redirectUrl: null, message: data?.message || "خطای درگاه آقای پرداخت در ایجاد پرداخت", raw: data };
      }
      return {
        ok: true,
        authority: String(trackId),
        redirectUrl: `https://panel.aqayepardakht.ir/startpay/${encodeURIComponent(String(trackId))}`,
        message: "شناسه پرداخت صادر شد",
        raw: data,
      };
    } catch (e: any) {
      return { ok: false, authority: null, redirectUrl: null, message: `ارتباط با درگاه آقای پرداخت برقرار نشد: ${e?.message || e}` };
    }
  }

  async verifyPayment(input: { authority: string; amount: number; orderId: string | null; reference?: string | null }): Promise<PaymentVerification> {
    if (this.mode === "simulated") {
      const sim = simulatedVerify({ gatewayId: this.id, authority: input.authority, amount: input.amount });
      return { ok: sim.ok, amount: sim.amount, reference: sim.reference, cardPan: null, message: sim.message, raw: sim.raw };
    }

    try {
      const res = await fetchWithTimeout(`${process.env.AQAY_API_BASE || API_BASE}/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          merchant: this.creds.apiKey,
          track_id: input.authority,
          amount: input.amount,
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      const code = Number(data?.code);
      // 100 = تأیید شد، 101 = قبلاً تأیید شده (idempotent خود درگاه)
      const ok = res.ok && (code === 100 || code === 101);
      return {
        ok,
        amount: Number(data?.amount) || input.amount,
        reference: String(data?.trans_id || input.reference || ""),
        cardPan: data?.card_pan || null,
        message: ok ? "پرداخت توسط درگاه آقای پرداخت تأیید شد" : data?.message || `تأیید پرداخت ناموفق بود (کد ${code})`,
        raw: data,
      };
    } catch (e: any) {
      return { ok: false, reference: null, message: `ارتباط با درگاه آقای پرداخت در verify برقرار نشد: ${e?.message || e}` };
    }
  }

  async refundPayment(input: RefundInput): Promise<RefundResult> {
    if (this.mode === "simulated") {
      return simulatedRefund(this.id, input.amount);
    }
    try {
      const res = await fetchWithTimeout(`${process.env.AQAY_API_BASE || API_BASE}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          merchant: this.creds.apiKey,
          track_id: input.authority,
          amount: input.amount,
        }),
      });
      const data: any = await res.json().catch(() => ({}));
      const ok = res.ok && Number(data?.code) === 100;
      return { ok, reference: String(data?.trans_id || ""), kind: ok ? undefined : "rejected", message: ok ? "بازپرداخت در درگاه آقای پرداخت ثبت شد" : data?.message || "بازپرداخت ناموفق بود", raw: data };
    } catch (e: any) {
      return { ok: false, reference: null, kind: "timeout", message: `ارتباط با درگاه آقای پرداخت در بازپرداخت برقرار نشد: ${e?.message || e}` };
    }
  }
}
