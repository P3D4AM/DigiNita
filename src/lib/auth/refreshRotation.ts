import { db } from "@/lib/db";
import { hashToken, generateRefreshToken, signAccessToken, REFRESH_TOKEN_TTL, ACCESS_TOKEN_TTL } from "@/lib/jwt";

/* ================================================================
   چرخش Refresh Token — Rotation با claim اتمیک
   ----------------------------------------------------------------
   مسئله: پیاده‌سازی ساده (read → check → revoke → issue) بین دو
   درخواست همزمان TOCTOU دارد؛ هر دو توکن تازه می‌گیرند و توکن
   قبلی عملاً دوبار مصرف می‌شود.

   راه‌حل:
   • claim با UPDATE شرطی اتمیک:
       UPDATE RefreshToken SET revokedAt = now
       WHERE id = ? AND revokedAt IS NULL AND expiresAt > now
     فقط برنده count=1 ادامه می‌دهد.
   • بازنده‌ها دو دسته‌اند:
       - revokedAt جدید (≤ GRACE_WINDOW): درخواست همزمان/تکراری →
         401 TOKEN_ALREADY_USED بدون ابطال بقیه نشست‌ها (نشست‌های
         کاربر بی‌دلیل از بین نمی‌روند)
       - revokedAt قدیمی: مصرف مجدد واقعی (replay) → کل زنجیره
         توکن‌های فعال کاربر باطل می‌شود ( theft detection )
   • صدور توکن جدید بعد از claim اتمیک — اگر این مرحله شکست بخورد،
     توکن قبلی همچنان باطل مانده است (fail-closed، بدون توکن یتیم).
   ================================================================ */

/** پنجره تشخیص درخواست همزمان — ثانیه */
export const ROTATION_GRACE_WINDOW_SECONDS = 30;

export interface RotationSuccess {
  ok: true;
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  expiresIn: number;
}

export interface RotationFailure {
  ok: false;
  status: number;
  code: string;
  message: string;
}

export type RotationResult = RotationSuccess | RotationFailure;

export interface RotateInput {
  /** توکن خام ارائه‌شده توسط کلاینت (dgr_…) */
  rawToken: string;
  userAgent?: string;
}

/**
 * چرخش امن توکن — تنها مسیر مجاز برای صدور refresh جدید.
 * همچنین مسیر revoke (خروج) در همین ماژول.
 */
export async function rotateRefreshToken(input: RotateInput): Promise<RotationResult> {
  const { rawToken } = input;
  if (!rawToken || !rawToken.startsWith("dgr_")) {
    return { ok: false, status: 400, code: "INVALID_TOKEN", message: "refresh_token نامعتبر است" };
  }

  const tokenHash = hashToken(rawToken);
  const stored = await db.refreshToken.findUnique({ where: { tokenHash }, include: { user: true } });

  if (!stored) {
    return { ok: false, status: 401, code: "INVALID_TOKEN", message: "refresh_token یافت نشد" };
  }

  if (stored.revokedAt) {
    const revokedMs = Date.now() - stored.revokedAt.getTime();
    if (revokedMs <= ROTATION_GRACE_WINDOW_SECONDS * 1000) {
      /* چرخش همین توکن چند لحظه پیش اتفاق افتاد — درخواست همزمان/تکراری.
         توکن قبلی دیگر قابل استفاده نیست (401) اما نشست‌های دیگر
         کاربر دست‌نخورده می‌مانند. */
      return {
        ok: false,
        status: 401,
        code: "TOKEN_ALREADY_USED",
        message: "این توکن همین حالا مصرف شده — از refresh_token جدید پاسخ قبلی استفاده کنید",
      };
    }
    /* مصرف مجدد یک توکن قدیمی = نشانه سرقت → ابطال کل زنجیره */
    await db.refreshToken.updateMany({
      where: { userId: stored.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return {
      ok: false,
      status: 401,
      code: "TOKEN_REUSE_DETECTED",
      message: "این توکن قبلاً باطل شده — تمام نشست‌های شما خروج اجباری شد",
    };
  }

  if (stored.expiresAt <= new Date()) {
    return {
      ok: false,
      status: 401,
      code: "TOKEN_EXPIRED",
      message: "refresh_token منقضی شده است — دوباره وارد شوید",
    };
  }

  if (stored.user?.blocked) {
    return { ok: false, status: 403, code: "USER_BLOCKED", message: "حساب شما غیرفعال است" };
  }

  /* ---------- claim اتمیک (بدون تراکنش تعاملی — سازگار با SQLite) ----------
     UPDATE شرطی یک‌جا اجرا می‌شود و اتمیک است: فقط یکی از درخواست‌های
     همزمان count=1 می‌گیرد. صدور توکن تازه پس از claim انجام می‌شود؛
     اگر آن مرحله شکست بخورد، توکن قبلی «قبلاً باطل» مانده است
     (fail-closed — هیچ مسیر دوبار مصرف ندارد). */
  const now = new Date();
  const newRefresh = generateRefreshToken();
  const newTokenHash = hashToken(newRefresh);
  const accessToken = signAccessToken(stored.user);
  const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL * 1000);
  const userAgent = (input.userAgent || stored.userAgent || "").slice(0, 200);

  let claim: { count: number };
  try {
    claim = await db.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
  } catch (e) {
    /* خطای گذرا قفل SQLite — یک تلاش مجدد امن */
    await new Promise((r) => setTimeout(r, 120));
    claim = await db.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null, expiresAt: { gt: now } },
      data: { revokedAt: now },
    });
  }
  if (claim.count === 0) {
    /* در بازه بین read و claim، درخواست دیگری برنده شد */
    return {
      ok: false,
      status: 401,
      code: "TOKEN_ALREADY_USED",
      message: "این توکن همین حالا مصرف شده — از refresh_token جدید پاسخ قبلی استفاده کنید",
    };
  }

  await db.refreshToken.create({
    data: { userId: stored.userId, tokenHash: newTokenHash, userAgent, expiresAt },
  });

  return {
    ok: true,
    accessToken,
    refreshToken: newRefresh,
    tokenType: "Bearer",
    expiresIn: ACCESS_TOKEN_TTL,
  };
}

/** ابطال توکن (خروج) — idempotent */
export async function revokeRefreshToken(rawToken: string): Promise<boolean> {
  if (!rawToken) return false;
  const tokenHash = hashToken(rawToken);
  const stored = await db.refreshToken.findUnique({ where: { tokenHash } });
  if (!stored || stored.revokedAt) return true;
  await db.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
  return true;
}
