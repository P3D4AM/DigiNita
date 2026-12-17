import { NextResponse } from "next/server";

/* ================================================================
   GET /api/v1 — اندیس پلتفرم API دیجی‌استور (RESTful)
   نقشه کلیدی endpointها + روش‌های احراز هویت + مستندات
   ================================================================ */

export async function GET() {
  return NextResponse.json({
    name: "DigiStore API",
    version: "1.0.0",
    description: "پلتفرم API فروشگاهی دیجی‌استور — RESTful + OAuth2/JWT + Webhook + WebSocket",
    docs: "/api/openapi",
    authentication: {
      oauth2: {
        type: "Bearer JWT (HS256)",
        tokenEndpoint: "/api/auth",
        refreshEndpoint: "/api/auth/refresh",
        accessTokenTtl: "15m",
        refreshTokenTtl: "30d",
        grantType: "password (اولویت) + refresh_token rotation",
      },
      apiKey: {
        type: "X-API-Key header",
        note: "برای نرم‌افزارهای خارجی — از پنل ادمین ساخته می‌شود",
      },
    },
    realtime: {
      transport: "WebSocket (socket.io)",
      url: "/?XTransformPort=3003",
      auth: "JWT در handshake",
      events: ["notification:new", "chat:message", "order:status", "order:created", "queue:job", "presence:online"],
    },
    webhooks: {
      signature: "HMAC-SHA256 — هدر X-DigiStore-Signature (t=timestamp,v1=mac)",
      events: "/api/admin/webhooks → events",
    },
    rateLimit: {
      login: "10 req/min/IP",
      otp: "5 failed/min/user",
      api: "100 req/min/API-Key",
      checkout: "20 req/min/user",
      payment: "10 req/min/user",
      refresh: "30 req/min/IP",
      backend: "حافظه درون‌پروسه‌ای (توسعه) — با REDIS_URL توزیع‌شده (production)",
    },
    apiKeySecurity: {
      storage: "SHA-256 hash (کلید خام فقط یک‌بار هنگام ساخت نمایش داده می‌شود)",
      scopes: "read | read,write — در endpoint اعمال می‌شود (GET→read، POST→write)",
      example: "GET/POST /api/v1/products (X-API-Key)",
    },
    groups: {
      store: ["/api/categories", "/api/products", "/api/products/{id}", "/api/coupons", "/api/menus"],
      auth: ["/api/auth", "/api/auth/refresh"],
      orders: ["/api/orders", "/api/returns", "/api/shipments", "/api/chat"],
      loyalty: ["/api/wallet", "/api/loyalty", "/api/gamification", "/api/notifications"],
      marketplace: ["/api/sellers", "/api/seller-panel/*"],
      admin: ["/api/admin/* (JWT admin)", "/api/admin/queue", "/api/admin/webhooks", "/api/admin/apikeys"],
      platform: ["/api/v1", "/api/v1/products (read/write با X-API-Key)", "/api/openapi", "/api/dev/webhook-receiver"],
    },
  });
}
