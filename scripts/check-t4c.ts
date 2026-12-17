import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const polls = await db.poll.findMany({ where: { active: true, productId: { not: null } }, select: { id: true, question: true, productId: true }, take: 3 });
  for (const p of polls) {
    const prod = await db.product.findUnique({ where: { id: p.productId! }, select: { id: true, title: true } });
    console.log(JSON.stringify({ poll: p.question, product: prod?.title, productId: prod?.id }));
  }
}
main().finally(() => db.$disconnect());
