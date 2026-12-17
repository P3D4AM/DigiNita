import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const orders = await db.order.findMany({ where: { status: { not: "cancelled" } } });
  let withSeller = 0, totalItems = 0, sellerItems = 0;
  const gross = new Map<string, number>();
  for (const o of orders) {
    const items = JSON.parse(o.items || "[]");
    let has = false;
    for (const it of items) {
      totalItems++;
      if (it.sellerId) { sellerItems++; has = true; gross.set(it.sellerId, (gross.get(it.sellerId)||0) + (it.price||0)*(it.qty||1)); }
    }
    if (has) withSeller++;
  }
  console.log("orders:", orders.length, "withSeller:", withSeller, "sellerItems:", sellerItems, "/", totalItems);
  for (const [sid, g] of gross) console.log(sid.slice(-6), g);
}
main().finally(() => db.$disconnect());
