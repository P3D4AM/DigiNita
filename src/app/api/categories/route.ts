import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logRouteError } from "@/lib/logger";

export async function GET() {
  try {
    const cats = await db.category.findMany({
      include: {
        _count: { select: { products: true } },
      },
      orderBy: [{ parentId: "asc" }, { title: "asc" }],
    });

    // map of parent id -> sum of children product counts
    const childSums = new Map<string, number>();
    for (const c of cats) {
      if (c.parentId) {
        childSums.set(c.parentId, (childSums.get(c.parentId) || 0) + c._count.products);
      }
    }

    return NextResponse.json(
      cats.map((c) => ({
        id: c.id,
        title: c.title,
        slug: c.slug,
        icon: c.icon,
        image: c.image,
        parentId: c.parentId,
        productCount: c._count.products + (childSums.get(c.id) || 0),
      }))
    );
  } catch (e) {
    logRouteError("/api/categories", e);
    return NextResponse.json({ error: "خطا در دریافت دسته‌بندی‌ها" }, { status: 500 });
  }
}
