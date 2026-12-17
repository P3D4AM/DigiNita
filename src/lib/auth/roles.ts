/* ================================================================
   نقش‌های استاندارد پروژه (Phase 1.7)

   از ابتدا استاندارد شده‌اند تا پروژه بدون مهاجرت آینده بزرگ شود.
   مقدارها lowercase در DB ذخیره می‌شوند (User.role: String).

   سلسله‌مراتب:
     user (10) < seller (20) < editor/support (30)
     < accountant (40) < admin (80) < super_admin (100)
   ================================================================ */

export const ROLES = {
  USER: "user",
  SELLER: "seller",
  ADMIN: "admin",
  SUPER_ADMIN: "super_admin",
  SUPPORT: "support",
  EDITOR: "editor",
  ACCOUNTANT: "accountant",
} as const;

export type Role = (typeof ROLES)[keyof typeof ROLES];

/** برچسب فارسی نقش‌ها برای UI */
export const ROLE_LABELS: Record<string, string> = {
  [ROLES.USER]: "کاربر",
  [ROLES.SELLER]: "فروشنده",
  [ROLES.ADMIN]: "مدیر",
  [ROLES.SUPER_ADMIN]: "مدیر ارشد",
  [ROLES.SUPPORT]: "پشتیبانی",
  [ROLES.EDITOR]: "ویراستار",
  [ROLES.ACCOUNTANT]: "حسابدار",
};

/** سطح هر نقش در سلسله‌مراتب (هرچه بیشتر، دسترسی گسترده‌تر) */
export const ROLE_LEVELS: Record<string, number> = {
  [ROLES.USER]: 10,
  [ROLES.SELLER]: 20,
  [ROLES.EDITOR]: 30,
  [ROLES.SUPPORT]: 30,
  [ROLES.ACCOUNTANT]: 40,
  [ROLES.ADMIN]: 80,
  [ROLES.SUPER_ADMIN]: 100,
};

/** همه نقش‌های شناخته‌شده — برای اعتبارسنجی ورودی */
export const ALL_ROLES: string[] = Object.values(ROLES);

/** نقش معتبر است؟ */
export function isValidRole(role: unknown): role is string {
  return typeof role === "string" && role in ROLE_LABELS;
}

/** سطح نقش — نقش ناشناخته = سطح کاربر عادی */
export function roleLevel(role: string | null | undefined): number {
  if (!role) return 0;
  return ROLE_LEVELS[role] ?? 0;
}

/** آیا این نقش، دسترسی کامل پنل مدیریت دارد؟ (admin | super_admin) */
export function isAdminRole(role: string | null | undefined): boolean {
  return role === ROLES.ADMIN || role === ROLES.SUPER_ADMIN;
}

/** آیا نقش حداقل سطح نقش موردنیاز را دارد؟ */
export function roleAtLeast(role: string | null | undefined, minRole: string): boolean {
  return roleLevel(role) >= roleLevel(minRole);
}

/** آیا نقش در فهرست نقش‌های مجاز است؟ */
export function hasAnyRole(role: string | null | undefined, allowed: string[]): boolean {
  if (!role) return false;
  return allowed.includes(role);
}

/** نقش‌های دسترسی‌دار به پنل مدیریت (کامل) */
export const ADMIN_PANEL_ROLES: string[] = [ROLES.ADMIN, ROLES.SUPER_ADMIN];
