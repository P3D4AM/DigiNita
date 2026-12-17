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

for (const engine of ["sqlite", "postgres"] as const) {
  const script = buildLinuxScript({ ...base, dbEngine: engine });
  const path = `/tmp/test-install-${engine}.sh`;
  writeFileSync(path, script, { mode: 0o755 });
  execSync(`bash -n ${path}`); // syntax check
  const checks = {
    engine,
    chars: script.length,
    hasPgBlock: script.includes('DB_ENGINE="postgres"'),
    hasCreateUser: script.includes("CREATE USER digistore"),
    hasSchemaPg: script.includes("schema-pg.prisma"),
    hasMigrate: script.includes("migrate-to-pg.ts"),
    sqliteDefaultPath: script.includes("file:$APP_DIR/db/custom.db"),
    ecosystemDynamicUrl: script.includes('DATABASE_URL: "${DB_URL}"'),
  };
  console.log(JSON.stringify(checks));
}
console.log("✅ هر دو اسکریپت از نظر bash syntax معتبرند");
