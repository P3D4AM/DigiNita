import { NextRequest, NextResponse } from "next/server";
import { rotateRefreshToken, revokeRefreshToken } from "@/lib/auth/refreshRotation";
import { enforceRateLimit } from "@/lib/rateLimit";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   POST /api/auth/refresh — چرخش Refresh Token (OAuth2 Rotation)
   توکن قدیمی باطل و جفت توکن تازه صادر می‌شود.
   claim اتمیک (updateMany شرطی) → درخواست‌های همزمان فقط یکی
   برنده می‌شوند؛ بقیه 401 TOKEN_ALREADY_USED می‌گیرند (بدون ابطال
   نشست‌های دیگر کاربر).
   action=revoke → خروج (ابطال توکن)
   ================================================================ */

export const POST = withApi("/api/auth/refresh", async (req: NextRequest) => {
  try {
    const limited = await enforceRateLimit(req, "auth-refresh");
    if (limited) return limited;

    const body = await req.json().catch(() => ({}));
    const { refreshToken, action } = body;

    // خروج — ابطال توکن
    if (action === "revoke" || req.nextUrl.searchParams.get("revoke")) {
      if (typeof refreshToken === "string" && refreshToken) {
        await revokeRefreshToken(refreshToken);
      }
      return NextResponse.json({ revoked: true });
    }

    if (typeof refreshToken !== "string" || !refreshToken) {
      return NextResponse.json({ error: "refresh_token نامعتبر است", code: "INVALID_TOKEN" }, { status: 400 });
    }

    const result = await rotateRefreshToken({
      rawToken: refreshToken,
      userAgent: req.headers.get("user-agent") || "",
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.message, code: result.code }, { status: result.status });
    }

    return NextResponse.json({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      tokenType: result.tokenType,
      expiresIn: result.expiresIn,
    });
  } catch (e) {
    logRouteError("/api/auth/refresh", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
});
