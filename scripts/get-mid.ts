import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
db.mediaAsset.findFirst({ where: { title: "بنر فروش پاییزه" } }).then(m => { console.log(m?.id); return db.$disconnect(); });
