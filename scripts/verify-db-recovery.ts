/* راستی‌آزمایی کامل بعد از بازیابی DB از git */
import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();

async function main() {
  const [p, u, o, c, s, po, pg, oi] = await Promise.all([
    db.product.count(), db.user.count(), db.order.count(),
    db.comment.count(), db.seller.count(), db.post.count(),
    db.page.count(), db.orderItem.count(),
  ]);
  console.log(`products:${p} users:${u} orders:${o} comments:${c} sellers:${s} posts:${po} pages:${pg} orderItems:${oi}`);

  /* admin user + argon2 */
  const admins = await db.user.findMany({ where: { role: "admin" }, select: { phone: true, password: true } });
  for (const a of admins) {
    console.log(`ADMIN ${a.phone} argon2=${a.password.startsWith("$argon2")}`);
  }

  /* hasPurchased منطق — خریدار واقعی از OrderItem */
  const buyer = await db.orderItem.findFirst({
    where: { order: { status: { in: ["paid", "shipped", "delivered"] } } },
    select: { productId: true, order: { select: { userId: true } }, title: true },
  });
  if (buyer) {
    const found = await db.orderItem.findFirst({
      where: { productId: buyer.productId, order: { userId: buyer.order.userId, status: { in: ["paid", "shipped", "delivered"] } } },
      select: { id: true },
    });
    console.log(`hasPurchased(${buyer.order.userId.slice(0, 8)}…, ${buyer.title?.slice(0, 20)}) = ${Boolean(found)}`);
  }

  /* صفحات صفحه‌ساز */
  const pages = await db.page.findMany({ select: { slug: true, active: true } });
  console.log("PAGES:", pages.map((x) => `${x.slug}${x.active ? "" : "(off)"}`).join(", "));

  /* رمز plaintext باقی‌مانده؟ */
  const plain = await db.user.count({ where: { password: { not: { startsWith: "$argon2" } } } });
  console.log("plaintext passwords remaining:", plain);

  /* دفتر کل = مانده */
  const users = await db.user.findMany({ select: { walletBalance: true, walletTxs: { select: { amount: true } } } });
  const mismatch = users.filter((x) => x.walletTxs.reduce((s, t) => s + t.amount, 0) !== x.walletBalance).length;
  console.log("ledger mismatches:", mismatch);
}

main().catch((e) => { console.error("FAIL:", e.message.slice(0, 200)); process.exit(1); }).finally(() => db.$disconnect());
