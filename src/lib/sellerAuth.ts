import { NextRequest } from "next/server";

/* ================================================================
   گارد پنل فروشندگان — اکنون روی lib/authGuards (JWT Bearer) سوار است.
   «Authorization: Bearer <JWT>» الزامی است؛ هدر legacy «x-seller-user-id»
   فقط در Development پذیرفته می‌شود و در Production نادیده گرفته
   می‌شود (Phase 0).
   ================================================================ */
export { requireSellerOwner } from "@/lib/authGuards";

export function sellerUnauthorized(msg?: string) {
  return Response.json(
    { error: msg || "دسترسی غیرمجاز — ابتدا با حساب مالک فروشگاه وارد شوید", code: "UNAUTHORIZED" },
    { status: 403 }
  );
}

/** پاسخ خطای فروشگاه غیرفعال (برای اکشن‌های ثبت/ویرایش) */
export function sellerInactive(sellerName: string) {
  return Response.json(
    { error: `فروشگاه «${sellerName}» توسط مدیر غیرفعال شده است` },
    { status: 403 }
  );
}
