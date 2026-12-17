import { PrismaClient } from "@prisma/client";
const db = new PrismaClient();
db.mediaAsset.findMany({ where: { OR: [{ folder: "banners" }, { title: { contains: "پاییزه" } }] } }).then(r => { console.log(r.map(m => ({ t: m.title, f: m.folder, u: m.url.slice(-30) }))); return db.$disconnect(); });
