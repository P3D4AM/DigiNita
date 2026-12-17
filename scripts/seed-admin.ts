import { db } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";

async function main() {
  const phone = "09129999999";
  const existing = await db.user.findUnique({ where: { phone } });
  if (existing) {
    await db.user.update({ where: { phone }, data: { role: "admin" } });
    console.log("Admin role ensured for", phone);
    return;
  }
  const admin = await db.user.create({
    data: {
      phone,
      password: await hashPassword("admin1234"), // ⚠️ Argon2id — هرگز plaintext
      name: "مدیر دیجی‌استور",
      email: "admin@digistore.ir",
      role: "admin",
    },
  });
  console.log("Admin created:", admin.id, admin.phone);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
