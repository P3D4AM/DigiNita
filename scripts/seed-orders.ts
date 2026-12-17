import { db } from "../src/lib/db";

/** Backfill demo orders across the last 30 days for a lively admin dashboard */
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const finalPrice = (price: number, discount: number) =>
  discount ? Math.round((price * (100 - discount)) / 100 / 1000) * 1000 : price;

async function main() {
  const rand = mulberry32(42);
  const users = await db.user.findMany({ where: { role: "user" } });
  const products = await db.product.findMany();

  if (!users.length || !products.length) {
    console.log("no users/products found");
    return;
  }

  const existing = await db.order.count();
  if (existing > 5) {
    console.log(`already ${existing} orders — skipping backfill`);
    return;
  }

  const addresses = [
    { title: "خانه", receiver: "کاربر نمونه", phone: "09121234567", province: "تهران", city: "تهران", address: "خیابان ولیعصر، کوچه بهار، پلاک ۱۲", postal: "1234567890" },
    { title: "محل کار", receiver: "کاربر نمونه", phone: "09121234567", province: "اصفهان", city: "اصفهان", address: "خیابان چهارباغ بالا، ساختمان آفتاب", postal: "8158963412" },
    { title: "خانه", receiver: "کاربر نمونه ۲", phone: "09351112233", province: "فارس", city: "شیراز", address: "بلوار زند، نبش کوچه ۱۴", postal: "7158963214" },
    { title: "خانه", receiver: "کاربر نمونه ۳", phone: "09365558899", province: "خراسان رضوی", city: "مشهد", address: "بلوار وکیل‌آباد، خیابان لادن", postal: "9178963254" },
  ];

  const statuses = ["delivered", "delivered", "delivered", "delivered", "shipped", "shipped", "paid", "paid", "processing", "cancelled"];
  let created = 0;

  for (let day = 29; day >= 0; day--) {
    // 0-2 orders per day (weekend spike feel)
    const count = rand() < 0.35 ? 0 : rand() < 0.8 ? 1 : 2;
    for (let k = 0; k < count; k++) {
      const user = users[Math.floor(rand() * users.length)];
      const itemCount = 1 + Math.floor(rand() * 2.4);
      const items: any[] = [];
      const used = new Set<number>();
      let total = 0;
      let payable = 0;

      for (let i = 0; i < itemCount; i++) {
        let pi = Math.floor(rand() * products.length);
        while (used.has(pi)) pi = Math.floor(rand() * products.length);
        used.add(pi);
        const p = products[pi];
        const qty = 1 + Math.floor(rand() * 1.6);
        const fp = finalPrice(p.price, p.discount);
        total += p.price * qty;
        payable += fp * qty;
        items.push({
          productId: p.id,
          title: p.title,
          image: JSON.parse(p.images)[0] || "",
          brand: p.brand,
          price: p.price,
          discount: p.discount,
          color: p.colors ? (JSON.parse(p.colors)[0] || null) : null,
          qty,
          stock: p.stock,
        });
      }

      const when = new Date(Date.now() - day * 86400000 - Math.floor(rand() * 10) * 3600000);
      await db.order.create({
        data: {
          userId: user.id,
          items: JSON.stringify(items),
          total,
          discountTotal: total - payable,
          payable,
          status: statuses[Math.floor(rand() * statuses.length)],
          address: JSON.stringify(addresses[Math.floor(rand() * addresses.length)]),
          createdAt: when,
        },
      });
      created++;
    }
  }

  console.log(`created ${created} demo orders`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
