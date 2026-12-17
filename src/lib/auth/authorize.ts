import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, forbidden, type AuthResult, type AuthenticatedUser } from "./authenticate";
import { isAdminRole, hasAnyRole, ADMIN_PANEL_ROLES, ROLES, ROLE_LABELS } from "./roles";

/* ================================================================
   لایه Authorization (Phase 1.7 / 1.8)

   جداسازی کامل «احراز هویت» (authenticate) از «اجازه دسترسی»
   (authorize). همه گاردها هویت را فقط از JWT می‌گیرند.

   Admin:
     JWT → User → role ∈ {admin, super_admin}
   Seller:
     JWT → User → Seller.ownerId === User.id → Seller
     → Product.sellerId === Seller.id
   ================================================================ */

/* ------------------------- Admin ------------------------- */

/**
 * گارد پنل مدیریت — فقط نقش‌های admin / super_admin.
 * خروجی: { ok, user } یا 403.
 */
export async function requireAdminAuth(req: NextRequest): Promise<
  { ok: true; user: AuthenticatedUser } | { ok: false; response: Response }
> {
  const auth = await requireAuth(req, { legacyHeader: "x-admin-id" });
  if (!auth.ok) return auth;
  if (!isAdminRole(auth.user.role)) {
    return {
      ok: false,
      response: forbidden("دسترسی غیرمجاز — نیازمند نقش مدیر", "ADMIN_REQUIRED"),
    };
  }
  return { ok: true, user: auth.user };
}

/** گارد نقش‌های دقیق مشخص — مثلاً requireRoles(req, [ROLES.ACCOUNTANT, ROLES.ADMIN]) */
export async function requireRoles(
  req: NextRequest,
  allowed: string[]
): Promise<{ ok: true; user: AuthenticatedUser } | { ok: false; response: Response }> {
  const auth = await requireAuth(req);
  if (!auth.ok) return auth;
  if (!hasAnyRole(auth.user.role, allowed)) {
    return {
      ok: false,
      response: forbidden(
        `دسترسی غیرمجاز — نقش‌های مجاز: ${allowed.join(", ")}`,
        "ROLE_REQUIRED"
      ),
    };
  }
  return { ok: true, user: auth.user };
}

/* ------------------------- Seller ------------------------- */

export interface SellerContext {
  user: AuthenticatedUser;
  seller: {
    id: string;
    name: string;
    ownerId: string;
    active: boolean;
    commission: number;
    [key: string]: unknown;
  };
}

export type SellerAuthResult =
  | { ok: true; user: AuthenticatedUser; seller: SellerContext["seller"] }
  | { ok: false; response: Response };

/**
 * گارد مالک فروشگاه (Phase 1.8):
 *
 *   JWT → User → Seller.ownerId === User.id → Seller
 *
 * همه Endpointهای seller-panel/* باید از این گارد رد شوند و
 * هر Query روی داده‌های فروشگاه با seller.id فیلتر شود.
 */
export async function requireSellerAuth(req: NextRequest): Promise<SellerAuthResult> {
  const auth = await requireAuth(req, { legacyHeader: "x-seller-user-id" });
  if (!auth.ok) return auth;
  const seller = await db.seller.findUnique({ where: { ownerId: auth.user.id } });
  if (!seller) {
    return {
      ok: false,
      response: forbidden("دسترسی غیرمجاز — حساب شما مالک هیچ فروشگاهی نیست", "SELLER_REQUIRED"),
    };
  }
  return { ok: true, user: auth.user, seller: seller as unknown as SellerContext["seller"] };
}

/** مالکیت محصول توسط فروشنده — Product.sellerId === Seller.id */
export async function sellerOwnsProduct(sellerId: string, productId: string): Promise<boolean> {
  const p = await db.product.findUnique({
    where: { id: productId },
    select: { sellerId: true },
  });
  return !!p && p.sellerId === sellerId;
}

export { isAdminRole, hasAnyRole, ADMIN_PANEL_ROLES, ROLES, ROLE_LABELS };
export type { AuthResult, AuthenticatedUser };
