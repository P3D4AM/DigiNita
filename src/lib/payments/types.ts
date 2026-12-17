/* ================================================================
   Phase 3.1 — Payment Provider Abstraction

   درگاه پرداخت دیگر «Registry/Simulation» صرف نیست؛ هر درگاه یک
   implementation واقعی از اینترفیس مشترک PaymentGateway است:

     interface PaymentGateway {
       createPayment(input): Promise<PaymentRequestResult>
       verifyPayment(input): Promise<PaymentVerification>
       refundPayment(input):  Promise<RefundResult>
     }

   هر implementation دو حالت دارد:
     - simulated: بانک شبیه‌سازی‌شده سندباکس (بدون credentials)
     - real:      فراخوانی واقعی API بانک/ PSP (با credentials)

   جریان صحیح (Phase 3.3):
     Create Order → Payment=pending → Gateway → Customer pays
     → Callback → Server verifies with Gateway → Payment=verified
     → Order=paid

   هیچ چیز سمت کلاینت باعث paid شدن سفارش نمی‌شود.
   ================================================================ */

/* ---------- ورودی/خروجی‌های مشترک ---------- */

export interface CreatePaymentInput {
  /** شناسه رکورد Payment فروشگاه */
  paymentId: string;
  /** شناسه سفارش (برای topup کیف پول خالی است) */
  orderId: string | null;
  /** مبلغ به تومان */
  amount: number;
  /** آدرس مطلق Callback فروشگاه */
  callbackUrl: string;
  description?: string;
  /** موبایل خریدار (پیش‌پر شدن فرم درگاه‌های واقعی) */
  mobile?: string | null;
}

export interface PaymentRequestResult {
  ok: boolean;
  /** توکن/شماره پیگیری پرداخت که درگاه برمی‌گرداند (یکتا) */
  authority: string | null;
  /** آدرس صفحه پرداخت درگاه — در حالت simulated خالی است (دیالوگ داخلی) */
  redirectUrl: string | null;
  message: string;
  raw?: unknown;
}

export interface VerifyPaymentInput {
  authority: string;
  /** مبلغ موردانتظار — درگاه‌های واقعی با آن تطبیق داده می‌شوند */
  amount: number;
  orderId: string | null;
  /** مرجع برگشتی از callback بانک (saleReferenceId / trans_id / ...) */
  reference?: string | null;
}

export interface PaymentVerification {
  ok: boolean;
  /** مبلغ تأییدشده توسط درگاه (تومان) */
  amount?: number;
  reference: string | null;
  cardPan?: string | null;
  message: string;
  raw?: unknown;
}

export interface RefundInput {
  authority: string | null;
  reference: string | null;
  /** مبلغ بازپرداخت (تومان) — ≤ مبلغ پرداخت */
  amount: number;
  orderId: string | null;
}

export interface RefundResult {
  ok: boolean;
  reference: string | null;
  message: string;
  raw?: unknown;
}

/* ---------- اینترفیس مشترک همه درگاه‌ها ---------- */

export interface PaymentGateway {
  /** شناسه یکتا — همان id رجیستری UI (gateways.ts) */
  readonly id: "saderat" | "mellat" | "aqaypardakht";
  readonly name: string;
  /** simulated = بانک شبیه‌سازی سندباکس | real = فراخوانی واقعی PSP */
  readonly mode: GatewayMode;
  createPayment(input: CreatePaymentInput): Promise<PaymentRequestResult>;
  verifyPayment(input: VerifyPaymentInput): Promise<PaymentVerification>;
  refundPayment(input: RefundInput): Promise<RefundResult>;
}

export type GatewayMode = "simulated" | "real";

/* ---------- رجیستری درگاه‌ها ---------- */

export const PAYMENT_GATEWAY_IDS = ["saderat", "mellat", "aqaypardakht"] as const;
export type PaymentGatewayId = (typeof PAYMENT_GATEWAY_IDS)[number];

/* ---------- Credentials درگاه‌ها ---------- */

export interface GatewayCredentials {
  mode: GatewayMode;
  /** صادرات/ملت: terminalId — آقای پرداخت: merchantId/apiKey */
  terminalId?: string;
  merchantId?: string;
  username?: string; // ملت
  password?: string; // ملت
  apiKey?: string; // آقای پرداخت
}

/* ---------- رویداد Callback نرمال‌شده ---------- */

export interface GatewayCallbackPayload {
  gateway: string;
  /** authority معادل هر درگاه: Token / RefId / track_id */
  authority: string;
  /** نتیجه بانک */
  result: "success" | "failed" | "canceled";
  /** مرجع بانکی (saleReferenceId / trans_id / RRN) */
  reference?: string | null;
  cardPan?: string | null;
  message?: string;
  /** مبلغ اعلامی Callback به تومان — اگر موجود باشد با مبلغ نشست تطبیق داده می‌شود
   *  (Phase 8.5 — دفاع عمیق در برابر amount mismatch) */
  amount?: number | null;
}
