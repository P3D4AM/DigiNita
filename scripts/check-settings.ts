import { db } from '../src/lib/db';
async function main() {
  const settings = await db.setting.findMany();
  for (const s of settings) console.log(s.key, '=', (s.value || '').slice(0, 70));
  console.log('--- SMS logs:', await db.smsLog.count(), '| Email logs:', await db.emailLog.count());
  console.log('--- Email templates:', await (db as any).emailTemplate?.count?.() ?? 'n/a');
}
main().finally(() => db.$disconnect());
