import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const qCount = await db.question.count();
  console.log("total questions:", qCount);
  const topProducts = await db.question.groupBy({ by: ["productId"], _count: true, orderBy: { _count: { productId: "desc" } }, take: 3 });
  for (const t of topProducts) {
    const p = await db.product.findUnique({ where: { id: t.productId }, select: { id: true, title: true } });
    console.log(t._count, p?.id, p?.title?.slice(0, 40));
  }
  console.log("coupons:", await db.coupon.count());
}
main().finally(() => db.$disconnect());
