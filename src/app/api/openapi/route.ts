import { NextResponse } from "next/server";
import { WEBHOOK_EVENTS } from "@/lib/webhooks";

/* ================================================================
   GET /api/openapi — کاتالوگ endpointهای پلتفرم (OpenAPI-Style)
   سند ساخت‌یافته از کل API برای ماژول «API و توسعه‌دهندگان»
   ================================================================ */

interface EndpointDef {
  method: string;
  path: string;
  summary: string;
  auth: "public" | "user" | "admin" | "seller" | "jwt" | "apikey-optional";
  group: string;
  params?: string;
}

const ENDPOINTS: EndpointDef[] = [
  // ---------- فروشگاه ----------
  { method: "GET", path: "/api/categories", summary: "درخت دسته‌بندی‌ها با تعداد محصولات", auth: "public", group: "فروشگاه" },
  { method: "GET", path: "/api/products", summary: "لیست محصولات — فیلتر/جستجو/مرتب‌سازی/صفحه‌بندی", auth: "apikey-optional", group: "فروشگاه", params: "category, search, brand, minPrice, maxPrice, availability, amazing, sort, page, perPage, ids" },
  { method: "GET", path: "/api/products/{id}", summary: "جزئیات محصول + نظرات + محصولات مشابه", auth: "public", group: "فروشگاه" },
  { method: "GET", path: "/api/coupons", summary: "اعتبارسنجی کد تخفیف", auth: "public", group: "فروشگاه" },
  { method: "GET", path: "/api/menus", summary: "منوهای داینامیک سایت (۵ موقعیت)", auth: "public", group: "فروشگاه" },
  { method: "GET", path: "/api/shipments", summary: "رجیستری حمل + رهگیری مرسوله", auth: "apikey-optional", group: "فروشگاه", params: "userId, orderId" },

  // ---------- احراز هویت ----------
  { method: "POST", path: "/api/auth", summary: "ورود/ثبت‌نام — صدور access_token + refresh_token (OAuth2 Password Grant)", auth: "public", group: "احراز هویت", params: "mode=login|register, phone, password, name, referralCode" },
  { method: "POST", path: "/api/auth/refresh", summary: "چرخش refresh token + توکن دسترسی تازه (action=revoke برای خروج)", auth: "public", group: "احراز هویت", params: "refreshToken, action" },

  // ---------- سفارش‌ها ----------
  { method: "GET", path: "/api/orders", summary: "سفارش‌های کاربر", auth: "user", group: "سفارش‌ها", params: "userId" },
  { method: "POST", path: "/api/orders", summary: "ثبت سفارش — محاسبات سروری + پیامک/ایمیل از صف + وب‌هوک order.placed", auth: "user", group: "سفارش‌ها" },
  { method: "POST", path: "/api/returns", summary: "ثبت درخواست مرجوعی + وب‌هوک return.requested", auth: "user", group: "سفارش‌ها" },
  { method: "POST", path: "/api/chat", summary: "گفتگوی زنده خریدار↔فروشنده (start/send) + پوش WebSocket", auth: "user", group: "سفارش‌ها" },

  // ---------- باشگاه و اعلان‌ها ----------
  { method: "GET", path: "/api/wallet", summary: "کیف پول — موجودی و تراکنش‌ها", auth: "user", group: "باشگاه و اعلان‌ها" },
  { method: "GET", path: "/api/loyalty", summary: "باشگاه مشتریان — سطوح، کاتالوگ کسب، تاریخچه", auth: "user", group: "باشگاه و اعلان‌ها" },
  { method: "GET", path: "/api/gamification", summary: "پروفایل گیمیفیکیشن — XP، ماموریت، نشان، گردونه", auth: "user", group: "باشگاه و اعلان‌ها" },
  { method: "GET", path: "/api/notifications", summary: "اعلان‌های کاربر", auth: "user", group: "باشگاه و اعلان‌ها" },
  { method: "GET", path: "/api/notifications/stream", summary: "استریم SSE اعلان‌ها (fallback WebSocket)", auth: "user", group: "باشگاه و اعلان‌ها" },

  // ---------- فروشندگان ----------
  { method: "GET", path: "/api/sellers", summary: "فروشندگان دیجی‌استور + صفحه فروشنده + درخواست فروشندگی", auth: "public", group: "فروشندگان" },
  { method: "GET", path: "/api/seller-panel", summary: "داشبورد فروشنده (گارد مالک فروشگاه با JWT)", auth: "seller", group: "فروشندگان" },
  { method: "GET", path: "/api/seller-panel/products", summary: "CRUD کالاهای فروشنده", auth: "seller", group: "فروشندگان" },
  { method: "GET", path: "/api/seller-panel/orders", summary: "سفارش‌های فروشنده با تفکیک کمیسیون", auth: "seller", group: "فروشندگان" },
  { method: "GET", path: "/api/seller-panel/settlements", summary: "تسویه حساب و فاکتور کمیسیون", auth: "seller", group: "فروشندگان" },

  // ---------- ادمین ----------
  { method: "GET", path: "/api/admin/stats", summary: "KPIها و نمودارهای داشبورد", auth: "admin", group: "پنل مدیریت" },
  { method: "GET", path: "/api/admin/products", summary: "مدیریت محصولات (CRUD)", auth: "admin", group: "پنل مدیریت" },
  { method: "PATCH", path: "/api/admin/orders", summary: "تغییر وضعیت سفارش + اطلاع‌رسانی سه‌کاناله + وب‌هوک", auth: "admin", group: "پنل مدیریت" },
  { method: "GET", path: "/api/admin/marketplace", summary: "مدیریت فروشندگان، تسویه، درخواست‌ها", auth: "admin", group: "پنل مدیریت" },
  { method: "GET", path: "/api/admin/users", summary: "مدیریت کاربران (ویرایش کامل + مسدودسازی)", auth: "admin", group: "پنل مدیریت" },

  // ---------- پلتفرم ----------
  { method: "GET", path: "/api/v1", summary: "اندیس پلتفرم API", auth: "public", group: "پلتفرم" },
  { method: "GET", path: "/api/openapi", summary: "همین سند — کاتالوگ ساخت‌یافته endpointها", auth: "public", group: "پلتفرم" },
  { method: "GET", path: "/api/admin/queue", summary: "صف پردازش — آمار + کارها + retry/purge", auth: "admin", group: "پلتفرم" },
  { method: "GET", path: "/api/admin/webhooks", summary: "وب‌هوک‌ها — endpointها + deliveries + ping", auth: "admin", group: "پلتفرم" },
  { method: "GET", path: "/api/admin/apikeys", summary: "API Keyها برای نرم‌افزارهای خارجی", auth: "admin", group: "پلتفرم" },
  { method: "POST", path: "/api/dev/webhook-receiver", summary: "گیرنده تست وب‌هوک (برای demo/E2E)", auth: "public", group: "پلتفرم" },
];

const AUTH_LABELS: Record<string, string> = {
  public: "عمومی",
  user: "کاربر (userId)",
  admin: "مدیر (JWT)",
  seller: "مالک فروشگاه (JWT)",
  jwt: "JWT Bearer",
  "apikey-optional": "عمومی / API Key",
};

export async function GET() {
  return NextResponse.json({
    openapi: "3.1.0-style",
    info: {
      title: "DigiStore API",
      version: "1.0.0",
      description: "پلتفرم فروشگاهی دیجی‌استور — RESTful API با OAuth2/JWT، Webhook، Message Queue و WebSocket",
    },
    servers: [{ url: "/", description: "هم‌مبدأ (same-origin)" }],
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
      apiKeyAuth: { type: "apiKey", in: "header", name: "X-API-Key" },
    },
    webhookEvents: WEBHOOK_EVENTS.map((e) => ({ key: e.key, label: e.label, group: e.group })),
    endpoints: ENDPOINTS.map((e) => ({ ...e, authLabel: AUTH_LABELS[e.auth] })),
    groups: Array.from(new Set(ENDPOINTS.map((e) => e.group))),
  });
}
