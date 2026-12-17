import { NextRequest } from "next/server";
import { db } from "@/lib/db";

/* ================================================================
   گارد احراز هویت یکپارچه — Facade روی lib/auth/*

   ⚠️ معماری جدید (Phase 1):
   - authenticate.ts → requireAuth / optionalAuth / unauthorized
   - authorize.ts    → requireAdminAuth / requireSellerAuth / requireRoles
   - roles.ts        → نقش‌های استاندارد پروژه

   این فایل برای سازگاری با routeهای موجود حفظ شده و
   صرفاً همان API قدیمی را به پیاده‌سازی جدید delegate می‌کند.
   کد جدید باید مستقیماً از src/lib/auth/* import کند.
   ================================================================ */

export {
  requireAuth,
  optionalAuth,
  authenticateRequest,
  authenticateWithToken,
  unauthorized,
  forbidden,
  identityMismatch,
  type AuthResult,
  type AuthenticatedUser,
  type AuthContext,
} from "@/lib/auth/authenticate";

export {
  requireAdminAuth,
  requireSellerAuth,
  requireRoles,
  isAdminRole,
  ADMIN_PANEL_ROLES,
  ROLES,
  ROLE_LABELS,
} from "@/lib/auth/authorize";

/** روش احراز هویت: jwt | legacy-header (فقط development) */
export interface RequestUser {
  user: any;
  via: "jwt" | "legacy-header" | "query-token";
}

/** استخراج کاربر از درخواست — فقط JWT Bearer (legacy فقط در dev) */
export async function getUserFromRequest(
  req: NextRequest,
  legacyHeader?: string
): Promise<RequestUser | null> {
  const { requireAuth } = await import("@/lib/auth/authenticate");
  const auth = await requireAuth(req, legacyHeader ? { legacyHeader } : {});
  if (!auth.ok) return null;
  return { user: auth.user, via: auth.via };
}

/**
 * گارد مدیر — admin و super_admin (سلسله‌مراتب نقش‌های استاندارد).
 * تنها روش احراز هویت: JWT Bearer (هدر legacy «x-admin-id» فقط در dev).
 */
export async function requireAdmin(req: NextRequest) {
  const { requireAdminAuth } = await import("@/lib/auth/authorize");
  const auth = await requireAdminAuth(req);
  return auth.ok ? auth.user : null;
}

/**
 * گارد مالک فروشگاه برای /api/seller-panel/*
 * زنجیره: JWT → User → Seller.ownerId === User.id → Seller
 */
export async function requireSellerOwner(req: NextRequest) {
  const { requireSellerAuth } = await import("@/lib/auth/authorize");
  const auth = await requireSellerAuth(req);
  return auth.ok ? { user: auth.user, seller: auth.seller } : null;
}

/** استخراج هویت اختیاری — برای نقاط عمومی که JWT دارند اما الزامی نیست */
export async function optionalUser(req: NextRequest): Promise<any | null> {
  const { optionalAuth } = await import("@/lib/auth/authenticate");
  return optionalAuth(req);
}

/**
 * اعتبارسنجی API Key (هدر X-API-Key) — Facade روی lib/auth/apiKey
 * Phase 6.1: کلیدها به‌صورت SHA-256 هش‌شده ذخیره می‌شوند؛
 * سازگاری با کلیدهای plaintext قدیمی از طریق مهاجرت تنبل.
 * خروجی: { ok, key } — در صورت نامعتبر بودن ok=false.
 */
export async function verifyApiKey(req: NextRequest): Promise<{ ok: boolean; key?: any }> {
  const raw = req.headers.get("x-api-key");
  if (!raw) return { ok: false };
  const { hashApiKey, API_KEY_PREFIX } = await import("@/lib/auth/apiKey");
  const k = (await db.apiKey.findUnique({ where: { key: hashApiKey(raw) } })) ||
    (raw.startsWith(API_KEY_PREFIX)
      ? await db.apiKey.findUnique({ where: { key: raw } }).catch(() => null)
      : null);
  if (!k || !k.active) return { ok: false };
  db.apiKey.update({ where: { id: k.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return { ok: true, key: k };
}
