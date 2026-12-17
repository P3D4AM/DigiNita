"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowUp, Instagram, Send, ServerCog, ShieldCheck, Twitter, Youtube } from "lucide-react";
import { useApp } from "@/store/useApp";
import { menuNavigate, useSiteMenus } from "@/store/useChat";
import type { MenuItem } from "@/lib/types";

/* ================================================================
   فوتر — ستون‌های لینک از منوهای داینامیک (قابل مدیریت از داشبورد)
   ================================================================ */

const DEFAULT_COLUMNS: { title: string; links: { label: string; url: string }[] }[] = [
  {
    title: "با دیجی‌استور",
    links: [
      { label: "اتاق خبر دیجی‌استور", url: "home" },
      { label: "فروش در دیجی‌استور", url: "sellers" },
      { label: "فرصت‌های شغلی", url: "home" },
      { label: "تماس با دیجی‌استور", url: "home" },
      { label: "درباره دیجی‌استور", url: "home" },
    ],
  },
  {
    title: "خدمات مشتریان",
    links: [
      { label: "پاسخ به پرسش‌های متداول", url: "home" },
      { label: "رویه‌های بازگرداندن کالا", url: "returns" },
      { label: "شرایط استفاده", url: "home" },
      { label: "حریم خصوصی", url: "home" },
      { label: "گزارش باگ", url: "home" },
    ],
  },
  {
    title: "راهنمای خرید",
    links: [
      { label: "نحوه ثبت سفارش", url: "home" },
      { label: "رویه ارسال سفارش", url: "orders" },
      { label: "شیوه‌های پرداخت", url: "home" },
      { label: "پیگیری سفارش", url: "orders" },
      { label: "فروشندگان دیجی‌استور", url: "sellers" },
      { label: "مجله فناوری و بازی", url: "blog" },
      { label: "نصب و راه‌اندازی CMS", url: "install-wizard" },
    ],
  },
];

export function Footer() {
  const navigate = useApp((s) => s.navigate);
  const { menus, loaded } = useSiteMenus();
  const fetchMenus = useSiteMenus((s) => s.fetchMenus);

  useEffect(() => {
    fetchMenus();
  }, [fetchMenus]);

  const cols = useMemo(() => {
    const next = [
      { title: "با دیجی‌استور", items: menus["footer-corp"] },
      { title: "خدمات مشتریان", items: menus["footer-help"] },
      { title: "راهنمای خرید", items: menus["footer-guide"] },
    ];
    // اگر ستونی از داشبورد خالی بود، پیش‌فرض نشان بده
    return next.map((c, i) => ({
      title: c.title,
      links:
        loaded && c.items.length > 0
          ? c.items.map((m: MenuItem) => ({ label: m.label, url: m.url }))
          : DEFAULT_COLUMNS[i].links,
    }));
  }, [loaded, menus]);

  return (
    <footer className="bg-card border-t border-border mt-10" dir="rtl">
      <div className="max-w-[1400px] mx-auto px-4 py-10">
        {/* back to top + social */}
        <div className="flex items-center justify-between flex-wrap gap-4 pb-8 border-b border-border mb-8">
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">همراه ما باشید:</span>
            {[Instagram, Send, Twitter, Youtube].map((Icon, i) => (
              <button
                key={i}
                className="w-9 h-9 rounded-full border border-border flex items-center justify-center text-muted-foreground hover:text-digi hover:border-digi/40 transition-colors"
                aria-label="شبکه اجتماعی"
              >
                <Icon className="w-4 h-4" />
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-muted-foreground">۲۴ ساعته، ۷ روز هفته پاسخگوی شما هستیم</span>
            <span className="hidden sm:flex items-center gap-1.5 text-lg font-extrabold text-foreground" dir="ltr">
              ۰۲۱-۹۱۰۰۰۰۰۰
            </span>
            <button
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="w-9 h-9 rounded-full border border-border flex items-center justify-center text-muted-foreground hover:text-digi hover:border-digi/40 transition-colors"
              aria-label="بازگشت به بالا"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* link columns — داینامیک از داشبورد */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-8 mb-10">
          {cols.map((col) => (
            <div key={col.title}>
              <h4 className="text-sm font-bold text-foreground mb-4">{col.title}</h4>
              <ul className="space-y-2.5">
                {col.links.map((l) => (
                  <li key={l.label}>
                    <button
                      onClick={() => menuNavigate(l.url, navigate)}
                      className="text-xs text-muted-foreground hover:text-digi transition-colors text-right"
                    >
                      {l.label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div className="col-span-2 md:col-span-1">
            <button onClick={() => navigate({ type: "home" })} className="flex items-center gap-2 mb-4">
              <span className="w-9 h-9 rounded-xl digi-gradient flex items-center justify-center">
                <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="9" cy="21" r="1" />
                  <circle cx="20" cy="21" r="1" />
                  <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
                </svg>
              </span>
              <span className="text-lg font-extrabold text-digi">دیجی‌استور</span>
            </button>
            <p className="text-[11px] text-muted-foreground leading-5">
              فروشگاه اینترنتی دیجی‌استور، بزرگ‌ترین فروشگاه اینترنتی نمونه در ایران با بیش از یک میلیون کالا.
              خرید اینترنتی با ارسال سریع، پرداخت در محل و ۷ روز ضمانت بازگشت کالا.
            </p>
            <button
              onClick={() => navigate({ type: "admin" })}
              className="mt-3 inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground hover:text-digi border border-border hover:border-digi/40 rounded-lg px-2.5 py-1.5 transition-colors"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              پنل مدیریت فروشگاه
            </button>
            <button
              onClick={() => navigate({ type: "install-wizard" })}
              className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground hover:text-digi border border-border hover:border-digi/40 rounded-lg px-2.5 py-1.5 transition-colors"
            >
              <ServerCog className="w-3.5 h-3.5" />
              ویزارد نصب روی سرور
            </button>
          </div>
        </div>

        {/* trust badges */}
        <div className="flex items-center justify-center gap-4 flex-wrap">
          {["نماد اعتماد الکترونیکی", "سازمان نظام صنفی رایانه‌ای", "اتحادیه کشوری کارگران"].map((t) => (
            <div
              key={t}
              className="w-24 h-24 rounded-xl border border-border bg-secondary/40 flex flex-col items-center justify-center text-center p-2"
            >
              <span className="w-10 h-10 rounded-lg digi-gradient/20 bg-digi/10 flex items-center justify-center mb-1.5">
                <svg className="w-5 h-5 text-digi" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                  <path d="m9 12 2 2 4-4" />
                </svg>
              </span>
              <span className="text-[9px] text-muted-foreground leading-3">{t}</span>
            </div>
          ))}
        </div>
      </div>

      {/* copyright */}
      <div className="border-t border-border py-4">
        <p className="text-center text-[11px] text-muted-foreground">
          استفاده از مطالب فروشگاه اینترنتی دیجی‌استور فقط برای مقاصد غیرتجاری و با ذکر منبع مجاز است. کلیه حقوق این سایت محفوظ است. (ساخته‌شده به‌عنوان نمونه نمایشی)
        </p>
      </div>
    </footer>
  );
}
