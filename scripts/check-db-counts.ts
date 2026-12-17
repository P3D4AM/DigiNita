import { PrismaClient } from '@prisma/client';
const p = new PrismaClient();
async function main() {
  const counts = {
    products: await p.product.count(),
    users: await p.user.count(),
    posts: await p.post.count(),
    comments: await p.comment.count(),
    sellers: await p.seller.count(),
    orders: await p.order.count(),
    pages: await p.page.count(),
    categories: await p.category.count(),
  };
  console.log(JSON.stringify(counts, null, 2));
  const pages = await p.page.findMany({ select: { slug: true, status: true, active: true, title: true } });
  console.log('Pages:', JSON.stringify(pages, null, 2));
}
main().finally(() => p.$disconnect());
