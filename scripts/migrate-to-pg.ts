// ============================================================
// مهاجرت کامل داده: SQLite → PostgreSQL
// - کلاینت SQLite از db/sqlite-client (نسخه فروزن‌شده اسکیما)
// - کلاینت PostgreSQL از @prisma/client (اسکیمای جدید)
// - ترتیب درج مهم نیست چون FK triggerها موقتاً غیرفعال می‌شوند
// ============================================================
import { PrismaClient as SqliteClient } from "../db/sqlite-client/client.js";
import { PrismaClient as PgClient } from "@prisma/client";

const sqlite = new SqliteClient({
  datasources: { db: { url: process.env.SQLITE_URL || "file:/home/z/my-project/db/custom.db" } },
});
const pg = new PgClient({
  datasources: { db: { url: process.env.PG_URL || "postgresql://postgres@127.0.0.1:54329/digistore?schema=public" } },
});

/* نام جدول‌ها (ترتیب: والد→فرزند برای خواندن تمیزتر؛ درج با FK غیرفعال) */
const TABLES = [
  "user", "category", "seller", "product", "comment", "order", "address",
  "question", "coupon", "walletTransaction", "loyaltyTransaction",
  "mission", "missionProgress", "badge", "userBadge", "spinPrize", "spinLog",
  "referral", "poll", "smsLog", "emailLog", "setting",
  "sellerRequest", "sellerSettlement", "chatConversation", "chatMessage",
  "menu", "mediaAsset", "returnRequest", "notification", "shipment",
  "refreshToken", "apiKey", "webhookEndpoint", "webhookDelivery", "job",
  "blogCategory", "post", "postComment",
] as const;

type TableName = (typeof TABLES)[number];

const prismaModel = (name: TableName): any => (pg as any)[name];

async function main() {
  console.log("📊 شمارش ردیف‌ها در SQLite ...");
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    const n = await (sqlite as any)[t].count();
    counts[t] = n;
  }
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  console.log("مجموع ردیف‌ها:", total, JSON.stringify(counts));

  // پاک‌سازی مقاصد (برای idempotency)
  console.log("🧹 پاک‌سازی جداول PostgreSQL ...");
  for (const t of TABLES) {
    await pg.$executeRawUnsafe(`TRUNCATE TABLE "${mapTable(t)}" CASCADE`);
  }

  // غیرفعال‌سازی FK triggerها تا ترتیب درج مهم نباشد
  console.log("🔓 غیرفعال‌سازی موقت FK triggers ...");
  for (const t of TABLES) {
    await pg.$executeRawUnsafe(`ALTER TABLE "${mapTable(t)}" DISABLE TRIGGER ALL`);
  }

  try {
    for (const t of TABLES) {
      const n = counts[t];
      if (n === 0) { console.log(`⏭  ${t}: 0`); continue; }
      const rows = await (sqlite as any)[t].findMany();
      // حذف فیلدهای رابطه‌ای مجازی (اشیاء join شده) — فقط ستون‌های اسکالر
      const cleaned = rows.map((r: any) => {
        const out: any = {};
        for (const [k, v] of Object.entries(r)) {
          if (v !== null && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v)) continue;
          out[k] = v;
        }
        return out;
      });
      // درج به صورت دسته‌ای
      const BATCH = 200;
      for (let i = 0; i < cleaned.length; i += BATCH) {
        await prismaModel(t).createMany({ data: cleaned.slice(i, i + BATCH) });
      }
      console.log(`✅ ${t}: ${cleaned.length} ردیف منتقل شد`);
    }
  } finally {
    console.log("🔒 فعال‌سازی مجدد FK triggers ...");
    for (const t of TABLES) {
      await pg.$executeRawUnsafe(`ALTER TABLE "${mapTable(t)}" ENABLE TRIGGER ALL`);
    }
  }

  // تأیید نهایی
  console.log("\n🔍 تأیید تعداد ردیف‌ها در PostgreSQL:");
  let ok = true;
  for (const t of TABLES) {
    const n = await prismaModel(t).count();
    const match = n === counts[t];
    if (!match) ok = false;
    if (!match || n > 0) console.log(`${match ? "✓" : "❌"} ${t}: pg=${n} sqlite=${counts[t]}`);
  }
  console.log(ok ? "\n🎉 مهاجرت کامل و موفق!" : "\n⚠️ اختلاف تعداد — بررسی کنید");
}

/* نام جدول در PG: Prisma به‌صورت دقیق از نام مدل استفاده می‌کند
   (این اسکیما @@map ندارد، پس نام جدول = نام مدل با حرف کوچک) */
function mapTable(model: string): string {
  // Prisma نام جدول را از نام مدل می‌سازد دقیقاً همین‌طور ("User" → "User")
  const capitalized = model.charAt(0).toUpperCase() + model.slice(1);
  return capitalized;
}

main()
  .catch((e) => { console.error("❌ خطا:", e); process.exit(1); })
  .finally(async () => { await sqlite.$disconnect(); await pg.$disconnect(); });
