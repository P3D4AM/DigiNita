import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { notifySellerRequest } from "@/lib/notify";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   فروشندگان — سمت کاربر (هویت فقط از JWT — Phase 1.6)
   GET  → لیست فروشندگان فعال (+ آمار کالا) | ?slug=x → صفحه فروشنده
   POST → ثبت درخواست فروشندگی (برای کاربر توکن‌دار)
   ================================================================ */

export async function GET(req: NextRequest) {
  try {
    const slug = req.nextUrl.searchParams.get("slug");

    if (slug) {
      const seller = await db.seller.findUnique({ where: { slug } });
      if (!seller || !seller.active) {
        return NextResponse.json({ error: "فروشگاه یافت نشد" }, { status: 404 });
      }
      const productCount = await db.product.count({ where: { sellerId: seller.id } });
      const soldCount = await db.product.aggregate({
        where: { sellerId: seller.id },
        _sum: { sold: true },
      });
      return NextResponse.json({
        seller: {
          id: seller.id,
          name: seller.name,
          slug: seller.slug,
          logo: seller.logo,
          color: seller.color,
          description: seller.description,
          rating: seller.rating,
          shipOnTime: seller.shipOnTime,
          responseHours: seller.responseHours,
          isMarketplace: seller.isMarketplace,
          active: seller.active,
          productCount,
          totalSold: soldCount._sum.sold || 0,
          createdAt: seller.createdAt.toISOString(),
        },
      });
    }

    const sellers = await db.seller.findMany({ where: { active: true } });
    const counts = await db.product.groupBy({
      by: ["sellerId"],
      where: { sellerId: { in: sellers.map((s) => s.id) } },
      _count: { id: true },
    });
    const cMap = new Map(counts.map((c) => [c.sellerId, c._count.id]));

    return NextResponse.json({
      sellers: sellers
        .map((s) => ({
          id: s.id,
          name: s.name,
          slug: s.slug,
          logo: s.logo,
          color: s.color,
          description: s.description,
          rating: s.rating,
          shipOnTime: s.shipOnTime,
          responseHours: s.responseHours,
          isMarketplace: s.isMarketplace,
          active: s.active,
          productCount: cMap.get(s.id) || 0,
        }))
        .sort((a, b) => (b.productCount || 0) - (a.productCount || 0)),
    });
  } catch (e) {
    logRouteError("/api/sellers", e);
    return NextResponse.json({ sellers: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    const { userId: clientUserId, storeName, phone, email, categories, description } = await req.json();
    const mismatch = identityMismatch(user, clientUserId);
    if (mismatch) return mismatch;

    if (!storeName?.trim() || !phone?.trim()) {
      return NextResponse.json({ error: "نام فروشگاه و شماره تماس الزامی است" }, { status: 400 });
    }
    if (!/^09\d{9}$/.test(phone)) {
      return NextResponse.json({ error: "شماره موبایل معتبر نیست" }, { status: 400 });
    }

    const userId = user.id;

    // یک درخواست در انتظار برای هر کاربر
    const existing = await db.sellerRequest.findFirst({
      where: { userId, status: "pending" },
    });
    if (existing) {
      return NextResponse.json({ error: "شما یک درخواست در انتظار بررسی دارید" }, { status: 400 });
    }

    const created = await db.sellerRequest.create({
      data: {
        userId,
        storeName: storeName.trim().slice(0, 60),
        phone,
        email: email?.trim() || null,
        categories: categories?.trim().slice(0, 200) || "",
        description: description?.trim().slice(0, 800) || "",
        status: "pending",
      },
    });

    // اعلان درون‌برنامه‌ای برای کاربر
    await notifySellerRequest(
      { id: user.id, phone: user.phone, email: user.email, name: user.name },
      created.storeName,
      "pending"
    );

    return NextResponse.json({ ok: true, requestId: created.id });
  } catch (e) {
    logRouteError("/api/sellers", e);
    return NextResponse.json({ error: "خطا در ثبت درخواست" }, { status: 500 });
  }
}
