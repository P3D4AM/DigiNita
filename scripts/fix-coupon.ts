import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  await db.coupon.deleteMany({ where: { code: "NOROOZ25" } });
  await db.coupon.create({
    data: {
      code: "NOROOZ25",
      title: "۲۵٪ تخفیف جشنواره نوروز",
      type: "percent",
      value: 25,
      minAmount: 2000000,
      maxDiscount: 1000000,
      usageLimit: 500,
      active: true,
      expiresAt: new Date(Date.now() + 45 * 86400000),
    },
  });
  console.log("coupon fixed");
}
main().finally(() => db.$disconnect());
