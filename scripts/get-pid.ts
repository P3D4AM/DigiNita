import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
db.product.findFirst({ where: { images: { contains: "http" } } }).then(async p => { console.log(p?.id); await db.$disconnect(); });
