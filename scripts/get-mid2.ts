import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const p = await db.product.findFirst({ where: { images: { contains: "http" } } });
  if (!p) return console.log("no-product");
  const img = JSON.parse(p.images)[0];
  const m = await db.mediaAsset.findFirst({ where: { url: img } });
  console.log(m ? m.id : "no-media");
}
main().finally(() => db.$disconnect());
