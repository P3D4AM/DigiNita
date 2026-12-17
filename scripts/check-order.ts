import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const o = await db.order.findFirst({ orderBy: { createdAt: "desc" } });
  if (o) {
    console.log("order:", o.id.slice(-8));
    console.log("paymentMethod:", o.paymentMethod, "| gateway:", o.gateway, "| ref:", o.paymentRef);
    console.log("payable:", o.payable, "| couponCode:", o.couponCode, "| couponDiscount:", o.couponDiscount, "| status:", o.status);
  }
}
main().finally(() => db.$disconnect());
