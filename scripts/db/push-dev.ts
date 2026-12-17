/* ================================================================
   ابزار توسعه — `db push` بدون پارامتر مخرب (بدون accept-data-loss)

   «db push» فقط برای پروتوتایپ سریع در توسعه است. این wrapper:
     • در NODE_ENV=production هرگز اجرا نمی‌شود (fail-closed)
     • فلگ --accept-data-loss را به هیچ وجه پاس نمی‌دهد؛
       اگر تغییر Schema مخرب باشد، خود Prisma متوقف می‌شود و
       داده‌ها دست‌نخورده می‌مانند.
   برای تغییرات ساختاری واقعی از `bun run db:migrate:dev` استفاده کنید
   (Migration نسخه‌بندی‌شده می‌سازد) و در Production `bun run db:migrate`.
   ================================================================ */
import { execFileSync } from "node:child_process";
import path from "node:path";

if (process.env.NODE_ENV === "production") {
  console.error(
    "[db:push:dev] ⛔ اجرای db push در Production ممنوع است — " +
      "برای ارتقای دیتابیس از `bun run db:migrate` (migrate deploy) استفاده کنید.",
  );
  process.exit(1);
}

const PRISMA = path.join("node_modules", ".bin", "prisma");
console.log("[db:push:dev] محیط توسعه تشخیص داده شد — db push بدون accept-data-loss اجرا می‌شود…");
try {
  execFileSync(PRISMA, ["db", "push"], { stdio: "inherit", env: { ...process.env } });
} catch {
  /* اگر Prisma به‌خاطر تغییر مخرب متوقف شد، پیام خودش چاپ شده است.
     داده‌ها دست‌نخورده‌اند — برای تغییر مخرب Migration انتقالی بنویسید. */
  process.exit(1);
}
