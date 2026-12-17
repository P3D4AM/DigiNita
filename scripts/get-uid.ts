import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
db.user.findUnique({ where: { phone: "09195556677" } }).then(u => { console.log(u?.id); return db.$disconnect(); });
