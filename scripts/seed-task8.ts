/* Seed پلتفرم API (Task 8):
   - یک endpoint وب‌هوک دمو متصل به گیرنده داخلی
   - دو API Key نمونه
   - چند کار انجام‌شده در صف برای نمودار ۷ روزه
*/
import { PrismaClient } from "@prisma/client";
import crypto from "crypto";

const db = new PrismaClient();

async function main() {
  console.log("🌱 Seeding API platform (Task 8)...");

  /* ---------- Webhook endpoint دمو ---------- */
  const existingWb = await db.webhookEndpoint.findFirst({ where: { name: "سامانه انبار شرکت (دمو)" } });
  if (!existingWb) {
    await db.webhookEndpoint.create({
      data: {
        name: "سامانه انبار شرکت (دمو)",
        url: "http://127.0.0.1:3000/api/dev/webhook-receiver",
        secret: "whsec_" + crypto.randomBytes(24).toString("hex"),
        events: "order.placed,order.status_changed,return.requested,shipment.created,settlement.paid",
        active: true,
      },
    });
    console.log("  ✓ webhook endpoint دمو (order.placed + ۴ رویداد دیگر)");
  } else {
    console.log("  • webhook endpoint موجود است");
  }

  /* ---------- API Keyها ---------- */
  const keys = [
    { name: "اپلیکیشن موبایل دیجی‌استور", scopes: "read", key: "dk_" + crypto.randomBytes(20).toString("hex") },
    { name: "نرم‌افزار حسابداری (دمو)", scopes: "read,write", key: "dk_" + crypto.randomBytes(20).toString("hex") },
  ];
  for (const k of keys) {
    const exists = await db.apiKey.findFirst({ where: { name: k.name } });
    if (!exists) {
      await db.apiKey.create({ data: k });
      console.log(`  ✓ API Key: ${k.name} (${k.scopes})`);
    }
  }

  /* ---------- کارهای نمونه انجام‌شده (برای نمودار نوع‌ها) ---------- */
  const jobCount = await db.job.count();
  if (jobCount === 0) {
    const samples: Array<{ type: string; payload: Record<string, unknown>; durationMs: number; hoursAgo: number }> = [
      { type: "sms.send", payload: { phone: "09121234567", template: "order-placed" }, durationMs: 412, hoursAgo: 2 },
      { type: "email.send", payload: { template: "order-placed", to: "sara@example.com" }, durationMs: 860, hoursAgo: 2 },
      { type: "notify.push", payload: { userId: "demo", title: "سفارش ثبت شد" }, durationMs: 38, hoursAgo: 2 },
      { type: "webhook.deliver", payload: { deliveryId: "demo" }, durationMs: 245, hoursAgo: 5 },
      { type: "sms.send", payload: { phone: "09121112222", template: "shipment-status" }, durationMs: 388, hoursAgo: 8 },
      { type: "gamify.badges", payload: { userId: "demo" }, durationMs: 154, hoursAgo: 26 },
      { type: "notify.push", payload: { userId: "demo", title: "تغییر وضعیت مرسوله" }, durationMs: 41, hoursAgo: 30 },
      { type: "email.send", payload: { template: "return-status", to: "ali@example.com" }, durationMs: 920, hoursAgo: 50 },
    ];
    for (const s of samples) {
      await db.job.create({
        data: {
          type: s.type,
          payload: JSON.stringify(s.payload),
          status: "done",
          attempts: 1,
          maxAttempts: 3,
          durationMs: s.durationMs,
          createdAt: new Date(Date.now() - s.hoursAgo * 3600_000),
          doneAt: new Date(Date.now() - s.hoursAgo * 3600_000 + s.durationMs),
        },
      });
    }
    console.log(`  ✓ ${samples.length} کار نمونه انجام‌شده`);
  }

  console.log("✅ Seed Task 8 complete.");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
