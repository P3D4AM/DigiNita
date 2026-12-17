import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashToken, signAccessToken, generateRefreshToken, REFRESH_TOKEN_TTL, ACCESS_TOKEN_TTL } from "@/lib/jwt";
import { enforceRateLimit } from "@/lib/rateLimit";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   POST /api/auth/refresh — چرخش Refresh Token (OAuth2 Rotation)
   توکن قدیمی باطل و جفت توکن تازه صادر می‌شود.
   action=revoke → خروج (ابطال توکن)
   ================================================================ */

export const POST = withApi("/api/auth/refresh", async (req: NextRequest) => {
  try {
    const limited = await enforceRateLimit(req, "auth-refresh");
    if (limited) return limited;

    const body = await req.json().catch(() => ({}));
    const { refreshToken, action } = body;
    if (!refreshToken || !refreshToken.startsWith("dgr_")) {
      return NextResponse.json({ error: "refresh_token نامعتبر است", code: "INVALID_TOKEN" }, { status: 400 });
    }

    const tokenHash = hashToken(refreshToken);
    const stored = await db.refreshToken.findUnique({ where: { tokenHash }, include: { user: true } });

    // خروج — ابطال توکن
    if (action === "revoke" || req.nextUrl.searchParams.get("revoke")) {
      if (stored && !stored.revokedAt) {
        await db.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
      }
      return NextResponse.json({ revoked: true });
    }

    if (!stored) {
      return NextResponse.json({ error: "refresh_token یافت نشد", code: "INVALID_TOKEN" }, { status: 401 });
    }
    if (stored.revokedAt) {
      // استفاده مجدد از توکن باطل‌شده = نشانه نشستن امنیت → ابطال کل زنجیره توکن‌های کاربر
      await db.refreshToken.updateMany({
        where: { userId: stored.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return NextResponse.json(
        { error: "این توکن قبلاً باطل شده — تمام نشست‌های شما خروج اجباری شد", code: "TOKEN_REUSE_DETECTED" },
        { status: 401 }
      );
    }
    if (stored.expiresAt <= new Date()) {
      return NextResponse.json({ error: "refresh_token منقضی شده است — دوباره وارد شوید", code: "TOKEN_EXPIRED" }, { status: 401 });
    }
    if (stored.user.blocked) {
      return NextResponse.json({ error: "حساب شما غیرفعال است" }, { status: 403 });
    }

    // چرخش: ابطال قدیمی + صدور جفت تازه
    await db.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    const accessToken = signAccessToken(stored.user);
    const newRefresh = generateRefreshToken();
    await db.refreshToken.create({
      data: {
        userId: stored.userId,
        tokenHash: hashToken(newRefresh),
        userAgent: (stored.userAgent || "").slice(0, 200),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL * 1000),
      },
    });

    return NextResponse.json({
      accessToken,
      refreshToken: newRefresh,
      tokenType: "Bearer",
      expiresIn: ACCESS_TOKEN_TTL,
    });
  } catch (e) {
    logRouteError("/api/auth/refresh", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
});
