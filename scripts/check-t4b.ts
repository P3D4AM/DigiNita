import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const admin = await db.user.findUnique({ where: { phone: "09129999999" } });
  console.log("admin:", JSON.stringify({ id: admin?.id, balance: admin?.walletBalance, points: admin?.loyaltyPoints }));
  const txs = await db.walletTransaction.findMany({
    where: { userId: admin!.id },
    orderBy: { createdAt: "asc" },
  });
  for (const t of txs) console.log("tx:", t.type, t.amount, t.createdAt.toISOString(), t.description);
}
main().finally(() => db.$disconnect());
