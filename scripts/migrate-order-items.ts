/**
 * Phase 4.4/4.5 — مهاجرت سفارش‌های قدیمی
 *
 * برای همه سفارش‌هایی که هنوز ردیف OrderItem / OrderShippingAddress
 * ندارند، از ستون‌های JSON قدیمی (items / address) رکوردهای نرمال
 * ساخته می‌شود. اسکریپت Idempotent است — اجرای دوباره فقط
 * سفارش‌های باقی‌مانده را پردازش می‌کند.
 *
 * اجرا: bun scripts/migrate-order-items.ts
 */
import { db } from "../src/lib/db";

function safeJson<T>(v: string | null | undefined, fallback: T): T {
  try {
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

async function main() {
  const orders = await db.order.findMany({
    include: { _count: { select: { orderItems: true } } },
    orderBy: { createdAt: "asc" },
  });

  let migratedItems = 0;
  let migratedAddress = 0;
  let skipped = 0;
  let broken = 0;

  for (const o of orders) {
    if (o._count.orderItems > 0) {
      skipped++;
      continue;
    }

    const items = safeJson<any[]>(o.items, []);
    if (!Array.isArray(items) || items.length === 0) {
      broken++;
      continue;
    }

    await db.orderItem.createMany({
      data: items.map((it: any) => {
        const unitPrice = Math.max(0, Math.floor(Number(it.price) || 0));
        const discount = Math.max(0, Math.floor(Number(it.discount) || 0));
        const finalPrice = discount
          ? Math.round((unitPrice * (100 - discount)) / 100 / 1000) * 1000
          : unitPrice;
        const qty = Math.max(1, Math.floor(Number(it.qty) || 1));
        return {
          orderId: o.id,
          productId: it.productId ? String(it.productId) : null,
          sellerId: it.sellerId ? String(it.sellerId) : null,
          title: String(it.title || "کالا"),
          image: String(it.image || ""),
          brand: String(it.brand || ""),
          color: it.color ? JSON.stringify(it.color) : null,
          unitPrice,
          discount,
          finalPrice,
          qty,
          total: finalPrice * qty,
          freeShipping: Boolean(it.freeShipping),
          preparationDays: Math.max(0, Math.floor(Number(it.preparationDays) || 0)),
        };
      }),
    });
    migratedItems++;

    const hasSnap = await db.orderShippingAddress.findUnique({ where: { orderId: o.id } });
    if (!hasSnap) {
      const addr = safeJson<any>(o.address, {});
      if (addr && (addr.receiver || addr.phone || addr.city)) {
        await db.orderShippingAddress.create({
          data: {
            orderId: o.id,
            title: String(addr.title || ""),
            receiver: String(addr.receiver || ""),
            phone: String(addr.phone || ""),
            province: String(addr.province || ""),
            city: String(addr.city || ""),
            address: String(addr.address || ""),
            postal: addr.postal ? String(addr.postal) : null,
          },
        });
        migratedAddress++;
      }
    }
  }

  const itemCount = await db.orderItem.count();
  const snapCount = await db.orderShippingAddress.count();
  console.log(`✅ مهاجرت کامل:
  - سفارش‌ها: ${orders.length}
  - ردیف OrderItem جدید: ${migratedItems} (جمع کل: ${itemCount})
  - Snapshot آدرس جدید: ${migratedAddress} (جمع کل: ${snapCount})
  - از قبل مهاجرت‌شده: ${skipped}
  - بدون آیتم معتبر (رد شد): ${broken}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
