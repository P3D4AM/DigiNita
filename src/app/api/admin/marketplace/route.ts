import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { Prisma } from "@prisma/client";
import { requireAdmin, unauthorized } from "@/lib/adminAuth";
import { revalidateSeller } from "@/lib/ssr/revalidate";
import { notifySellerRequest } from "@/lib/notify";
import { computeSettlement, nextInvoiceNo, serializeSettlement } from "@/lib/settlement";
import { logRouteError } from "@/lib/logger";

/* ================================================================
   مدیریت فروشندگان (ادمین) — نسخه پیشرفته
   GET  ?sellerId= → جزئیات کامل یک فروشنده (کالا/سفارش/فروش/تسویه)
   GET  → فروشندگان + درخواست‌ها + آمار + تسویه‌ها
   POST → اکشن‌ها:
     seller-save     → ایجاد/ویرایش فروشنده (با فیلدهای کامل)
     seller-toggle   → فعال/غیرفعال با دلیل
     seller-delete   → حذف (کالاها به دیجی‌استور برمی‌گردند)
     seller-owner    → اتصال/قطع حساب مالک فروشگاه
     request-approve → تأیید درخواست (فروشگاه + اتصال مالک)
     request-reject  → رد درخواست
     settlement-generate → صدور تسویه برای دوره
     settlement-status   → تأیید/پرداخت/لغو
     settlement-delete   → حذف تسویه
   ================================================================ */

function slugify(name: string): string {
  const base = name
    .trim()
    .replace(/[\s\u200c]+/g, "-")
    .replace(/[^\p{L}\p{N}-]/gu, "")
    .toLowerCase();
  return base || `seller-${Date.now().toString(36)}`;
}

/** اطلاعات یک سفارش داخل سبد فروش فروشنده */
type SellerOrderInfo = {
  order: { id: string; userId: string; payable: number; status: string; createdAt: Date; address: string };
  gross: number;
  items: { qty: number }[];
  date: string;
};
type SellerSales = { gross: number; orders: Map<string, SellerOrderInfo> };

async function sellerSales(): Promise<Map<string, SellerSales>>;
async function sellerSales(sellerId: string): Promise<SellerSales>;
async function sellerSales(sellerId?: string): Promise<Map<string, SellerSales> | SellerSales> {
  const rows = await db.orderItem.findMany({
    where: {
      ...(sellerId ? { sellerId } : { sellerId: { not: null } }),
      order: { status: { not: "cancelled" } },
    },
    include: {
      order: { select: { id: true, userId: true, payable: true, status: true, createdAt: true, address: true } },
    },
  });
  const map = new Map<string, SellerSales>();
  for (const it of rows) {
    if (!it.sellerId) continue;
    const bucket = map.get(it.sellerId) || { gross: 0, orders: new Map<string, SellerOrderInfo>() };
    bucket.gross += it.total;
    const cur = bucket.orders.get(it.orderId) || { order: it.order, gross: 0, items: [] as { qty: number }[], date: it.order.createdAt.toISOString() };
    cur.gross += it.total;
    cur.items.push({ qty: it.qty });
    bucket.orders.set(it.orderId, cur);
    map.set(it.sellerId, bucket);
  }
  if (sellerId) return map.get(sellerId) || { gross: 0, orders: new Map<string, SellerOrderInfo>() };
  return map;
}

function parseAddress(addrJson: string): { receiver?: string; phone?: string; city?: string; province?: string } {
  try { return JSON.parse(addrJson || "{}"); } catch { return {}; }
}

async function sellerStats() {
  const sellers = await db.seller.findMany({
    orderBy: { createdAt: "asc" },
    include: { owner: { select: { id: true, name: true, phone: true } } },
  });
  const counts = await db.product.groupBy({
    by: ["sellerId"],
    _count: { id: true },
  });
  const cMap = new Map(counts.map((c) => [c.sellerId, c._count.id]));
  const salesMap = await sellerSales();
  const settlements = await db.sellerSettlement.count();
  const pendingSettlements = await db.sellerSettlement.count({ where: { status: { in: ["pending", "approved"] } } });
  const commissionEarned = await db.sellerSettlement.aggregate({
    where: { status: "paid" },
    _sum: { commissionAmount: true },
  });

  return {
    sellers: sellers.map((s) => ({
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
      commission: s.commission,
      active: s.active,
      phone: s.phone,
      email: s.email,
      city: s.city,
      bankAccount: s.bankAccount,
      note: s.note,
      suspendedNote: s.suspendedNote,
      suspendedAt: s.suspendedAt ? s.suspendedAt.toISOString() : null,
      ownerName: s.owner?.name || null,
      ownerPhone: s.owner?.phone || null,
      ownerId: s.ownerId,
      productCount: cMap.get(s.id) || 0,
      totalSales: salesMap.get(s.id)?.gross || 0,
      ordersCount: salesMap.get(s.id)?.orders.size || 0,
      createdAt: s.createdAt.toISOString(),
    })),
    stats: {
      totalSellers: sellers.length,
      activeSellers: sellers.filter((s) => s.active).length,
      marketplaceSellers: sellers.filter((s) => s.isMarketplace).length,
      marketplaceProducts: sellers.filter((s) => s.isMarketplace).reduce((sum, s) => sum + (cMap.get(s.id) || 0), 0),
      avgCommission: sellers.filter((s) => s.isMarketplace).length
        ? sellers.filter((s) => s.isMarketplace).reduce((sum, s) => sum + s.commission, 0) / sellers.filter((s) => s.isMarketplace).length
        : 0,
      settlements,
      pendingSettlements,
      commissionEarned: commissionEarned._sum.commissionAmount || 0,
      marketplaceSales: sellers.filter((s) => s.isMarketplace).reduce((sum, s) => sum + (salesMap.get(s.id)?.gross || 0), 0),
    },
  };
}

export async function GET(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const sellerId = req.nextUrl.searchParams.get("sellerId");

    /* ---------- جزئیات کامل یک فروشنده ---------- */
    if (sellerId) {
      const seller = await db.seller.findUnique({
        where: { id: sellerId },
        include: { owner: { select: { id: true, name: true, phone: true, email: true } } },
      });
      if (!seller) return NextResponse.json({ error: "فروشنده یافت نشد" }, { status: 404 });

      const [products, sales, settlements, chatCount, returnCount] = await Promise.all([
        db.product.findMany({
          where: { sellerId },
          orderBy: { createdAt: "desc" },
          take: 50,
          select: { id: true, title: true, price: true, discount: true, stock: true, sold: true, images: true, isAmazing: true, categoryId: true, createdAt: true },
        }),
        sellerSales(sellerId),
        db.sellerSettlement.findMany({ where: { sellerId }, orderBy: { createdAt: "desc" } }),
        db.chatConversation.count({ where: { sellerId } }),
        db.returnRequest.count(),
      ]);

      // سفارش‌های حاوی کالای این فروشنده
      const orderIds = Array.from(sales.orders.keys());
      const buyers = await db.user.findMany({
        where: { id: { in: Array.from(new Set(orderIds.map((oid) => sales.orders.get(oid)!.order.userId))) } },
        select: { id: true, name: true, phone: true },
      });
      const buyerMap = new Map(buyers.map((b) => [b.id, b]));

      return NextResponse.json({
        seller: {
          ...seller,
          suspendedAt: seller.suspendedAt ? seller.suspendedAt.toISOString() : null,
          createdAt: seller.createdAt.toISOString(),
          owner: seller.owner,
        },
        products: products.map((p) => ({
          id: p.id,
          title: p.title,
          price: p.price,
          discount: p.discount,
          stock: p.stock,
          sold: p.sold,
          image: (() => { try { return JSON.parse(p.images || "[]")[0] || ""; } catch { return ""; } })(),
          isAmazing: p.isAmazing,
          createdAt: p.createdAt.toISOString(),
        })),
        orders: orderIds
          .map((oid) => {
            const info = sales.orders.get(oid)!;
            const addr = parseAddress(info.order.address);
            const buyer = buyerMap.get(info.order.userId);
            return {
              id: oid,
              status: info.order.status,
              payable: info.order.payable,
              sellerGross: info.gross,
              itemsCount: info.items.reduce((a, b) => a + (Number(b.qty) || 1), 0),
              buyerName: buyer?.name || "—",
              buyerPhone: buyer?.phone || "",
              receiver: addr.receiver || "",
              city: addr.city || addr.province || "",
              date: info.date,
            };
          })
          .sort((a, b) => b.date.localeCompare(a.date)),
        totalSales: sales.gross,
        settlements: settlements.map(serializeSettlement),
        chatCount,
        returnCount,
      });
    }

    /* ---------- نمای کلی ---------- */
    const [{ sellers, stats }, requests, settlements] = await Promise.all([
      sellerStats(),
      db.sellerRequest.findMany({ orderBy: { createdAt: "desc" } }),
      db.sellerSettlement.findMany({
        orderBy: { createdAt: "desc" },
        include: { seller: { select: { name: true, logo: true } } },
        take: 100,
      }),
    ]);
    const users = await db.user.findMany({
      where: { id: { in: requests.map((r) => r.userId) } },
      select: { id: true, name: true, phone: true },
    });
    const uMap = new Map(users.map((u) => [u.id, u]));

    return NextResponse.json({
      sellers,
      stats,
      settlements: settlements.map(serializeSettlement),
      requests: requests.map((r) => ({
        id: r.id,
        userId: r.userId,
        userName: uMap.get(r.userId)?.name || "—",
        userPhone: uMap.get(r.userId)?.phone || "",
        storeName: r.storeName,
        phone: r.phone,
        email: r.email,
        categories: r.categories,
        description: r.description,
        status: r.status,
        adminNote: r.adminNote,
        createdAt: r.createdAt.toISOString(),
      })),
    });
  } catch (e) {
    logRouteError("/api/admin/marketplace", e);
    return NextResponse.json({ error: "خطا در دریافت اطلاعات فروشندگان" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin(req);
  if (!admin) return unauthorized();

  try {
    const body = await req.json();
    const { action } = body;

    /* ---------- ایجاد / ویرایش فروشنده ---------- */
    if (action === "seller-save") {
      const {
        id, name, logo, color, description, rating, shipOnTime, responseHours,
        commission, isMarketplace, active, phone, email, city, bankAccount, note,
      } = body;
      if (!name?.trim()) return NextResponse.json({ error: "نام فروشگاه الزامی است" }, { status: 400 });

      /* فیلدهای عددی/رشته‌ای اعتبارسنجی و clamp شده‌اند — شکل ورودی Prisma seller */
      const data: Omit<Prisma.SellerCreateInput, "slug" | "ownerId"> = {
        name: name.trim().slice(0, 60),
        logo: logo?.trim() || "🏬",
        color: color?.trim() || "#ef4056",
        description: description?.trim().slice(0, 500) || "",
        rating: Math.min(100, Math.max(0, Number(rating) || 90)),
        shipOnTime: Math.min(100, Math.max(0, Number(shipOnTime) || 90)),
        responseHours: Math.max(1, Number(responseHours) || 4),
        commission: Math.min(50, Math.max(0, Number(commission) || 8)),
        isMarketplace: !!isMarketplace,
        phone: phone?.trim() || null,
        email: email?.trim() || null,
        city: city?.trim() || null,
        bankAccount: bankAccount?.trim() || null,
        note: note?.trim() || null,
      };

      if (id) {
        // تغییر active از طریق seller-save هم پشتیبانی می‌شود
        if (active !== undefined) {
          data.active = !!active;
          if (active) {
            data.suspendedNote = null;
            data.suspendedAt = null;
          } else {
            data.suspendedAt = new Date();
          }
        }
        const beforeUpdate = await db.seller.findUnique({ where: { id }, select: { slug: true } });
        await db.seller.update({ where: { id }, data });
        /* Phase 5.4 — کش صفحه فروشنده تازه شود (نامک قبلی و جدید) */
        revalidateSeller(beforeUpdate?.slug);
        if (typeof data.name === "string") revalidateSeller(slugify(data.name));
        return NextResponse.json({ ok: true, message: "فروشنده بروزرسانی شد" });
      }
      let slug = slugify(data.name as string);
      const dup = await db.seller.findUnique({ where: { slug } });
      if (dup) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      const created = await db.seller.create({ data: { ...data, slug } });
      revalidateSeller(slug);
      return NextResponse.json({ ok: true, id: created.id, message: `فروشنده «${data.name}» ساخته شد` });
    }

    /* ---------- فعال/غیرفعال با دلیل ---------- */
    if (action === "seller-toggle") {
      const { id, reason } = body;
      const s = await db.seller.findUnique({ where: { id } });
      if (!s) return NextResponse.json({ error: "فروشنده یافت نشد" }, { status: 404 });
      const next = !s.active;
      await db.seller.update({
        where: { id },
        data: {
          active: next,
          suspendedNote: next ? null : (reason?.trim() || "توسط مدیر غیرفعال شد"),
          suspendedAt: next ? null : new Date(),
        },
      });
      // اطلاع به مالک فروشگاه
      if (s.ownerId) {
        await db.notification.create({
          data: {
            userId: s.ownerId,
            type: "seller",
            title: next ? `فروشگاه «${s.name}» فعال شد` : `فروشگاه «${s.name}» غیرفعال شد`,
            body: next ? "فروشگاه شما دوباره فعال است و می‌توانید از پنل فروشندگی استفاده کنید." : (reason?.trim() || "در صورت نیاز با پشتیبانی تماس بگیرید."),
            icon: "store",
            link: "seller-panel",
          },
        }).catch(() => {});
      }
      /* Phase 5.4 — کش صفحه فروشنده و لیست کالاها */
      revalidateSeller(s.slug);

      // Webhook: رویداد فعال/غیرفعال‌سازی فروشنده
      {
        const { dispatchWebhookEvent } = await import("@/lib/webhooks");
        dispatchWebhookEvent(next ? "seller.approved" : "seller.suspended", {
          sellerId: s.id,
          sellerName: s.name,
          active: next,
          reason: reason?.trim() || null,
        }).catch(() => {});
      }
      return NextResponse.json({ ok: true, message: next ? "فروشنده فعال شد" : "فروشنده غیرفعال شد" });
    }

    /* ---------- اتصال/قطع مالک ---------- */
    if (action === "seller-owner") {
      const { id, ownerId } = body;
      const s = await db.seller.findUnique({ where: { id } });
      if (!s) return NextResponse.json({ error: "فروشنده یافت نشد" }, { status: 404 });
      if (!ownerId) {
        await db.seller.update({ where: { id }, data: { ownerId: null } });
        return NextResponse.json({ ok: true, message: "اتصال حساب مالک برداشته شد" });
      }
      const target = await db.user.findUnique({ where: { id: ownerId } });
      if (!target) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
      const existing = await db.seller.findUnique({ where: { ownerId } });
      if (existing && existing.id !== id) {
        return NextResponse.json({ error: `این کاربر از قبل مالک «${existing.name}» است` }, { status: 400 });
      }
      await db.seller.update({ where: { id }, data: { ownerId } });
      await db.notification.create({
        data: {
          userId: ownerId,
          type: "seller",
          title: `دسترسی پنل فروشندگی «${s.name}» برای شما فعال شد`,
          body: "اکنون می‌توانید کالاها، سفارش‌ها و تسویه حساب فروشگاه خود را مدیریت کنید.",
          icon: "store",
          link: "seller-panel",
        },
      }).catch(() => {});
      return NextResponse.json({ ok: true, message: `پنل فروشندگی به «${target.name}» متصل شد` });
    }

    /* ---------- حذف فروشنده ---------- */
    if (action === "seller-delete") {
      const { id } = body;
      const s = await db.seller.findUnique({ where: { id } });
      if (!s) return NextResponse.json({ error: "فروشنده یافت نشد" }, { status: 404 });
      if (!s.isMarketplace) {
        return NextResponse.json({ error: "فروشگاه اصلی دیجی‌استور قابل حذف نیست" }, { status: 400 });
      }
      // کالاها بدون فروشنده می‌مانند (sellerId → null = دیجی‌استور)
      await db.product.updateMany({ where: { sellerId: id }, data: { sellerId: null } });
      await db.sellerSettlement.deleteMany({ where: { sellerId: id } });
      await db.chatMessage.deleteMany({ where: { conversation: { sellerId: id } } });
      await db.chatConversation.deleteMany({ where: { sellerId: id } });
      await db.seller.delete({ where: { id } });
      return NextResponse.json({ ok: true, message: `فروشنده «${s.name}» حذف شد و کالاها به دیجی‌استور منتقل شدند` });
    }

    /* ---------- تأیید درخواست فروشندگی ---------- */
    if (action === "request-approve") {
      const { id, adminNote } = body;
      const r = await db.sellerRequest.findUnique({ where: { id } });
      if (!r || r.status !== "pending") return NextResponse.json({ error: "درخواست یافت نشد یا قبلاً بررسی شده" }, { status: 400 });

      let slug = slugify(r.storeName);
      const dup = await db.seller.findUnique({ where: { slug } });
      if (dup) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
      const seller = await db.seller.create({
        data: {
          name: r.storeName,
          slug,
          logo: "🏬",
          color: "#ef4056",
          description: r.description || "",
          isMarketplace: true,
          commission: 8,
          // مالک فروشگاه = متقاضی (دسترسی پنل فروشندگی)
          ownerId: r.userId,
          phone: r.phone,
          email: r.email || null,
        },
      });
      await db.sellerRequest.update({
        where: { id },
        data: { status: "approved", adminNote: adminNote || "خوش آمدید! پنل فروشنده شما فعال شد." },
      });

      const user = await db.user.findUnique({ where: { id: r.userId } });
      if (user) {
        notifySellerRequest(
          { id: user.id, phone: user.phone, email: user.email, name: user.name },
          r.storeName,
          "approved",
          adminNote
        ).catch(() => {});
      }
      return NextResponse.json({ ok: true, sellerId: seller.id, message: `درخواست «${r.storeName}» تأیید شد؛ پنل فروشندگی برای متقاضی فعال شد` });
    }

    /* ---------- رد درخواست ---------- */
    if (action === "request-reject") {
      const { id, adminNote } = body;
      const r = await db.sellerRequest.findUnique({ where: { id } });
      if (!r || r.status !== "pending") return NextResponse.json({ error: "درخواست یافت نشد یا قبلاً بررسی شده" }, { status: 400 });
      await db.sellerRequest.update({
        where: { id },
        data: { status: "rejected", adminNote: adminNote || "شرایط پذیرش فعلاً فراهم نیست." },
      });
      const user = await db.user.findUnique({ where: { id: r.userId } });
      if (user) {
        notifySellerRequest(
          { id: user.id, phone: user.phone, email: user.email, name: user.name },
          r.storeName,
          "rejected",
          adminNote
        ).catch(() => {});
      }
      return NextResponse.json({ ok: true, message: "درخواست رد شد و به متقاضی اطلاع داده شد" });
    }

    /* ---------- صدور تسویه ---------- */
    if (action === "settlement-generate") {
      const { sellerId, from, to } = body;
      const seller = await db.seller.findUnique({ where: { id: sellerId } });
      if (!seller) return NextResponse.json({ error: "فروشنده یافت نشد" }, { status: 404 });

      const fromDate = new Date(from);
      const toDate = new Date(to);
      if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime()) || fromDate >= toDate) {
        return NextResponse.json({ error: "بازه زمانی نامعتبر است" }, { status: 400 });
      }

      const result = await computeSettlement(sellerId, fromDate, toDate);
      if (result.orderCount === 0) {
        return NextResponse.json({ error: "در این بازه سفارشی برای این فروشنده ثبت نشده است" }, { status: 400 });
      }

      const invoiceNo = await nextInvoiceNo();
      const created = await db.sellerSettlement.create({
        data: {
          sellerId,
          invoiceNo,
          periodFrom: fromDate,
          periodTo: toDate,
          orderCount: result.orderCount,
          grossSales: result.grossSales,
          commissionAmount: result.commissionAmount,
          refundAmount: result.refundAmount,
          netPayout: result.netPayout,
          breakdown: JSON.stringify(result.breakdown),
        },
        include: { seller: { select: { name: true, logo: true } } },
      });

      // اطلاع به مالک فروشگاه
      if (seller.ownerId) {
        await db.notification.create({
          data: {
            userId: seller.ownerId,
            type: "seller",
            title: `صورت‌حساب تسویه ${invoiceNo} صادر شد`,
            body: `فروش ${result.grossSales.toLocaleString("fa-IR")} تومان — کمیسیون ${result.commissionAmount.toLocaleString("fa-IR")} تومان — قابل پرداخت ${result.netPayout.toLocaleString("fa-IR")} تومان`,
            icon: "wallet",
            link: "seller-panel",
          },
        }).catch(() => {});
      }

      return NextResponse.json({
        ok: true,
        settlement: serializeSettlement(created),
        message: `تسویه ${invoiceNo} برای «${seller.name}» صادر شد`,
      });
    }

    /* ---------- تغییر وضعیت تسویه ---------- */
    if (action === "settlement-status") {
      const { id, status, note } = body;
      const s = await db.sellerSettlement.findUnique({ where: { id }, include: { seller: true } });
      if (!s) return NextResponse.json({ error: "تسویه یافت نشد" }, { status: 404 });
      if (!["pending", "approved", "paid", "cancelled"].includes(status)) {
        return NextResponse.json({ error: "وضعیت نامعتبر است" }, { status: 400 });
      }
      await db.sellerSettlement.update({
        where: { id },
        data: {
          status,
          note: note?.trim() || s.note,
          paidAt: status === "paid" ? new Date() : s.paidAt,
        },
      });

      // اطلاع به مالک
      if (s.seller.ownerId && ["approved", "paid", "cancelled"].includes(status)) {
        const titles: Record<string, string> = {
          approved: `تسویه ${s.invoiceNo} تأیید شد`,
          paid: `تسویه ${s.invoiceNo} پرداخت شد 💰`,
          cancelled: `تسویه ${s.invoiceNo} لغو شد`,
        };
        await db.notification.create({
          data: {
            userId: s.seller.ownerId,
            type: "seller",
            title: titles[status],
            body: status === "paid" ? `مبلغ ${s.netPayout.toLocaleString("fa-IR")} تومان به حساب شما واریز شد.` : (note || ""),
            icon: "wallet",
            link: "seller-panel",
          },
        }).catch(() => {});
      }

      // Webhook: رویداد پرداخت تسویه فروشنده
      if (status === "paid") {
        const { dispatchWebhookEvent } = await import("@/lib/webhooks");
        dispatchWebhookEvent("settlement.paid", {
          settlementId: s.id,
          invoiceNo: s.invoiceNo,
          sellerId: s.sellerId,
          sellerName: s.seller.name,
          grossSales: s.grossSales,
          commission: s.commissionAmount,
          refunds: s.refundAmount,
          netPayout: s.netPayout,
        }).catch(() => {});
      }

      return NextResponse.json({ ok: true, message: "وضعیت تسویه بروزرسانی شد" });
    }

    /* ---------- حذف تسویه ---------- */
    if (action === "settlement-delete") {
      const { id } = body;
      const s = await db.sellerSettlement.findUnique({ where: { id } });
      if (!s) return NextResponse.json({ error: "تسویه یافت نشد" }, { status: 404 });
      if (s.status === "paid") {
        return NextResponse.json({ error: "تسویه پرداخت‌شده قابل حذف نیست" }, { status: 400 });
      }
      await db.sellerSettlement.delete({ where: { id } });
      return NextResponse.json({ ok: true, message: "تسویه حذف شد" });
    }

    return NextResponse.json({ error: "اکشن نامعتبر" }, { status: 400 });
  } catch (e) {
    logRouteError("/api/admin/marketplace", e);
    return NextResponse.json({ error: "خطا در پردازش" }, { status: 500 });
  }
}
