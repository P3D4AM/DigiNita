import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSellerOwner, sellerUnauthorized } from "@/lib/sellerAuth";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   پنل فروشندگان — کتابخانه تصاویر (فقط خواندن)
   فروشنده هنگام ثبت کالا از همین کتابخانه انتخاب می‌کند.
   ================================================================ */

const FOLDERS = ["products", "categories", "banners", "general"];

export async function GET(req: NextRequest) {
  const ctx = await requireSellerOwner(req);
  if (!ctx) return sellerUnauthorized();

  try {
    const sp = req.nextUrl.searchParams;
    const search = (sp.get("search") || "").trim();
    const folder = sp.get("folder") || "";

    const media = await db.mediaAsset.findMany({
      where: folder && FOLDERS.includes(folder) ? { folder } : undefined,
      orderBy: { createdAt: "desc" },
      take: 200,
    });

    let list = media.map((m) => ({
      id: m.id,
      url: m.url,
      title: m.title,
      alt: m.alt,
      folder: m.folder,
      size: m.size,
      createdAt: m.createdAt.toISOString(),
    }));
    if (search) {
      list = list.filter(
        (m) => m.title.includes(search) || m.url.toLowerCase().includes(search.toLowerCase())
      );
    }
    return NextResponse.json({ media: list });
  } catch (e) {
    logRouteError("/api/seller-panel/media", e);
    return NextResponse.json({ error: "خطا در دریافت کتابخانه" }, { status: 500 });
  }
}
