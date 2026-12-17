// Find and fix products with broken image URLs (404)
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const BROKEN = "85c86d7a069e.jpg";

async function main() {
  const products = await prisma.product.findMany();
  const broken = products.filter((p) =>
    (JSON.parse(p.images || "[]") as string[]).some((u: string) => u.includes(BROKEN))
  );
  console.log("products with broken image:", broken.map((p) => `${p.id} | ${p.title.slice(0, 50)}`));

  // collect healthy image urls from same categories to reuse
  const byCat = new Map<string, string[]>();
  for (const p of products) {
    const imgs = JSON.parse(p.images || "[]") as string[];
    const ok = imgs.filter((u) => !u.includes(BROKEN) && u.startsWith("http"));
    if (ok.length) {
      byCat.set(p.categoryId, [...(byCat.get(p.categoryId) || []), ...ok]);
    }
  }

  for (const p of broken) {
    let imgs = JSON.parse(p.images || "[]") as string[];
    const pool = byCat.get(p.categoryId) || [];
    imgs = imgs.map((u) =>
      u.includes(BROKEN) ? pool[Math.floor(Math.random() * pool.length)] || u : u
    );
    // dedupe
    imgs = [...new Set(imgs)];
    await prisma.product.update({ where: { id: p.id }, data: { images: JSON.stringify(imgs) } });
    console.log("fixed:", p.title.slice(0, 50), "->", imgs);
  }
}

main().finally(() => prisma.$disconnect());
