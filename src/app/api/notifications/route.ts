import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   صف اعلان‌های کاربر — هویت فقط از JWT (Phase 1.6)
   GET  → لیست + شمارنده خوانده‌نشده (کاربر خودِ توکن)
   POST → markRead(id) | markAllRead | delete(id) | clearAll
   ================================================================ */

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const mismatch = identityMismatch(auth.user, req.nextUrl.searchParams.get("userId"));
    if (mismatch) return mismatch;

    const notifications = await db.notification.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const unread = await db.notification.count({ where: { userId, read: false } });

    return NextResponse.json({
      notifications: notifications.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        icon: n.icon,
        link: n.link,
        read: n.read,
        createdAt: n.createdAt.toISOString(),
      })),
      unread,
    });
  } catch (e) {
    logRouteError("/api/notifications", e);
    return NextResponse.json({ notifications: [], unread: 0 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const { userId: clientUserId, action, id } = await req.json();
    const mismatch = identityMismatch(auth.user, clientUserId);
    if (mismatch) return mismatch;

    if (action === "markAllRead") {
      await db.notification.updateMany({ where: { userId, read: false }, data: { read: true } });
      return NextResponse.json({ ok: true, unread: 0 });
    }
    if (action === "markRead" && id) {
      await db.notification.updateMany({ where: { id, userId }, data: { read: true } });
      const unread = await db.notification.count({ where: { userId, read: false } });
      return NextResponse.json({ ok: true, unread });
    }
    if (action === "delete" && id) {
      await db.notification.deleteMany({ where: { id, userId } });
      const unread = await db.notification.count({ where: { userId, read: false } });
      return NextResponse.json({ ok: true, unread });
    }
    if (action === "clearAll") {
      await db.notification.deleteMany({ where: { userId } });
      return NextResponse.json({ ok: true, unread: 0 });
    }
    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/notifications", e);
    return NextResponse.json({ error: "خطا در پردازش" }, { status: 500 });
  }
}
