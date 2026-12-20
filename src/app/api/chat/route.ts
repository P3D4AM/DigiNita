import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   چت زنده خریدار ↔ فروشنده — سمت خریدار (هویت فقط از JWT — Phase 1.6)
   GET  /api/chat                    → گفتگوهای من + شمارنده خوانده‌نشده
   GET  /api/chat?id=<convId>        → پیام‌های یک گفتگو (+ mark read)
   POST /api/chat { action: "start" }   → ایجاد/یافتن گفتگو با فروشنده
   POST /api/chat { action: "send" }    → ارسال پیام
   ================================================================ */

function serializeConversation(c: any, unread: number) {
  return {
    id: c.id,
    buyerId: c.buyerId,
    buyerName: c.buyer?.name || "خریدار",
    sellerId: c.sellerId,
    sellerName: c.seller?.name || "فروشنده",
    sellerLogo: c.seller?.logo || "🏬",
    productId: c.productId,
    productTitle: c.productTitle,
    lastMessage: c.lastMessage,
    lastMessageAt: c.lastMessageAt instanceof Date ? c.lastMessageAt.toISOString() : c.lastMessageAt,
    unread,
  };
}

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const convId = sp.get("id");

    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const mismatch = identityMismatch(auth.user, sp.get("userId"));
    if (mismatch) return mismatch;

    /* ---------- پیام‌های یک گفتگو ---------- */
    if (convId) {
      const conv = await db.chatConversation.findUnique({
        where: { id: convId },
        include: { seller: true, buyer: true },
      });
      if (!conv) return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });
      // فقط خریدار یا مالک فروشگاه دسترسی دارد
      const seller = await db.seller.findUnique({ where: { ownerId: userId } });
      if (conv.buyerId !== userId && seller?.id !== conv.sellerId) {
        return NextResponse.json({ error: "دسترسی غیرمجاز" }, { status: 403 });
      }

      const isBuyer = conv.buyerId === userId;
      const messages = await db.chatMessage.findMany({
        where: { conversationId: convId },
        orderBy: { createdAt: "asc" },
        take: 200,
      });

      // علامت‌گذاری خوانده‌شده
      if (isBuyer && conv.unreadForBuyer > 0) {
        await db.chatConversation.update({ where: { id: convId }, data: { unreadForBuyer: 0 } });
      }
      if (!isBuyer && conv.unreadForSeller > 0) {
        await db.chatConversation.update({ where: { id: convId }, data: { unreadForSeller: 0 } });
      }

      return NextResponse.json({
        conversation: serializeConversation(
          { ...conv, unreadForBuyer: 0, unreadForSeller: 0 },
          0
        ),
        messages: messages.map((m) => ({
          id: m.id,
          senderId: m.senderId,
          senderType: m.senderType,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
        me: { id: userId, role: isBuyer ? "buyer" : "seller" },
      });
    }

    /* ---------- گفتگوهای من (به‌عنوان خریدار) ---------- */
    const convs = await db.chatConversation.findMany({
      where: { buyerId: userId },
      include: { seller: true, buyer: true },
      orderBy: { lastMessageAt: "desc" },
      take: 50,
    });
    return NextResponse.json({
      conversations: convs.map((c) => serializeConversation(c, c.unreadForBuyer)),
      totalUnread: convs.reduce((a, c) => a + c.unreadForBuyer, 0),
    });
  } catch (e) {
    logRouteError("/api/chat", e);
    return NextResponse.json({ error: "خطا در دریافت گفتگوها" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const userId = auth.user.id;

    const { action, userId: clientUserId, sellerId, productId, conversationId, body } = await req.json();
    const mismatch = identityMismatch(auth.user, clientUserId);
    if (mismatch) return mismatch;

    /* ---------- شروع گفتگو ---------- */
    if (action === "start") {
      if (!sellerId) return NextResponse.json({ error: "فروشنده مشخص نشده است" }, { status: 400 });
      const seller = await db.seller.findUnique({ where: { id: sellerId } });
      if (!seller || !seller.active) {
        return NextResponse.json({ error: "این فروشگاه در دسترس نیست" }, { status: 400 });
      }
      // اگر خودش مالک این فروشگاه است
      if (seller.ownerId === userId) {
        return NextResponse.json({ error: "این فروشگاه متعلق به خودتان است" }, { status: 400 });
      }

      let productTitle: string | null = null;
      if (productId) {
        const p = await db.product.findUnique({ where: { id: productId }, select: { title: true } });
        productTitle = p?.title || null;
      }

      // گفتگوی قبلی با همین فروشنده/کالا را پیدا کن
      let conv = await db.chatConversation.findFirst({
        where: { buyerId: userId, sellerId, productId: productId || null },
      });
      if (!conv) {
        conv = await db.chatConversation.create({
          data: {
            buyerId: userId,
            sellerId,
            productId: productId || null,
            productTitle,
            lastMessage: "گفتگو آغاز شد",
          },
        });
        // اعلان به مالک فروشگاه
        if (seller.ownerId) {
          await db.notification.create({
            data: {
              userId: seller.ownerId,
              type: "seller",
              title: "گفتگوی جدید با خریدار",
              body: "یک خریدار گفتگوی جدیدی را با فروشگاه شما آغاز کرد.",
              icon: "chat",
              link: "seller-panel",
            },
          }).catch(() => {});
        }
      }
      return NextResponse.json({ conversation: { id: conv.id } });
    }

    /* ---------- ارسال پیام ---------- */
    if (action === "send") {
      if (!conversationId || !body?.trim()) {
        return NextResponse.json({ error: "متن پیام خالی است" }, { status: 400 });
      }
      const conv = await db.chatConversation.findUnique({
        where: { id: conversationId },
        include: { seller: true, buyer: true },
      });
      if (!conv) return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });

      const isBuyer = conv.buyerId === userId;
      const seller = await db.seller.findUnique({ where: { ownerId: userId } });
      const isSellerOwner = seller?.id === conv.sellerId;
      if (!isBuyer && !isSellerOwner) {
        return NextResponse.json({ error: "دسترسی غیرمجاز" }, { status: 403 });
      }

      const senderType = isBuyer ? "buyer" : "seller";
      const msg = await db.chatMessage.create({
        data: {
          conversationId,
          senderId: userId,
          senderType,
          body: body.trim().slice(0, 1000),
        },
      });
      await db.chatConversation.update({
        where: { id: conversationId },
        data: {
          lastMessage: body.trim().slice(0, 80),
          lastMessageAt: new Date(),
          ...(isBuyer
            ? { unreadForSeller: { increment: 1 } }
            : { unreadForBuyer: { increment: 1 } }),
        },
      });

      // اعلان درون‌برنامه‌ای به طرف مقابل
      if (isBuyer && conv.seller.ownerId) {
        await db.notification.create({
          data: {
            userId: conv.seller.ownerId,
            type: "seller",
            title: `پیام جدید از ${conv.buyer?.name || "خریدار"}`,
            body: body.trim().slice(0, 100),
            icon: "chat",
            link: "seller-panel",
          },
        }).catch(() => {});
      } else if (!isBuyer) {
        await db.notification.create({
          data: {
            userId: conv.buyerId,
            type: "seller",
            title: `پاسخ جدید از ${conv.seller.name}`,
            body: body.trim().slice(0, 100),
            icon: "chat",
            link: "chat",
          },
        }).catch(() => {});
      }

      // پیام بلادرنگ از طریق WebSocket به هر دو طرف گفتگو (خریدار + مالک فروشگاه)
      {
        const { emitRealtime } = await import("@/lib/realtime");
        const payloadMsg = {
          id: msg.id,
          conversationId,
          senderId: msg.senderId,
          senderType: msg.senderType,
          body: msg.body,
          createdAt: msg.createdAt.toISOString(),
        };
        emitRealtime(`user:${conv.buyerId}`, "chat:message", { conversationId, message: payloadMsg }).catch(() => {});
        if (conv.seller?.ownerId) {
          emitRealtime(`user:${conv.seller.ownerId}`, "chat:message", { conversationId, message: payloadMsg }).catch(() => {});
        }
      }

      return NextResponse.json({
        ok: true,
        message: {
          id: msg.id,
          senderId: msg.senderId,
          senderType: msg.senderType,
          body: msg.body,
          createdAt: msg.createdAt.toISOString(),
        },
      });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/chat", e);
    return NextResponse.json({ error: "خطا در پردازش" }, { status: 500 });
  }
}
