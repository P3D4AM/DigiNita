/**
 * seed-menu-images — پر کردن تصاویر دسته‌بندی‌ها و آیتم‌های منو از تصاویر واقعی محصولات
 *
 * برای هر دسته (والد/فرزند): اولین عکس اولین محصولِ همان دسته (یا فرزندانش) → Category.image
 * برای آیتم‌های شاخص منوی هدر: عکس محصول مرتبط → Menu.image
 *
 * اجرا: bun run scripts/seed-menu-images.ts
 * امن: فقط فیلدهای image که خالی‌اند را پر می‌کند (تصویر دستی ادمین حفظ می‌شود)
 */
import { PrismaClient } from "@prisma/client";

const db = new PrismaClient();

function firstImage(imagesJson: string | null): string | null {
  try {
    const arr = JSON.parse(imagesJson || "[]");
    return Array.isArray(arr) && arr.length > 0 ? String(arr[0]) : null;
  } catch {
    return null;
  }
}

async function main() {
  const cats = await db.category.findMany({
    include: { products: { select: { images: true }, orderBy: { createdAt: "asc" } } },
  });
  const catById = new Map(cats.map((c) => [c.id, c]));

  /* عکس نماینده برای هر دسته: اولین عکس محصولات خودش، وگرنه محصولات فرزندان */
  const imageFor = (catId: string, depth = 0): string | null => {
    if (depth > 2) return null;
    const c = catById.get(catId);
    if (!c) return null;
    for (const p of c.products) {
      const img = firstImage(p.images);
      if (img) return img;
    }
    const children = cats.filter((x) => x.parentId === catId);
    for (const ch of children) {
      const img = imageFor(ch.id, depth + 1);
      if (img) return img;
    }
    return null;
  };

  let catsUpdated = 0;
  for (const c of cats) {
    if (c.image) continue; // دستی ادمین را دست نمی‌زنیم
    const img = imageFor(c.id);
    if (img) {
      await db.category.update({ where: { id: c.id }, data: { image: img } });
      catsUpdated++;
    }
  }
  console.log(`✓ تصویر ${catsUpdated} دسته‌بندی از ${cats.length} دسته پر شد`);

  /* آیتم‌های شاخص منو — برچسب → جستجوی محصول مرتبط */
  const WANTED: { label: string; keywords: string[] }[] = [
    { label: "پیشنهاد شگفت‌انگیز", keywords: ["هدفون", "ساعت", "اسپیکر"] },
    { label: "پرفروش‌ترین‌ها", keywords: ["موبایل", "گوشی"] },
    { label: "تخفیف‌های ویژه", keywords: ["لپ‌تاپ", "تبلت"] },
    { label: "مجله فناوری و بازی", keywords: ["بازی", "کنسول", "گیمینگ"] },
    { label: "باشگاه مشتریان", keywords: ["ساعت هوشمند", "مچ‌بند"] },
  ];

  const menus = await db.menu.findMany();
  let menusUpdated = 0;
  for (const m of menus) {
    if (m.image) continue;
    const wanted = WANTED.find((w) => w.label === m.label);
    if (!wanted) continue;
    let img: string | null = null;
    for (const kw of wanted.keywords) {
      const products = await db.product.findMany({
        where: { title: { contains: kw } },
        select: { images: true },
        take: 5,
      });
      for (const p of products) {
        img = firstImage(p.images);
        if (img) break;
      }
      if (img) break;
    }
    if (img) {
      await db.menu.update({ where: { id: m.id }, data: { image: img } });
      menusUpdated++;
    }
  }
  console.log(`✓ تصویر ${menusUpdated} آیتم منو پر شد`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
