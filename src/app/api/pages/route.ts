import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

/* ================================================================
   API عمومی صفحه‌ساز
   GET /api/pages            → فهرست صفحات فعال و منتشرشده (برای منو/لینک)
   GET /api/pages/[slug]     → سند کامل صفحه (سایت برای رندر)
   ================================================================ */

export async function GET() {
  try {
    const pages = await db.page.findMany({
      where: { active: true, status: "published", slug: { not: { startsWith: "sys-" } } },
      select: { slug: true, title: true },
      orderBy: { updatedAt: "desc" },
    });
    return NextResponse.json({ pages });
  } catch {
    return NextResponse.json({ pages: [] });
  }
}
