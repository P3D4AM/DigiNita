import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
(async () => {
  const phones = ["09190000001", "09190000002", "09190000003", "09190000011", "09190000012"];
  const users = await db.user.findMany({ where: { phone: { in: phones } }, select: { id: true } });
  const ids = users.map(u => u.id);
  if (ids.length) {
    const orders = await db.order.findMany({ where: { userId: { in: ids } }, select: { id: true } });
    const oids = orders.map(o => o.id);
    if (oids.length) {
      await db.payment.deleteMany({ where: { orderId: { in: oids } } });
      await db.orderItem.deleteMany({ where: { orderId: { in: oids } } });
      await db.orderShippingAddress.deleteMany({ where: { orderId: { in: oids } } });
      await db.walletTransaction.deleteMany({ where: { orderId: { in: oids } } });
      await db.loyaltyTransaction.deleteMany({ where: { orderId: { in: oids } } });
      await db.returnRequest.deleteMany({ where: { orderId: { in: oids } } });
      await db.shipment.deleteMany({ where: { orderId: { in: oids } } });
      await db.order.deleteMany({ where: { id: { in: oids } } });
    }
    await db.payment.deleteMany({ where: { userId: { in: ids } } });
    await db.walletTransaction.deleteMany({ where: { userId: { in: ids } } });
    await db.loyaltyTransaction.deleteMany({ where: { userId: { in: ids } } });
    await db.notification.deleteMany({ where: { userId: { in: ids } } });
    await db.orderRequest.deleteMany({ where: { userId: { in: ids } } });
    await db.missionProgress.deleteMany({ where: { userId: { in: ids } } });
    await db.userBadge.deleteMany({ where: { userId: { in: ids } } });
    await db.spinLog.deleteMany({ where: { userId: { in: ids } } });
    await db.address.deleteMany({ where: { userId: { in: ids } } });
    await db.comment.deleteMany({ where: { userId: { in: ids } } });
    await db.question.deleteMany({ where: { userId: { in: ids } } });
    await db.chatMessage.deleteMany({ where: { senderId: { in: ids } } });
    await db.chatConversation.deleteMany({ where: { buyerId: { in: ids } } });
    await db.sellerRequest.deleteMany({ where: { userId: { in: ids } } });
    await db.refreshToken.deleteMany({ where: { userId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
  const tps = await db.product.findMany({ where: { title: { startsWith: "تست فاز" } }, select: { id: true } });
  const tpIds = tps.map(p => p.id);
  if (tpIds.length) {
    await db.orderItem.deleteMany({ where: { productId: { in: tpIds } } });
    await db.comment.deleteMany({ where: { productId: { in: tpIds } } });
    await db.question.deleteMany({ where: { productId: { in: tpIds } } });
    await db.product.deleteMany({ where: { id: { in: tpIds } } });
  }
  await db.coupon.deleteMany({ where: { code: { startsWith: "PHASE2-" } } });
  console.log(`پاک‌سازی شد: ${ids.length} کاربر، ${tpIds.length} محصول`);
  await db.$disconnect();
})();
