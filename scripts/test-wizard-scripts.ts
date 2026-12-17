// تست تولید اسکریپت نصب با هر دو موتور دیتابیس + اعتبارسنجی bash
import { buildLinuxScript } from "../src/components/digistore/installScripts";
import { writeFileSync } from "fs";
import { execSync } from "child_process";

const base = {
  domain: "mystore.ir",
  apiSub: "api",
  wsSub: "ws",
  sslEmail: "admin@mystore.ir",
  adminPhone: "09120000000",
  adminPassword: "Digi@Store1404",
  appDir: "/var/www/digistore",
};

let failures = 0;
for (const engine of ["sqlite", "postgres"] as const) {
  const script = buildLinuxScript({ ...base, dbEngine: engine });
  const path = `/tmp/test-install-${engine}.sh`;
  writeFileSync(path, script, { mode: 0o755 });
  execSync(`bash -n ${path}`); // syntax check
  /* فاز ۳: مسیر نصب باید از Migration استاندارد استفاده کند، نه db push */
  const hasDbPush = /db push|db:push/.test(script);
  const hasAcceptDataLoss = script.includes("--accept-data-loss");
  if (hasDbPush || hasAcceptDataLoss) failures++;
  const checks = {
    engine,
    chars: script.length,
    hasPgBlock: script.includes('DB_ENGINE="postgres"'),
    hasCreateUser: script.includes("CREATE USER digistore"),
    hasPgSchema: script.includes("prisma-pg/schema.prisma"),
    hasMigrate: script.includes("db:migrate"),
    hasNoDbPush: !hasDbPush,
    hasNoAcceptDataLoss: !hasAcceptDataLoss,
    hasMigrateToPg: script.includes("migrate-to-pg.ts"),
    sqliteDefaultPath: script.includes("file:$APP_DIR/db/custom.db"),
    ecosystemDynamicUrl: script.includes('DATABASE_URL: "${DB_URL}"'),
  };
  console.log(JSON.stringify(checks));
}
if (failures > 0) {
  console.error(`⛔ ${failures} اسکریپت نصب هنوز از db push/accept-data-loss استفاده می‌کند`);
  process.exit(1);
}
console.log("✅ هر دو اسکریپت: bash syntax معتبر + مسیر Migration استاندارد (بدون db push)");
