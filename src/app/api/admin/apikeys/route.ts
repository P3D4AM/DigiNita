import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import {
  generateRawApiKey,
  hashApiKey,
  apiKeyDisplayPrefix,
  maskApiKey,
  API_SCOPES,
} from "@/lib/auth/apiKey";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   API Keys — /api/admin/apikeys  (گارد JWT ادمین)
   تبادل داده با نرم‌افزارهای خارجی (X-API-Key)

   Phase 6.1 — ذخیره فقط هش (SHA-256):
   • POST create  → کلید خام «یک‌بار» در پاسخ برمی‌گردد و دیگر هرگز
   • GET          → فقط پیشوند ماسک‌شده (dk_a1b2c3d4e5…)
   • کلید خام در DB وجود ندارد؛ گم شدن = ساخت کلید جدید

   POST → create | toggle | delete
   ================================================================ */

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  const keys = await db.apiKey.findMany({ orderBy: { createdAt: "desc" } });
  const active = keys.filter((k) => k.active).length;
  const usedRecently = await db.apiKey.count({
    where: { lastUsedAt: { gte: new Date(Date.now() - 24 * 3600_000) } },
  });

  return NextResponse.json({
    keys: keys.map((k) => ({
      id: k.id,
      name: k.name,
      /* فقط پیشوند — کلید کامل قابل بازگردانی نیست */
      keyMasked: maskApiKey(k.keyPrefix),
      scopes: (k.scopes || "read").split(","),
      active: k.active,
      lastUsedAt: k.lastUsedAt?.toISOString() || null,
      createdAt: k.createdAt.toISOString(),
    })),
    stats: { total: keys.length, active, usedRecently },
    policy: {
      hashed: true,
      note: "کلید جدید فقط هنگام ساخته‌شدن یک‌بار نمایش داده می‌شود؛ ذخیره آن بر عهده شماست.",
    },
  });
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const { action, id, name, scopes } = await req.json();

    if (action === "create") {
      if (!name?.trim()) return NextResponse.json({ error: "نام کلید الزامی است" }, { status: 400 });
      const cleanScopes = (Array.isArray(scopes) ? scopes : ["read"]).filter((s: string) =>
        (API_SCOPES as readonly string[]).includes(s)
      );
      const rawKey = generateRawApiKey();
      const key = await db.apiKey.create({
        data: {
          name: name.trim(),
          /* فقط هش ذخیره می‌شود — Phase 6.1 */
          key: hashApiKey(rawKey),
          keyPrefix: apiKeyDisplayPrefix(rawKey),
          scopes: (cleanScopes.length ? cleanScopes : ["read"]).join(","),
          active: true,
        },
      });
      /* کلید خام فقط این یک‌بار برمی‌گردد (show once) */
      return NextResponse.json({ ok: true, key: { id: key.id, key: rawKey, shownOnce: true } });
    }

    if (action === "toggle") {
      const k = await db.apiKey.findUnique({ where: { id } });
      if (!k) return NextResponse.json({ error: "کلید یافت نشد" }, { status: 404 });
      await db.apiKey.update({ where: { id }, data: { active: !k.active } });
      return NextResponse.json({ ok: true, active: !k.active });
    }

    if (action === "delete") {
      await db.apiKey.delete({ where: { id } });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/apikeys", e);
    return NextResponse.json({ error: "خطای سرور" }, { status: 500 });
  }
}
