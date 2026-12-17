"use client";

import { useEffect, useRef, useState } from "react";
import { Gift, Loader2, X } from "lucide-react";
import { gamifySpin, useGamify } from "@/store/useGamify";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* ================================================================
   گردونه شانس (Spin-to-Win) — Canvas + انیمیشن چرخش + کانفتی
   ================================================================ */

function shortLabel(title: string): string {
  return title
    .replace("امتیاز باشگاه", "امتیاز")
    .replace("کد تخفیف ۱۰۰ هزار تومانی", "کد تخفیف")
    .replace("شانس بعدی!", "شانس بعدی");
}

function Confetti() {
  const pieces = Array.from({ length: 42 }, (_, i) => i);
  const colors = ["#ef4056", "#f59e0b", "#10b981", "#06b6d4", "#8b5cf6", "#ec4899", "#eab308"];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {pieces.map((i) => (
        <span
          key={i}
          className="absolute w-2 h-2.5 rounded-[2px] confetti-fall"
          style={{
            left: `${(i * 37) % 100}%`,
            top: "-12px",
            background: colors[i % colors.length],
            animationDelay: `${(i % 12) * 0.12}s`,
            transform: `rotate(${(i * 53) % 360}deg)`,
          }}
        />
      ))}
    </div>
  );
}

export function SpinWheel({ open, onClose, spins }: {
  open: boolean;
  onClose: () => void;
  spins: number;
}) {
  const prizes = useGamify((s) => s.profile?.prizes ?? []);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<{ title: string; type: string; value: number; couponCode: string | null } | null>(null);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  /* ---- رسم گردونه ---- */
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !prizes.length || !open) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const size = 300;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2 - 6;
    const seg = (Math.PI * 2) / prizes.length;

    prizes.forEach((p, i) => {
      const start = -Math.PI / 2 + i * seg;
      const end = start + seg;
      // wedge
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, r, start, end);
      ctx.closePath();
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // label — در جهت شعاعی
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(start + seg / 2);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#fff";
      const fs = shortLabel(p.title).length > 8 ? 11 : 13;
      ctx.font = `bold ${fs}px Vazirmatn, Tahoma, sans-serif`;
      ctx.shadowColor = "rgba(0,0,0,.35)";
      ctx.shadowBlur = 3;
      ctx.fillText(shortLabel(p.title), r * 0.62, 0);
      ctx.restore();
    });

    // hub
    ctx.beginPath();
    ctx.arc(cx, cy, 26, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#e5e7eb";
    ctx.stroke();
  }, [prizes, open]);

  if (!open) return null;

  async function handleSpin() {
    if (spinning || spins <= 0) return;
    setError("");
    setResult(null);
    setSpinning(true);
    try {
      const data = await gamifySpin();
      // چرخش تا قطعه برنده
      const segAngle = 360 / prizes.length;
      const target = 360 * 6 - (data.prizeIndex * segAngle + segAngle / 2) - (Math.random() * (segAngle * 0.5) - segAngle * 0.25);
      setRotation((prev) => prev + target);
      setTimeout(() => {
        setSpinning(false);
        setResult(data.prize);
        useGamify.getState().applyDelta(data.delta);
        useGamify.getState().fetchProfile();
      }, 4300);
    } catch (e: any) {
      setSpinning(false);
      setError(e.message || "خطا در چرخاندن گردونه");
    }
  }

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={!spinning ? onClose : undefined} />
      <div className="relative w-full max-w-sm bg-card border border-border rounded-3xl shadow-2xl p-6 overflow-hidden">
        {result && <Confetti />}
        <div className="flex items-center justify-between mb-1">
          <h3 className="font-extrabold text-lg flex items-center gap-2">
            <span className="w-9 h-9 rounded-xl digi-gradient grid place-items-center text-white">
              <Gift className="w-5 h-5" />
            </span>
            گردونه شانس دیجی‌استور
          </h3>
          <button onClick={!spinning ? onClose : undefined} className="p-1.5 rounded-lg hover:bg-secondary" aria-label="بستن">
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-muted-foreground mb-4 text-center">
          {spinning ? "در حال چرخش…" : `شانس باقی‌مانده: ${fa(spins)} ${spins === 1 ? "بار" : "بار"}`}
        </p>

        {/* wheel */}
        <div className="relative w-[300px] h-[300px] mx-auto select-none">
          {/* pointer */}
          <div className="absolute -top-1 right-1/2 translate-x-1/2 z-10">
            <div className="w-0 h-0" style={{
              borderLeft: "11px solid transparent", borderRight: "11px solid transparent",
              borderTop: "22px solid var(--digi, #ef4056)",
              filter: "drop-shadow(0 2px 3px rgba(0,0,0,.3))",
            }} />
          </div>
          <div
            className="w-full h-full transition-transform duration-[4200ms]"
            style={{ transform: `rotate(${rotation}deg)`, transitionTimingFunction: "cubic-bezier(.15,.85,.25,1)" }}
          >
            <canvas ref={canvasRef} style={{ width: 300, height: 300 }} className="rounded-full shadow-xl" />
          </div>
          <div className="absolute inset-0 grid place-items-center pointer-events-none">
            <span className="text-2xl">🎡</span>
          </div>
        </div>

        {error && (
          <p className="mt-3 text-xs text-center text-digi bg-digi/10 rounded-lg py-2">{error}</p>
        )}

        {result ? (
          <div className="mt-4 text-center relative z-10">
            <p className="text-sm font-bold text-foreground mb-1">🎉 تبریک! برنده شدید:</p>
            <p className="text-xl font-extrabold" style={{ color: result.type === "none" ? "#94a3b8" : "#10b981" }}>
              {result.title}
            </p>
            {result.couponCode && (
              <p className="mt-1.5 text-xs text-muted-foreground">
                کد تخفیف شما: <b dir="ltr" className="font-mono text-digi">{result.couponCode}</b> — در سبد خرید استفاده کنید
              </p>
            )}
            <Button onClick={onClose} className="mt-3 w-full">عالیست!</Button>
          </div>
        ) : (
          <Button
            onClick={handleSpin}
            disabled={spinning || spins <= 0}
            className="mt-4 w-full digi-gradient text-white font-extrabold h-11 text-base gap-2 hover:opacity-90"
          >
            {spinning ? <Loader2 className="w-5 h-5 animate-spin" /> : "🎡"}
            {spinning ? "چرخش…" : spins > 0 ? "بچرخان!" : "شانس ندارید — با ماموریت‌ها شانس بگیرید"}
          </Button>
        )}
      </div>
    </div>
  );
}
