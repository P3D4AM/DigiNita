"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Loader2, Lock, ShieldCheck, X, XCircle } from "lucide-react";
import { formatPrice } from "@/lib/persian";
import type { Gateway } from "@/lib/gateways";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { authFetch } from "@/lib/apiClient";

/**
 * صفحه بانک (شبیه‌سازی‌شده) — Phase 3
 *
 * این دیالوگ نقش «فرم درگاه بانک» را ایفا می‌کند و مثل یک PSP واقعی
 * رفتار می‌کند:
 *   ۱) نشست پرداخت (authority) از سرور صادر شده است — نه ساخت کلاینت
 *   ۲) کارت + OTP به «بانک» (API simulate) ارسال می‌شود
 *      - کارت منتهی به 0000 یا CVV=000 → پرداخت ناموفق بانک
 *   ۳) بانک نتیجه را با Callback سرور-به-سرور به فروشگاه می‌فرستد؛
 *      سفارش فقط با «verify سروری» نهایی می‌شود — هیچ چیز اینجا
 *      مستقیماً سفارش را paid نمی‌کند (Phase 3.3)
 *   ۴) نتیجه نهایی از وضعیت رکورد Payment در سرور poll می‌شود
 */
export function PaymentDialog({
  gateway,
  amount,
  authority,
  onResult,
  onCancel,
}: {
  gateway: Gateway;
  amount: number;
  /** نشست پرداخت صادرشده از درگاه (سرور) */
  authority: string;
  /** نتیجه نهایی بانک + وضعیت پرداخت */
  onResult: (ok: boolean, info?: { message?: string }) => void;
  onCancel: () => void;
}) {
  const [phase, setPhase] = useState<"card" | "otp" | "processing" | "done">("card");
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [card, setCard] = useState({ num: "", month: "", year: "", cvv: "" });
  const [otp, setOtp] = useState("");
  const [seconds, setSeconds] = useState(120);
  const [error, setError] = useState("");

  // شمارش معکوس OTP
  useEffect(() => {
    if (phase !== "otp") return;
    const t = setInterval(() => setSeconds((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const submitCard = () => {
    setError("");
    if (card.num.replace(/\s/g, "").length !== 16) {
      setError("شماره کارت باید ۱۶ رقم باشد");
      return;
    }
    if (!/^\d{2}$/.test(card.month) || !/^\d{2}$/.test(card.year)) {
      setError("تاریخ انقضا را کامل وارد کنید");
      return;
    }
    if (card.cvv.length < 3) {
      setError("CVV2 را وارد کنید");
      return;
    }
    setPhase("otp");
  };

  /** ارسال به بانک شبیه‌سازی‌شده + poll وضعیت نهایی Payment */
  const submitOtp = async () => {
    if (otp.length < 5) {
      setError("کد تأیید ۵ رقمی پیامک‌شده را وارد کنید");
      return;
    }
    setError("");
    setPhase("processing");

    try {
      // فرم بانک → سرور بانک (simulate)
      const res = await authFetch("/api/payments/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ authority, card, otp }),
      });
      const data = await res.json().catch(() => ({}));

      // تاخیر نمایشی کوتاه مثل تراکنش واقعی بانک
      await new Promise((r) => setTimeout(r, 900));

      if (!res.ok) {
        setResult({ ok: false, message: data.error || "پرداخت ناموفق بود" });
      } else if (data.ok === false) {
        setResult({ ok: false, message: data.message || "پرداخت توسط بانک انجام نشد" });
      } else {
        // نتیجه نهایی را از رکورد Payment سرور بخوان (منبع حقیقت)
        let finalStatus = data;
        try {
          const poll = await authFetch(`/api/payments/${data.paymentId}`, { cache: "no-store" });
          if (poll.ok) finalStatus = (await poll.json()).payment || data;
        } catch { /* نتیجه simulate کافی است */ }
        setResult({
          ok: finalStatus.status === "verified" || finalStatus.status === "refunded",
          message: finalStatus.message || data.message || "پرداخت با موفقیت انجام شد",
        });
      }
    } catch {
      setResult({ ok: false, message: "ارتباط با درگاه برقرار نشد" });
    }
    setPhase("done");
  };

  const mmss = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4" role="dialog" aria-label={`درگاه پرداخت ${gateway.name}`}>
      {/* overlay */}
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" />

      {/* gateway window */}
      <div
        className="relative w-full max-w-md rounded-2xl overflow-hidden shadow-2xl bg-white text-neutral-900 animate-in zoom-in-95 duration-200"
        style={{ fontFamily: "var(--font-vazir)" }}
      >
        {/* browser-like topbar */}
        <div className="bg-neutral-100 border-b border-neutral-200 px-4 py-2.5 flex items-center gap-2" dir="ltr">
          <span className="flex gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-red-400" />
            <span className="w-2.5 h-2.5 rounded-full bg-yellow-400" />
            <span className="w-2.5 h-2.5 rounded-full bg-green-400" />
          </span>
          <span className="flex-1 mx-3 bg-white border border-neutral-200 rounded-md px-3 py-1 text-[10px] text-neutral-500 truncate flex items-center gap-1.5">
            <Lock className="w-3 h-3 text-green-600" />
            https://pg.{gateway.id === "saderat" ? "bank-saderat" : gateway.id === "mellat" ? "behpardakht" : "aqaypardakht"}.ir/pay
          </span>
          <button
            onClick={onCancel}
            className="p-1 rounded hover:bg-neutral-200 text-neutral-500"
            aria-label="انصراف از پرداخت"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* gateway header */}
        <div
          className="px-5 py-4 flex items-center justify-between"
          style={{ background: `linear-gradient(135deg, ${gateway.color} 0%, ${gateway.colorDark} 100%)` }}
        >
          <div className="flex items-center gap-3">
            <span className="w-11 h-11 rounded-xl bg-white/15 border border-white/25 grid place-items-center text-white">
              <CreditCard className="w-5 h-5" />
            </span>
            <div>
              <p className="text-white font-bold text-sm">{gateway.name}</p>
              <p className="text-white/80 text-[10px] mt-0.5">{gateway.bank}</p>
            </div>
          </div>
          <span dir="ltr" className="text-white/70 text-[10px] tracking-widest font-mono">{gateway.logoText}</span>
        </div>

        {/* amount */}
        <div className="bg-neutral-50 border-b border-neutral-200 px-5 py-3 flex items-center justify-between">
          <span className="text-xs text-neutral-500">مبلغ قابل پرداخت</span>
          <span className="font-extrabold text-neutral-900 tnum">
            {formatPrice(amount)} <span className="text-[10px] font-normal">تومان</span>
          </span>
        </div>

        {/* body */}
        <div className="p-5">
          {phase === "card" && (
            <>
              <p className="text-xs text-neutral-500 mb-4 leading-5">
                اطلاعات کارت بانکی عضو شتاب خود را وارد کنید. این صفحه یک شبیه‌سازی امن از درگاه
                {" "}{gateway.name} است و هیچ اطلاعات واقعی پردازش نمی‌شود.
              </p>
              <div className="space-y-3">
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  placeholder="شماره کارت ۱۶ رقمی — 1234 5678 9012 3456"
                  value={card.num}
                  onChange={(e) => {
                    const v = e.target.value.replace(/\D/g, "").slice(0, 16);
                    setCard((c) => ({ ...c, num: v.replace(/(\d{4})(?=\d)/g, "$1 ") }));
                  }}
                  className="h-11 text-center tracking-wider text-sm bg-white border-neutral-200 focus:border-neutral-400"
                />
                <div className="grid grid-cols-3 gap-3">
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    placeholder="ماه"
                    value={card.month}
                    onChange={(e) => setCard((c) => ({ ...c, month: e.target.value.replace(/\D/g, "").slice(0, 2) }))}
                    className="h-11 text-center text-sm bg-white border-neutral-200"
                  />
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    placeholder="سال"
                    value={card.year}
                    onChange={(e) => setCard((c) => ({ ...c, year: e.target.value.replace(/\D/g, "").slice(0, 2) }))}
                    className="h-11 text-center text-sm bg-white border-neutral-200"
                  />
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    placeholder="CVV2"
                    value={card.cvv}
                    onChange={(e) => setCard((c) => ({ ...c, cvv: e.target.value.replace(/\D/g, "").slice(0, 4) }))}
                    className="h-11 text-center text-sm bg-white border-neutral-200"
                  />
                </div>
              </div>
              {error && <p className="text-[11px] text-red-600 mt-3">{error}</p>}
              <button
                onClick={submitCard}
                className="w-full mt-4 h-11 rounded-xl text-white text-sm font-bold transition-opacity hover:opacity-90"
                style={{ background: `linear-gradient(135deg, ${gateway.color} 0%, ${gateway.colorDark} 100%)` }}
              >
                ادامه و دریافت کد تأیید
              </button>
            </>
          )}

          {phase === "otp" && (
            <>
              <div className="flex items-start gap-3 mb-4">
                <span className="w-9 h-9 rounded-full bg-neutral-100 grid place-items-center shrink-0">
                  <ShieldCheck className="w-4.5 h-4.5 text-neutral-600" />
                </span>
                <div>
                  <p className="text-xs font-bold text-neutral-800">کد تأیید پیامک شد</p>
                  <p className="text-[11px] text-neutral-500 mt-1 leading-5">
                    کد ۵ رقمی به شماره‌ای که بانک برای کارت
                    <span dir="ltr" className="mx-1 font-mono">**** {card.num.replace(/\s/g, "").slice(-4)}</span>
                    ثبت کرده ارسال شد. (شبیه‌سازی — هر کدی را وارد کنید)
                  </p>
                </div>
              </div>
              <Input
                dir="ltr"
                inputMode="numeric"
                placeholder="- - - - -"
                value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 5))}
                onKeyDown={(e) => e.key === "Enter" && submitOtp()}
                className="h-12 text-center text-lg tracking-[0.5em] text-sm bg-white border-neutral-200"
              />
              <div className="flex items-center justify-between mt-3 text-[11px] text-neutral-500">
                <span dir="ltr" className="tnum">{mmss}</span>
                <span>هر کدی پذیرفته می‌شود — کارت منتهی به ۰۰۰۰ = خطای بانک</span>
              </div>
              {error && <p className="text-[11px] text-red-600 mt-3">{error}</p>}
              <button
                onClick={submitOtp}
                className="w-full mt-4 h-11 rounded-xl text-white text-sm font-bold transition-opacity hover:opacity-90"
                style={{ background: `linear-gradient(135deg, ${gateway.color} 0%, ${gateway.colorDark} 100%)` }}
              >
                تأیید و پرداخت
              </button>
              <button
                onClick={() => setPhase("card")}
                className="w-full mt-2 h-9 rounded-xl text-xs text-neutral-500 hover:bg-neutral-100"
              >
                بازگشت و اصلاح اطلاعات کارت
              </button>
            </>
          )}

          {phase === "processing" && (
            <div className="py-8 flex flex-col items-center text-center">
              <Loader2
                className="w-10 h-10 animate-spin mb-4"
                style={{ color: gateway.color }}
              />
              <p className="text-sm font-bold text-neutral-800">در حال انجام تراکنش…</p>
              <p className="text-[11px] text-neutral-500 mt-2 leading-5">
                لطفاً صفحه را نبندید. اتصال با درگاه {gateway.name} برقرار است.
              </p>
              <div className="flex items-center gap-1.5 mt-4 text-[10px] text-neutral-400">
                <CheckCircle2 className="w-3.5 h-3.5" />
                رمزنگاری SSL ۲۵۶ بیتی
              </div>
            </div>
          )}

          {phase === "done" && result && (
            <div className="py-6 flex flex-col items-center text-center">
              {result.ok ? (
                <CheckCircle2 className="w-12 h-12 text-green-600 mb-3" />
              ) : (
                <XCircle className="w-12 h-12 text-red-500 mb-3" />
              )}
              <p className={cn("text-sm font-bold", result.ok ? "text-green-700" : "text-red-600")}>
                {result.ok ? "پرداخت با موفقیت انجام شد" : "پرداخت ناموفق بود"}
              </p>
              <p className="text-[11px] text-neutral-500 mt-2 leading-5">{result.message}</p>
              <Button
                onClick={() => onResult(result.ok, { message: result.message })}
                className={cn("mt-5 h-11 rounded-xl text-white text-sm font-bold w-full")}
                style={{ background: `linear-gradient(135deg, ${gateway.color} 0%, ${gateway.colorDark} 100%)` }}
              >
                {result.ok ? "بازگشت به فروشگاه" : "بستن"}
              </Button>
            </div>
          )}
        </div>

        {/* footer */}
        <div className="px-5 py-3 bg-neutral-50 border-t border-neutral-200 flex items-center justify-between">
          <span className="text-[10px] text-neutral-400 flex items-center gap-1">
            <Lock className="w-3 h-3" />
            پرداخت امن شبانه‌روزی
          </span>
          <span className="text-[10px] text-neutral-400" dir="ltr">© {new Date().getFullYear()} {gateway.logoText}</span>
        </div>
      </div>
    </div>
  );
}
