import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const users = await db.user.findMany({ select: { phone: true, name: true, role: true } });
  console.log(users);
}
main().finally(() => db.$disconnect());
