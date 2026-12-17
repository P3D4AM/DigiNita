import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { bearerToken, verifyAccessToken } from "@/lib/jwt";

/* ================================================================
   Middleware مرکزی احراز هویت (Phase 1.1)

   اصل طلایی (Phase 1.2):
   هیچ Endpoint خصوصی نباید User ID را از Client به عنوان
   هویت قبول کند. هویت «فقط» از JWT می‌آید:

     Authorization: Bearer <JWT>
       → verifyAccessToken → payload.sub → DB User → Role

   استفاده در Route Handler ها:

     const auth = await requireAuth(req);
     if (!auth.ok) return auth.response;
     const user = auth.user;   // { id, role, ... }

   هدرهای legacy (x-admin-id / x-seller-user-id) فقط در
   Development پذیرفته می‌شوند (Phase 0) و در Production
   کاملاً نادیده گرفته می‌شوند.
   ================================================================ */

/** روش احراز هویت استفاده‌شده */
export type AuthVia = "jwt" | "legacy-header" | "query-token";

export interface AuthenticatedUser {
  id: string;
  role: string;
  phone: string;
  name: string | null;
  email: string | null;
  blocked: boolean;
  walletBalance: number;
  loyaltyPoints: number;
  [key: string]: unknown;
}

export interface AuthContext {
  user: AuthenticatedUser;
  via: AuthVia;
}

export type AuthResult =
  | { ok: true; user: AuthenticatedUser; via: AuthVia }
  | { ok: false; response: Response };

/** آیا هدرهای legacy مجازند؟ فقط خارج از Production */
const LEGACY_AUTH_ALLOWED = process.env.NODE_ENV !== "production";

/** خطای استاندارد ۴۰۱ با کد ماشینی‌خوان */
export function unauthorized(
  message = "دسترسی غیرمجاز — توکن معتبر ارائه دهید",
  code = "UNAUTHORIZED"
): Response {
  return Response.json(
    { error: message, code },
    { status: 401, headers: { "WWW-Authenticate": 'Bearer realm="digistore-api"' } }
  );
}

/** خطای ۴۰۳ نقش ناکافی */
export function forbidden(
  message = "دسترسی غیرمجاز — نقش شما برای این عملیات کافی نیست",
  code = "FORBIDDEN"
): Response {
  return Response.json({ error: message, code }, { status: 403 });
}

/* ---------------------------------------------------------------
   هسته احراز هویت — Bearer JWT (تنها روش معتبر در Production)
   --------------------------------------------------------------- */

/** بارگذاری کاربر از DB + چک مسدود بودن */
async function loadUser(userId: string): Promise<AuthenticatedUser | null> {
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user || user.blocked) return null;
  return user as unknown as AuthenticatedUser;
}

/** احراز هویت با توکن Bearer (هدر Authorization) */
export async function authenticateRequest(req: NextRequest): Promise<AuthContext | null> {
  const token = bearerToken(req.headers);
  if (!token) return null;
  const { valid, payload } = verifyAccessToken(token);
  if (!valid || !payload) return null;
  const user = await loadUser(payload.sub);
  if (!user) return null;
  return { user, via: "jwt" };
}

/**
 * احراز هویت با توکن از Query String — فقط برای مسیرهایی که
 * هدر نمی‌توانند بفرستند (EventSource/SSE، بعضی کلاینت‌های WebSocket).
 * ⚠️ هویت همچنان از JWT می‌آید؛ userId هرگز از کلاینت پذیرفته نمی‌شود.
 */
export async function authenticateWithToken(token: string | null): Promise<AuthContext | null> {
  if (!token) return null;
  const { valid, payload } = verifyAccessToken(token);
  if (!valid || !payload) return null;
  const user = await loadUser(payload.sub);
  if (!user) return null;
  return { user, via: "query-token" };
}

/** احراز هویت با هدر legacy — فقط Development */
async function authenticateLegacyHeader(
  req: NextRequest,
  legacyHeader: string
): Promise<AuthContext | null> {
  if (!LEGACY_AUTH_ALLOWED) return null;
  const id = req.headers.get(legacyHeader);
  if (!id) return null;
  const user = await loadUser(id);
  if (!user) return null;
  return { user, via: "legacy-header" };
}

/* ---------------------------------------------------------------
   requireAuth — دروازه اصلی همه Endpoint های خصوصی
   --------------------------------------------------------------- */

export interface RequireAuthOptions {
  /** هدر legacy مجاز برای Development (مثل "x-admin-id") */
  legacyHeader?: string;
  /** توکن جایگزین (مثلاً از query برای SSE) */
  token?: string | null;
}

/**
 * الزام احراز هویت — خروجی همیشه یکی از دو حالت است:
 *
 *   { ok: true,  user, via }  → ادامه بده؛ هویت = user
 *   { ok: false, response }   → همین Response را برگردان (401)
 */
export async function requireAuth(
  req: NextRequest,
  opts: RequireAuthOptions = {}
): Promise<AuthResult> {
  // ۱) توکن صریح (SSE و مسیرهای بدون هدر)
  if (opts.token !== undefined) {
    const ctx = await authenticateWithToken(opts.token);
    if (!ctx) return { ok: false, response: unauthorized() };
    return { ok: true, user: ctx.user, via: ctx.via };
  }

  // ۲) Bearer JWT از هدر — تنها روش Production
  const ctx = await authenticateRequest(req);
  if (ctx) return { ok: true, user: ctx.user, via: ctx.via };

  // ۳) هدر legacy — فقط Development
  if (opts.legacyHeader && LEGACY_AUTH_ALLOWED) {
    const legacy = await authenticateLegacyHeader(req, opts.legacyHeader);
    if (legacy) return { ok: true, user: legacy.user, via: legacy.via };
  }

  return { ok: false, response: unauthorized() };
}

/** هویت اختیاری — برای نقاط عمومی که JWT دارند اما الزامی نیست */
export async function optionalAuth(req: NextRequest): Promise<AuthenticatedUser | null> {
  const ctx = await authenticateRequest(req);
  return ctx?.user ?? null;
}

/* ---------------------------------------------------------------
   گارد «اصل طلایی» — هر جا کلاینت userId فرستاد، باید با
   هویت JWT یکی باشد؛ وگرنه 403 صریح.
   --------------------------------------------------------------- */

/**
 * چک تطابق هویت کلاینت با هویت JWT.
 * کلاینت چیزی نفرستاده → null (ادامه بده).
 * کلایتن همان id توکن را فرستاده → null (بی‌خطر).
 * id دیگری فرستاده → Response 403 (بازگردان همین را).
 */
export function identityMismatch(
  user: AuthenticatedUser,
  clientUserId: unknown
): Response | null {
  if (clientUserId === undefined || clientUserId === null || clientUserId === "") return null;
  if (String(clientUserId) === String(user.id)) return null;
  return forbidden(
    "دسترسی غیرمجاز — هویت ارسالی با توکن احراز هویت شما مطابقت ندارد",
    "IDENTITY_MISMATCH"
  );
}
