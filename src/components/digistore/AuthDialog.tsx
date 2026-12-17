"use client";

import { useState } from "react";
import { Loader2, Lock, Phone, User, X } from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";

export function AuthDialog() {
  const open = useApp((s) => s.authOpen);
  const setOpen = useApp((s) => s.setAuthOpen);
  const login = useAuth((s) => s.login);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ phone: "", password: "", name: "", email: "", referralCode: "" });
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const submit = async () => {
    if (!/^09\d{9}$/.test(form.phone)) {
      toast({ title: "شماره موبایل معتبر نیست", description: "شماره باید با ۰۹ شروع شود و ۱۱ رقم باشد", variant: "destructive" });
      return;
    }
    if (form.password.length < 6) {
      toast({ title: "رمز عبور کوتاه است", description: "رمز باید حداقل ۶ کاراکتر باشد", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, ...form }),
      });
      const data = await res.json();
      if (data.user) {
        login(data.user, data.accessToken ? { accessToken: data.accessToken, refreshToken: data.refreshToken, expiresIn: data.expiresIn } : undefined);
        setOpen(false);
        toast({
          title: mode === "login" ? `خوش آمدید ${data.user.name}` : "حساب شما ساخته شد 🎉",
          description: mode === "login"
            ? "با موفقیت وارد حساب کاربری شدید"
            : "۱۰۰ امتیاز هدیه + ۱ شانس گردونه شانس به حساب شما اضافه شد!",
        });
        if (data.referralError) {
          toast({ title: "کد معرف اعمال نشد", description: data.referralError, variant: "destructive" });
        }
        setForm({ phone: "", password: "", name: "", email: "", referralCode: "" });
      } else {
        toast({ title: data.error || "خطا در عملیات", variant: "destructive" });
      }
    } catch {
      toast({ title: "خطا در ارتباط با سرور", variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-label="ورود یا ثبت‌نام">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <div className="relative w-full max-w-md bg-popover rounded-2xl shadow-2xl p-6 sm:p-8 animate-in zoom-in-95 duration-200">
        <button
          onClick={() => setOpen(false)}
          className="absolute top-4 left-4 p-1.5 hover:bg-secondary rounded-lg text-muted-foreground"
          aria-label="بستن"
        >
          <X className="w-5 h-5" />
        </button>

        {/* logo */}
        <div className="flex flex-col items-center mb-6">
          <span className="w-14 h-14 rounded-2xl digi-gradient flex items-center justify-center mb-3">
            <svg className="w-8 h-8 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
          </span>
          <h2 className="text-lg font-extrabold text-foreground">
            {mode === "login" ? "ورود به دیجی‌استور" : "ثبت‌نام در دیجی‌استور"}
          </h2>
          <p className="text-xs text-muted-foreground mt-1">
            {mode === "login" ? "حساب کاربری ندارید؟ " : "قبلاً ثبت‌نام کرده‌اید؟ "}
            <button
              onClick={() => setMode(mode === "login" ? "register" : "login")}
              className="text-digi font-medium hover:underline"
            >
              {mode === "login" ? "ثبت‌نام کنید" : "وارد شوید"}
            </button>
          </p>
        </div>

        {/* demo hint — فقط در Development؛ در Production هرگز نمایش داده نمی‌شود */}
        {mode === "login" && process.env.NODE_ENV !== "production" && (
          <div className="rounded-lg bg-secondary/60 border border-border text-[11px] text-muted-foreground px-3 py-2.5 mb-4 leading-5 space-y-1">
            <p>
              حساب آزمایشی: شماره <span dir="ltr" className="font-medium text-foreground">09121234567</span> و رمز
              <span dir="ltr" className="font-medium text-foreground"> demo1234</span>
            </p>
            <p>
              حساب مدیر: شماره <span dir="ltr" className="font-medium text-foreground">09129999999</span> و رمز
              <span dir="ltr" className="font-medium text-foreground"> admin1234</span>
            </p>
          </div>
        )}

        <div className="space-y-4">
          {mode === "register" && (
            <>
              <div className="relative">
                <User className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-muted-foreground" />
                <Input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="نام و نام خانوادگی"
                  className="h-12 pr-10 text-sm"
                />
              </div>
              <div className="relative">
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 grid place-items-center text-muted-foreground text-sm">🤝</span>
                <Input
                  dir="ltr"
                  value={form.referralCode}
                  onChange={(e) => setForm((f) => ({ ...f, referralCode: e.target.value.toUpperCase().slice(0, 16) }))}
                  placeholder="کد معرف (اختیاری) — DIGI-XXXX"
                  className="h-12 pr-10 text-sm text-left"
                />
              </div>
              <p className="text-[10px] text-emerald-600 dark:text-emerald-400 -mt-2">
                با کد معرف دوستتان ثبت‌نام کنید: شما ۱۰۰ امتیاز + ۱ شانس گردونه هدیه می‌گیرید!
              </p>
            </>
          )}
          <div className="relative">
            <Phone className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-muted-foreground" />
            <Input
              dir="ltr"
              inputMode="numeric"
              value={form.phone}
              onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value.replace(/\D/g, "").slice(0, 11) }))}
              placeholder="۰۹۱۲۱۲۳۴۵۶۷"
              className="h-12 pr-10 text-sm text-left"
            />
          </div>
          <div className="relative">
            <Lock className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-muted-foreground" />
            <Input
              type="password"
              dir="ltr"
              value={form.password}
              onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              placeholder="رمز عبور (حداقل ۶ کاراکتر)"
              className="h-12 pr-10 text-sm text-left"
              onKeyDown={(e) => e.key === "Enter" && submit()}
            />
          </div>
          <Button
            onClick={submit}
            disabled={loading}
            className="w-full h-12 digi-gradient text-white hover:opacity-90 font-bold"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : mode === "login" ? "ورود" : "ثبت‌نام"}
          </Button>
          <p className="text-[10px] text-muted-foreground text-center leading-4">
            ورود شما به معنای پذیرش «شرایط و قوانین استفاده از سرویس‌های سایت دیجی‌استور» و «قوانین حریم خصوصی» است
          </p>
        </div>
      </div>
    </div>
  );
}
