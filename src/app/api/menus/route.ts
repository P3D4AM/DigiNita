import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   منوهای داینامیک سایت — سمت عمومی
   GET /api/menus → آیتم‌های فعال، گروه‌بندی‌شده بر اساس location
   ================================================================ */

export async function GET(req: NextRequest) {
  try {
    const menus = await db.menu.findMany({
      where: { active: true },
      orderBy: [{ location: "asc" }, { sortOrder: "asc" }],
    });
    const grouped: Record<string, typeof menus> = {
      header: [],
      "footer-corp": [],
      "footer-help": [],
      "footer-guide": [],
      mobile: [],
    };
    for (const m of menus) {
      if (!grouped[m.location]) grouped[m.location] = [];
      grouped[m.location].push(m);
    }
    /* کش لبه‌ای کوتاه + stale-while-revalidate:
       منوها در همه صفحات درخواست می‌شوند — no-store یعنی رفت‌وبرگشت
       شبکه در هر ناوبری؛ با max-age=120 تغییرات ادمین حداکثر ۲ دقیقه
       بعد (یا بلافاصله بعد از revalidate) دیده می‌شود اما ناوبری
       بین صفحات فوری از کش مرورگر می‌آید. */
    return NextResponse.json(grouped, {
      headers: { "Cache-Control": "public, max-age=120, stale-while-revalidate=600" },
    });
  } catch (e) {
    logRouteError("/api/menus", e);
    return NextResponse.json({ header: [], "footer-corp": [], "footer-help": [], "footer-guide": [], mobile: [] });
  }
}
