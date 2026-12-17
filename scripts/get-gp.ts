import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
db.seller.findUnique({ where: { slug: "gadget-pro" } }).then(s => { console.log(s?.id); return db.$disconnect(); });
