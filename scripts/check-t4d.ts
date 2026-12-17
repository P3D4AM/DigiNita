import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const txs = await db.loyaltyTransaction.findMany({
    orderBy: { createdAt: "desc" },
    take: 4,
  });
  for (const t of txs) console.log("loyalty:", t.points, "|", t.type, "|", t.description.slice(0, 60));
  const u = await db.user.findUnique({ where: { phone: "09121234567" }, select: { loyaltyPoints: true, walletBalance: true } });
  console.log("demo user now:", JSON.stringify(u));
  const orders = await db.order.findMany({ orderBy: { createdAt: "desc" }, take: 2 });
  for (const o of orders) {
    const d = JSON.parse(o.address);
    console.log("order:", o.id.slice(-8), "| payable:", o.payable, "| method:", o.paymentMethod, "| ref:", o.paymentRef, "| city:", d.city);
  }
}
main().finally(() => db.$disconnect());
