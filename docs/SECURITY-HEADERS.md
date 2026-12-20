# Security Headers و CSP — مستندات تصمیم‌ها

> فاز ۴ سخت‌سازی — مرور کامل `next.config.ts`
> آخرین به‌روزرسانی: مرحله ۴

## هدرهای فعال (همه مسیرها)

| هدر | مقدار | توضیح |
|---|---|---|
| Content-Security-Policy | (زیر) | خط‌مشی محتوا |
| X-Content-Type-Options | `nosniff` | جلوگیری از MIME-sniffing |
| Referrer-Policy | `strict-origin-when-cross-origin` | ارجاع فقط origin در عبور از سایت |
| Permissions-Policy | `camera=(), microphone=(), geolocation=(), payment=()` | APIهای حساس مرورگر بسته |
| Strict-Transport-Security | `max-age=63072000; includeSubDomains` | HTTPS اجباری (۲ سال) |
| X-Frame-Options | `DENY` | ضد Clickjacking (تکرار frame-ancestors برای مرورگرهای قدیمی) |
| X-DNS-Prefetch-Control | `off` | بدون Prefetch DNS |

مسیرهای `/admin/*` و `/seller-panel/*` علاوه بر آن‌ها `frame-ancestors 'none'` صریح
می‌گیرند (دفاع لایه‌ای — حتی اگر CSP سراسری تغییر کند، پنل‌ها محافظت می‌مانند).

## CSP فعلی

```
default-src 'self';
script-src 'self' 'unsafe-inline' ['unsafe-eval' فقط dev];
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob: https:;
media-src 'self' blob: https:;
font-src 'self' data:;
connect-src 'self';
object-src 'none';
base-uri 'self';
form-action 'self';
frame-ancestors 'none'
```

## تصمیم‌ها و دلایل

### 1) `script-src 'unsafe-inline'` — باقی می‌ماند (فعلاً)

**چرا لازم است:** Next.js اسکریپت‌های bootstrap را inline در HTML می‌گذارد
(bootstrap برای RSC/hydration). بدون `unsafe-inline` صفحه اصلاً اجرا نمی‌شود.

**مسیر حذف (ارزیابی‌شده — پیاده‌سازی نشده):** الگوی رسمی Next.js = یک
`middleware.ts` که برای هر پاسخ nonce تصادفی تولید می‌کند، آن را در
`Content-Security-Policy` و روی تگ‌های `<script>` قرار می‌دهد. الزامات:
- Next به‌صورت خودکار nonce را روی اسکریپت‌های خودش اعمال می‌کند (از هدر پاسخ
  middleware می‌خواند).
- اما همه اسکریپت‌های inline سفارشی (اگر اضافه شده باشند) باید nonce بگیرند.
- کش CDN باید غیرفعال/مطمئن شود (nonce per-response است؛ پاسخ‌های کش‌شده
  nonce تکراری می‌دهند — خود Next هشدار می‌دهد).

**چرا پیاده‌سازی نشد:** افزودن middleware به مسیرِ همه درخواست‌ها در فاز
سخت‌سازی، بدون امکان تست کامل رندر همه ویجت‌های صفحه‌ساز/ویرایشگر در همه
حالت‌ها، ریسک برگشتناپذیر شکست سایت است (خلاف الزام «هیچ تغییری نباید
صفحه‌ساز/ویرایشگر/پرداخت را بشکند»). به‌عنوان debt فنی ثبت شد؛ چک‌لیست
پیاده‌سازی در بخش بعد.

### 2) `style-src 'unsafe-inline'` — باقی می‌ماند

Tailwind + استایل‌های inline ویجت‌های صفحه‌ساز (`NodeStyle` → style attribute)
و شیت‌های تزریقی React به آن نیاز دارند. CSP استایل با nonce/hash در
فریم‌ورک‌های CSS-in-JS عملاً نشکنیدنی است (الگوی رایج: نگه‌داشتن).

### 3) `connect-src 'self'` — تنگ‌تر شد (فاز ۴)

قبلاً `ws: wss:` wildcard بود. اکنون فقط هم‌مبدأ:
- کلاینت Realtime (`src/store/useRealtime.ts`) با **URL نسبی** `io("/?…")`
  متصل می‌شود → همان origin → از سوی `'self'` پوشش داده می‌شود.
- پورت مستقیم ۳۰۰۳ در `docker-compose.yml` فقط به `127.0.0.1` بایند شد و
  WebSocket از طریق Reverse Proxy هاست (الگوی Caddyfile همین پروژه) سرو
  می‌شود.
- در dev هم HMR همان‌origin است.

### 4) `img-src https:` — باقی می‌ماند

مدیر می‌تواند در ویرایشگر/صفحه‌ساز تصویر با URL خارجی ثبت کند (CDNهای
بانکی/آپلودکننده‌ها). تنگ‌تر کردن آن ویجت تصویر خارجی را می‌شکند.

## چک‌لیست پیاده‌سازی Nonce (پیشنهاد آینده)

1. `src/middleware.ts` با `export { default } from "next/security"`؟ — نه؛
   الگوی رسمی: middleware سفارشی، nonce با `crypto.randomUUID()`، هدر
   `x-nonce` + CSP، و در `next.config.ts` حذف `unsafe-inline` از script-src.
2. تست دستی: صفحه‌ساز (رندر همه نوع ویجت)، ویرایشگر غنی، پرداخت (redirect
   درگاه)، ورود/ثبت‌نام.
3. تست خودکار: CSP header شامل `nonce-` باشد؛ صفحه اصلی بدون خطای CSP در
   کنسول مرورگر (تست E2E با playwright — خارج از scope فعلی).
4. اطمینان از غیرکش‌شدن HTML (پیش‌فرض Next برای SSR داینامیک همین است).
