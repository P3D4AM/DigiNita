import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { ensureReferralCode, applyReferral } from "@/lib/gamify";
import {
  signAccessToken,
  generateRefreshToken,
  hashToken,
  REFRESH_TOKEN_TTL,
  ACCESS_TOKEN_TTL,
} from "@/lib/jwt";
import { hashPassword, verifyPasswordWithLegacy } from "@/lib/password";
import { enforceRateLimit } from "@/lib/rateLimit";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   OAuth2 Password Grant + JWT
   - login/register → صدور access_token (JWT ۱۵ دقیقه) + refresh_token (۳۰ روز)
   - چرخش /api/auth/refresh — توکن تازه با هر تمدید
   ================================================================ */

function serializeUser(u: any) {
  return {
    id: u.id,
    name: u.name,
    phone: u.phone,
    email: u.email,
    role: u.role,
    blocked: !!u.blocked,
    walletBalance: u.walletBalance,
    loyaltyPoints: u.loyaltyPoints,
    xp: u.xp,
    spins: u.spins,
    /** خلاصه فروشگاه متعلق به کاربر (برای پنل فروشندگی) */
    seller: u.ownedSeller
      ? { id: u.ownedSeller.id, name: u.ownedSeller.name, logo: u.ownedSeller.logo, active: u.ownedSeller.active, slug: u.ownedSeller.slug }
      : null,
  };
}

async function userWithSeller(userId: string) {
  return db.user.findUnique({
    where: { id: userId },
    include: { ownedSeller: true },
  });
}

/** صدور جفت توکن OAuth2 — access (JWT) + refresh (opaque, hash در DB) */
async function issueTokens(user: { id: string; role: string }, userAgent = "") {
  const accessToken = signAccessToken(user);
  const refreshToken = generateRefreshToken();
  await db.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      userAgent: userAgent.slice(0, 200),
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL * 1000),
    },
  });
  return {
    accessToken,
    refreshToken,
    tokenType: "Bearer" as const,
    expiresIn: ACCESS_TOKEN_TTL,
  };
}

export const POST = withApi("/api/auth", async (req: NextRequest) => {
  try {
    // Rate limit (Phase 6.3): login 10/min/IP — ضد brute-force (Redis در production)
    const limited = await enforceRateLimit(req, "login");
    if (limited) return limited;

    const { mode, phone, password, name, email, referralCode } = await req.json();

    if (!phone || !password) {
      return NextResponse.json({ error: "شماره موبایل و رمز عبور الزامی است" }, { status: 400 });
    }

    if (mode === "register") {
      const existing = await db.user.findUnique({ where: { phone } });
      if (existing) {
        return NextResponse.json({ error: "این شماره موبایل قبلاً ثبت شده است. وارد شوید." }, { status: 400 });
      }
      if (password.length < 6) {
        return NextResponse.json({ error: "رمز عبور باید حداقل ۶ کاراکتر باشد" }, { status: 400 });
      }
      const passwordHash = await hashPassword(password);
      const user = await db.user.create({
        data: {
          phone, password: passwordHash, name: name || "کاربر دیجی‌استور", email,
          walletBalance: 0,
          loyaltyPoints: 100, // هدیه خوش‌آمدگویی باشگاه مشتریان
          spins: 1, // 🎡 یک شانس رایگان گردونه شانس برای شروع بازی!
        },
      });
      await db.loyaltyTransaction.create({
        data: {
          userId: user.id,
          points: 100,
          type: "bonus",
          description: "هدیه خوش‌آمدگویی — عضویت در باشگاه مشتریان دیجی‌استور",
        },
      });
      await ensureReferralCode(user.id);
      // اعمال کد معرف (در صورت وارد شدن)
      let referralError: string | null = null;
      if (referralCode?.trim()) {
        const r = await applyReferral(user.id, referralCode);
        if (r.error) referralError = r.error;
      }
      const fresh = await userWithSeller(user.id);
      const tokens = await issueTokens(user, req.headers.get("user-agent") || "");
      // Webhook: رویداد ثبت‌نام کاربر جدید
      import("@/lib/webhooks")
        .then(({ dispatchWebhookEvent }) =>
          dispatchWebhookEvent("user.registered", { userId: user.id, name: user.name, referralCode: referralCode || null })
        )
        .catch(() => {});
      return NextResponse.json({
        user: serializeUser(fresh),
        referralError,
        ...tokens,
      });
    }

    // login — رمزها با Argon2id هش شده‌اند؛ رکوردهای قدیمی plaintext
    // در اولین ورود موفق به‌صورت خودکار rehash می‌شوند (مهاجرت تنبل)
    const user = await db.user.findUnique({ where: { phone } });
    if (!user) {
      return NextResponse.json({ error: "شماره موبایل یا رمز عبور اشتباه است" }, { status: 401 });
    }
    const { ok, needsRehash } = await verifyPasswordWithLegacy(user.password, password);
    if (!ok) {
      return NextResponse.json({ error: "شماره موبایل یا رمز عبور اشتباه است" }, { status: 401 });
    }
    if (needsRehash) {
      // مهاجرت تنبل: plaintext قدیمی → Argon2id
      await db.user.update({
        where: { id: user.id },
        data: { password: await hashPassword(password) },
      }).catch(() => {});
    }
    if (user.blocked) {
      return NextResponse.json({ error: "حساب شما توسط مدیر غیرفعال شده است. با پشتیبانی تماس بگیرید." }, { status: 403 });
    }
    const withSeller = await userWithSeller(user.id);
    const tokens = await issueTokens(user, req.headers.get("user-agent") || "");
    return NextResponse.json({
      user: serializeUser(withSeller),
      ...tokens,
    });
  } catch (e) {
    logRouteError("/api/auth", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
});
