import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
async function main() {
  const [w, l, p, s, e] = await Promise.all([
    db.walletTransaction.count(),
    db.loyaltyTransaction.count(),
    db.poll.count(),
    db.smsLog.count(),
    db.emailLog.count(),
  ]);
  console.log(JSON.stringify({ walletTx: w, loyaltyTx: l, polls: p, smsLogs: s, emailLogs: e }));
  const pollSample = await db.poll.findMany({ select: { question: true, active: true, totalVotes: true }, take: 3 });
  console.log(JSON.stringify(pollSample));
}
main().finally(() => db.$disconnect());
