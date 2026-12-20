import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSellerOwner, sellerUnauthorized } from "@/lib/sellerAuth";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   پنل فروشندگان — صندوق چت با خریداران
   GET  ?id= → پیام‌های یک گفتگو | بدون id → لیست گفتگوها
   POST { action: "send", conversationId, body } → پاسخ فروشنده
   ================================================================ */

export async function GET(req: NextRequest) {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;

  try {
    const convId = req.nextUrl.searchParams.get("id");

    if (convId) {
      const conv = await db.chatConversation.findUnique({
        where: { id: convId },
        include: { buyer: true, seller: true },
      });
      if (!conv || conv.sellerId !== seller.id) {
        return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });
      }
      const messages = await db.chatMessage.findMany({
        where: { conversationId: convId },
        orderBy: { createdAt: "asc" },
        take: 200,
      });
      if (conv.unreadForSeller > 0) {
        await db.chatConversation.update({ where: { id: convId }, data: { unreadForSeller: 0 } });
      }
      return NextResponse.json({
        conversation: {
          id: conv.id,
          buyerId: conv.buyerId,
          buyerName: conv.buyer?.name || "خریدار",
          buyerPhone: conv.buyer?.phone || "",
          sellerId: conv.sellerId,
          sellerName: conv.seller?.name || "",
          sellerLogo: conv.seller?.logo || "🏬",
          productId: conv.productId,
          productTitle: conv.productTitle,
          lastMessage: conv.lastMessage,
          lastMessageAt: conv.lastMessageAt.toISOString(),
          unread: 0,
        },
        messages: messages.map((m) => ({
          id: m.id,
          senderId: m.senderId,
          senderType: m.senderType,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        })),
        me: { id: ctx.user.id, role: "seller" },
      });
    }

    const convs = await db.chatConversation.findMany({
      where: { sellerId: seller.id },
      include: { buyer: true },
      orderBy: { lastMessageAt: "desc" },
      take: 50,
    });
    return NextResponse.json({
      conversations: convs.map((c) => ({
        id: c.id,
        buyerId: c.buyerId,
        buyerName: c.buyer?.name || "خریدار",
        sellerId: c.sellerId,
        sellerName: seller.name,
        sellerLogo: seller.logo,
        productId: c.productId,
        productTitle: c.productTitle,
        lastMessage: c.lastMessage,
        lastMessageAt: c.lastMessageAt.toISOString(),
        unread: c.unreadForSeller,
      })),
      totalUnread: convs.reduce((a, c) => a + c.unreadForSeller, 0),
    });
  } catch (e) {
    logRouteError("/api/seller-panel/chat", e);
    return NextResponse.json({ error: "خطا در دریافت گفتگوها" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();
  const { seller } = ctx;

  try {
    const { action, conversationId, body } = await req.json();

    if (action === "send") {
      if (!conversationId || !body?.trim()) {
        return NextResponse.json({ error: "متن پیام خالی است" }, { status: 400 });
      }
      const conv = await db.chatConversation.findUnique({
        where: { id: conversationId },
        include: { seller: true },
      });
      if (!conv || conv.sellerId !== seller.id) {
        return NextResponse.json({ error: "گفتگو یافت نشد" }, { status: 404 });
      }

      const msg = await db.chatMessage.create({
        data: {
          conversationId,
          senderId: ctx.user.id,
          senderType: "seller",
          body: body.trim().slice(0, 1000),
        },
      });
      await db.chatConversation.update({
        where: { id: conversationId },
        data: {
          lastMessage: body.trim().slice(0, 80),
          lastMessageAt: new Date(),
          unreadForBuyer: { increment: 1 },
        },
      });

      // اعلان به خریدار
      await db.notification.create({
        data: {
          userId: conv.buyerId,
          type: "seller",
          title: `پاسخ جدید از ${seller.name}`,
          body: body.trim().slice(0, 100),
          icon: "chat",
          link: "chat",
        },
      }).catch(() => {});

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
    logRouteError("/api/seller-panel/chat", e);
    return NextResponse.json({ error: "خطا در پردازش" }, { status: 500 });
  }
}
