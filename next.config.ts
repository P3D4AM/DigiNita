import type { NextConfig } from "next";

/* ================================================================
   Phase 7.5 — Security Headers

   • CSP: در production بدون 'unsafe-eval' (React Refresh فقط dev)
   • frame-ancestors 'none' سراسری + تکرار صریح برای /admin و
     /seller-panel (ضد Clickjacking پنل‌های مدیریتی)
   • HSTS فقط وقتی سایت روی HTTPS سرو می‌شود معنا دارد — ارسال
     همیشگی‌اش بی‌خطر است (مرورگرهای http آن را نادیده می‌گیرند)
   ================================================================ */

const isProd = process.env.NODE_ENV === "production";

const CSP = [
  "default-src 'self'",
  /* اسکریپت‌های bootstrap همراه HTML Next نیازمند unsafe-inline‌اند؛
     حذف آن نیازمند Middleware + Nonce است (الگوی رسمی Next.js در
     docs/SECURITY-HEADERS.md ارزیابی شده — فعلاً با unsafe-inline و
     justify مستند) */
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: https:",
  "font-src 'self' data:",
  /* سوکت realtime از طریق Reverse Proxy هم‌مبدأ (مسیر نسبی در
     useRealtime) سرو می‌شود و پورت مستقیم ۳۰۰۳ فقط loopback است —
     wildcard ws/wss حذف شد (فاز ۴) */
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const BASE_HEADERS = [
  { key: "Content-Security-Policy", value: CSP },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

const nextConfig: NextConfig = {
  output: "standalone",
  /* ماژول‌های native سرور — نباید توسط باندلر inline شوند تا
     خروجی standalone آن‌ها را در node_modules کپی کند */
  serverExternalPackages: ["argon2"],
  /* خطاهای TypeScript در Build مخفی نمی‌شوند — Phase 4: همه رفع شده‌اند */
  reactStrictMode: false,
  /* حذف دکمه شناور Dev Tools (مثلث Next.js) که برای بازدیدکننده‌ها
     به‌صورت یک آیکون مزاحم/فلش‌مانند دیده می‌شود — به‌جود سئو و تجربه کاربری */
  devIndicators: false,
  async headers() {
    return [
      {
        /* همه صفحات و APIها */
        source: "/:path*",
        headers: BASE_HEADERS,
      },
      {
        /* پنل ادمین — frame-ancestors صریح (ضد Clickjacking) */
        source: "/admin/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
      {
        /* پنل فروشندگی — همان گارد */
        source: "/seller-panel/:path*",
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          { key: "X-Frame-Options", value: "DENY" },
        ],
      },
    ];
  },
};

export default nextConfig;
