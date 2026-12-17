import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

/* ================================================================
   خواندن عمومی چیدمان صفحه‌ها (برای رندر فروشگاه)
   GET /api/pages/home → { page: { slug, title, blocks, … } | null }
   قواعد نمایش:
   • صفحه باید active باشد
   • status === "published" باشد (استثنا: home همیشه در دسترس است)
   ================================================================ */

export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const { slug } = await params;
    /* قالب‌های سیستمی (sys-*) از طریق /p قابل دسترسی نیستند */
    if (slug.startsWith("sys-")) return NextResponse.json({ page: null });
    const page = await db.page.findUnique({ where: { slug } });
    if (!page || !page.active) return NextResponse.json({ page: null });
    /* صفحات سفارشی فقط در حالت منتشرشده — home مستثناست */
    if (slug !== "home" && page.status !== "published") {
      return NextResponse.json({ page: null });
    }
    let blocks: unknown = [];
    try {
      blocks = JSON.parse(page.blocks);
    } catch {
      blocks = [];
    }
    return NextResponse.json({
      page: {
        slug: page.slug,
        title: page.title,
        blocks,
        status: page.status,
        seoTitle: page.seoTitle,
        seoDescription: page.seoDescription,
        updatedAt: page.updatedAt.toISOString(),
      },
    });
  } catch {
    return NextResponse.json({ page: null });
  }
}
