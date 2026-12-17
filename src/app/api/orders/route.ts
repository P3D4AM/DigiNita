import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, identityMismatch } from "@/lib/auth/authenticate";
import { getLoyaltyRules, computeEarned, maxRedeemable, pointsToToman } from "@/lib/loyalty";
import { awardXp, recordEvent, checkBadges } from "@/lib/gamify";
import { notifyOrderPlaced, notifyLoyaltyEarned } from "@/lib/notify";
import { formatPrice } from "@/lib/persian";
import { computeShippingCost, getShippingMethod } from "@/lib/shipping";
import { finalPriceOf, couponDiscountOf } from "@/lib/pricing";
import { debitWallet } from "@/lib/wallet";
import { GATEWAYS } from "@/lib/gateways";
import { getPaymentGateway, paymentCallbackUrl } from "@/lib/payments";
import { nextGatewayOrderId } from "@/lib/payments/gatewayOrderId";
import { revalidateProduct } from "@/lib/ssr/revalidate";
import { enforceRateLimit } from "@/lib/rateLimit";
import { withApi, logRouteError } from "@/lib/logger";

/* ================================================================
   سفارش‌ها — Phase 1 (هویت فقط از JWT) + Phase 2 (هسته مالی)
                 + Phase 3 (پرداخت واقعی) + Phase 4.4/4.5 (نرمال‌سازی)

   GET  /api/orders          → سفارش‌های «خودِ» کاربر توکن‌دار
   POST /api/orders          → ثبت سفارش داخل یک تراکنش اتمیک
        Idempotency-Key: <uuid> (اختیاری اما برای پرداخت توصیه‌شده)

   اصل طلایی (Phase 1.2): userId هرگز از Client پذیرفته نمی‌شود.

   جریان پرداخت (Phase 3.3):
     online → سفارش با وضعیت awaiting_payment + رکورد Payment(pending)
              → درگاه createPayment → authority + redirectUrl
              → پرداخت مشتری در درگاه
              → Callback → verify سروری → Payment=verified → Order=paid
              هیچ چیز سمت کلاینت سفارش را paid نمی‌کند.
     wallet → کسر اتمیک داخل تراکنش → paid
     cod    → processing

   آیتم‌ها و آدرس (Phase 4.4/4.5):
     - هر قلم کالا = یک ردیف OrderItem (نرمال، ایندکس‌دار)
     - آدرس = Snapshot جدا (OrderShippingAddress) که هرگز تغییر نمی‌کند
     - ستون‌های items/address قدیمی فقط آرشیو/فال‌بک سفارش‌های پیشین‌اند
   ================================================================ */

function itemFromRow(it: any) {
  return {
    productId: it.productId,
    title: it.title,
    image: it.image,
    brand: it.brand,
    price: it.unitPrice,
    discount: it.discount,
    freeShipping: it.freeShipping,
    color: it.color ? safeJson(it.color) : null,
    qty: it.qty,
    sellerId: it.sellerId,
    sellerName: it.seller?.name || null,
    preparationDays: it.preparationDays,
    finalPrice: it.finalPrice,
    total: it.total,
  };
}

function safeJson(v: string) {
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

function serializeOrder(o: any) {
  // آیتم‌ها از رابطه نرمال (Phase 4.4)؛ سفارش‌های قدیمی از JSON
  const items = Array.isArray(o.orderItems)
    ? o.orderItems.map(itemFromRow)
    : Array.isArray(safeJson(o.items || "[]"))
      ? safeJson(o.items || "[]")
      : [];
  // آدرس از Snapshot (Phase 4.5)؛ سفارش‌های قدیمی از JSON
  let address: any = {};
  if (o.addressSnap) {
    address = {
      title: o.addressSnap.title,
      receiver: o.addressSnap.receiver,
      phone: o.addressSnap.phone,
      province: o.addressSnap.province,
      city: o.addressSnap.city,
      address: o.addressSnap.address,
      postal: o.addressSnap.postal,
    };
  } else {
    address = safeJson(o.address || "{}") || {};
  }
  return {
    id: o.id,
    items,
    total: o.total,
    discountTotal: o.discountTotal,
    couponCode: o.couponCode,
    couponDiscount: o.couponDiscount,
    payable: o.payable,
    status: o.status,
    paymentMethod: o.paymentMethod,
    gateway: o.gateway,
    paymentRef: o.paymentRef,
    address,
    shippingMethod: o.shippingMethod,
    shippingCost: o.shippingCost,
    deliveryDate: o.deliveryDate,
    deliverySlot: o.deliverySlot,
    createdAt: o.createdAt.toISOString(),
  };
}

/** خطای دامنه‌ای سفارش با وضعیت HTTP و کد ماشینی‌خوان */
class OrderError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 400, code = "ORDER_ERROR") {
    super(message);
    this.name = "OrderError";
    this.status = status;
    this.code = code;
  }
}

/* ------------------------------- GET ------------------------------- */

export const GET = withApi("/api/orders", async (req: NextRequest) => {
  try {
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const user = auth.user;

    // اصل طلایی: پارامتر userId کلاینت اگر با توکن نخواند → 403
    const mismatch = identityMismatch(user, req.nextUrl.searchParams.get("userId"));
    if (mismatch) return mismatch;

    const orders = await db.order.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: { orderItems: { include: { seller: true } }, addressSnap: true },
    });
    return NextResponse.json({ orders: orders.map(serializeOrder) });
  } catch (e) {
    logRouteError("/api/orders", e);
    return NextResponse.json({ error: "خطا در دریافت سفارش‌ها" }, { status: 500 });
  }
});

/* ------------------------------- POST ------------------------------ */

export const POST = withApi("/api/orders", async (req: NextRequest) => {
  try {
    /* ===== هویت — فقط از JWT (Phase 1.4) ===== */
    const auth = await requireAuth(req);
    if (!auth.ok) return auth.response;
    const authUser = auth.user;

    /* Phase 6.3 — checkout: ۲۰ سفارش در دقیقه برای هر کاربر (ضد اسپم/خطای شبکه) */
    const limited = await enforceRateLimit(req, "checkout", { userId: authUser.id });
    if (limited) return limited;

    const {
      userId: clientUserId, items, address, couponCode, paymentMethod, gateway, usePoints,
      shippingMethod, deliveryDate, deliverySlot,
    } = await req.json();

    // کلاینت userId متفاوت با توکن فرستاده → 403 صریح (نه سکوت)
    const mismatch = identityMismatch(authUser, clientUserId);
    if (mismatch) return mismatch;

    if (!items?.length || !address) {
      return NextResponse.json({ error: "اطلاعات سفارش ناقص است" }, { status: 400 });
    }

    /* ===== Idempotency-Key (Phase 2.6) ===== */
    const idemKey = req.headers.get("idempotency-key")?.trim() || null;
    if (idemKey) {
      if (idemKey.length < 8 || idemKey.length > 128) {
        return NextResponse.json({ error: "Idempotency-Key نامعتبر است" }, { status: 400 });
      }
      const existing = await db.orderRequest.findUnique({ where: { key: idemKey } });
      if (existing) {
        if (existing.userId !== authUser.id) {
          return NextResponse.json(
            { error: "این Idempotency-Key متعلق به کاربر دیگری است", code: "IDEMPOTENCY_CONFLICT" },
            { status: 409 }
          );
        }
        if (existing.status === "completed" && existing.response) {
          // همان کلید → همان نتیجه (بدون سفارش/تراکنش دوباره)
          return new Response(existing.response, {
            status: 200,
            headers: { "Content-Type": "application/json", "Idempotent-Replay": "true" },
          });
        }
        if (existing.status === "pending") {
          return NextResponse.json(
            { error: "درخواست قبلی با همین کلید هنوز در حال پردازش است — کمی بعد دوباره تلاش کنید", code: "IDEMPOTENCY_IN_PROGRESS" },
            { status: 409 }
          );
        }
        // failed → اجازه تلاش مجدد با حذف رکورد شکست‌خورده
        await db.orderRequest.deleteMany({ where: { key: idemKey, status: "failed" } });
      }
    }

    /* ===== اعتبارسنجی روش پرداخت و ارسال (بدون DB — خارج از تراکنش) ===== */
    const method = ["online", "cod", "wallet"].includes(paymentMethod) ? paymentMethod : "online";
    let gatewayName: string | null = null;
    if (method === "online") {
      const g = GATEWAYS.find((x) => x.id === gateway);
      if (!g) {
        return NextResponse.json({ error: "درگاه پرداخت معتبر نیست" }, { status: 400 });
      }
      gatewayName = g.id;
    }

    const sMethod = getShippingMethod(shippingMethod) || getShippingMethod("standard")!;
    if (sMethod.tehranOnly && address.province && address.province !== "تهران") {
      return NextResponse.json({ error: "ارسال فوری فقط برای تهران در دسترس است" }, { status: 400 });
    }

    /* ===== قواعد باشگاه مشتریان (config — خارج از تراکنش) ===== */
    const rules = await getLoyaltyRules();

    /* ================================================================
       فاز ۱ — خواندن و اعتبارسنجی (بدون نگه‌داشتن قفل)
       ================================================================ */
    const rawItems: any[] = Array.isArray(items) ? items : [];
    if (!rawItems.length) {
      return NextResponse.json({ error: "سبد خرید خالی است", code: "EMPTY_CART" }, { status: 400 });
    }

    const user = await db.user.findUnique({ where: { id: authUser.id } });
    if (!user) return NextResponse.json({ error: "کاربر یافت نشد" }, { status: 404 });
    if (user.blocked) return NextResponse.json({ error: "حساب شما مسدود شده است" }, { status: 403 });

    const productIds: string[] = Array.from(
      new Set(rawItems.map((i) => String(i.productId)).filter(Boolean))
    );
    const products = await db.product.findMany({
      where: { id: { in: productIds } },
      include: { seller: { select: { id: true, name: true, isMarketplace: true } } },
    });
    const pMap = new Map(products.map((p): [string, (typeof products)[number]] => [p.id, p]));

    let total = 0;
    let payable = 0;
    const normalizedItems: {
      productId: string; title: string; image: string; brand: string; categoryId: string;
      price: number; discount: number; finalPrice: number; total: number;
      freeShipping: boolean;
      color: { name: string; hex: string } | null; qty: number;
      sellerId: string | null; sellerName: string | null; preparationDays: number;
    }[] = [];

    for (const item of rawItems) {
      const p = pMap.get(String(item.productId));
      if (!p) {
        return NextResponse.json({ error: "یکی از محصولات سفارش یافت نشد", code: "PRODUCT_NOT_FOUND" }, { status: 400 });
      }
      const requestedQty = Math.floor(Number(item.qty) || 1);
      if (requestedQty < 1 || requestedQty > 99) {
        return NextResponse.json({ error: "تعداد هر کالا باید بین ۱ تا ۹۹ باشد", code: "INVALID_QTY" }, { status: 400 });
      }
      if (p.stock < requestedQty) {
        return NextResponse.json(
          { error: `موجودی «${p.title}» کافی نیست (فعلاً ${p.stock.toLocaleString("fa-IR")} عدد موجود است)`, code: "OUT_OF_STOCK" },
          { status: 409 }
        );
      }

      const fp = finalPriceOf(p.price, p.discount);
      total += p.price * requestedQty;
      payable += fp * requestedQty;

      normalizedItems.push({
        productId: p.id,
        categoryId: p.categoryId,
        title: p.title,
        image: JSON.parse(p.images)[0] || "",
        brand: p.brand,
        price: p.price,
        discount: p.discount,
        finalPrice: fp,
        total: fp * requestedQty,
        freeShipping: p.freeShipping,
        color: item.color || null,
        qty: requestedQty,
        sellerId: p.sellerId,
        sellerName: p.seller?.name || null,
        preparationDays: p.preparationDays,
      });
    }

    /* --- کوپن: اعتبارسنجی (مصرف اتمیک داخل تراکنش) --- */
    let couponDiscount = 0;
    let appliedCode: string | null = null;
    let couponSnapshot: { id: string; usedCount: number } | null = null;
    if (couponCode) {
      const normalized = String(couponCode).trim().toUpperCase();
      const coupon = await db.coupon.findUnique({ where: { code: normalized } });
      if (!coupon) return NextResponse.json({ error: "کد تخفیف یافت نشد", code: "COUPON_NOT_FOUND" }, { status: 400 });
      if (!coupon.active) return NextResponse.json({ error: "این کد تخفیف غیرفعال است", code: "COUPON_INACTIVE" }, { status: 400 });
      if (coupon.expiresAt && coupon.expiresAt < new Date()) {
        return NextResponse.json({ error: "مهلت استفاده از این کد به پایان رسیده است", code: "COUPON_EXPIRED" }, { status: 400 });
      }
      if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
        return NextResponse.json({ error: "ظرفیت استفاده از این کد تکمیل شده است", code: "COUPON_EXHAUSTED" }, { status: 409 });
      }
      if (payable < coupon.minAmount) {
        return NextResponse.json(
          { error: `حداقل مبلغ سبد خرید برای این کد باید ${coupon.minAmount.toLocaleString("fa-IR")} تومان باشد`, code: "COUPON_MIN_AMOUNT" },
          { status: 400 }
        );
      }
      let discount = couponDiscountOf(payable, coupon);
      couponDiscount = Math.min(discount, payable);
      appliedCode = coupon.code;
      couponSnapshot = { id: coupon.id, usedCount: coupon.usedCount };
    }

    const afterCoupon = payable - couponDiscount;

    /* --- امتیازهای باشگاه (کسر اتمیک داخل تراکنش) --- */
    let redeemedPoints = 0;
    let pointsDiscount = 0;
    if (usePoints && user.loyaltyPoints > 0) {
      const maxPts = maxRedeemable(afterCoupon, user.loyaltyPoints, rules);
      const requested = Math.min(Math.floor(Number(usePoints) || user.loyaltyPoints), maxPts);
      if (requested >= rules.minRedeemPoints) {
        redeemedPoints = requested;
        pointsDiscount = pointsToToman(redeemedPoints, rules);
      }
    }

    /* --- هزینه ارسال (محاسبه سروری) --- */
    const afterPoints = Math.max(0, afterCoupon - pointsDiscount);
    const itemCount = normalizedItems.reduce((s, i) => s + i.qty, 0);
    const shipping = computeShippingCost(sMethod.id, afterPoints, address.province, itemCount);
    const finalPayable = afterPoints + shipping;

    /* --- اعتبارسنجی سریع کیف پول (پیام دوستانه — گارد اصلی اتمیک است) --- */
    if (method === "wallet" && user.walletBalance < finalPayable) {
      return NextResponse.json(
        { error: `موجودی کیف پول کافی نیست (موجودی: ${formatPrice(user.walletBalance)} تومان)`, code: "INSUFFICIENT_WALLET" },
        { status: 400 }
      );
    }

    const paymentRef = method === "wallet" ? `WLT-${Date.now().toString(36).toUpperCase()}` : null;

    /* ================================================================
       فاز ۲ — تراکنش کوتاه و اتمیک (Phase 2.1)
       online: سفارش با awaiting_payment + رکورد Payment(pending)
       ================================================================ */
    const result = await (async () => {
      const release = await acquireOrderTxSlot();
      try {
        return await withOrderTxRetry(() =>
          db.$transaction(
        async (tx) => {
          /* --- ۱) کاهش اتمیک موجودی (Phase 2.2) --- */
          for (const it of normalizedItems) {
            const dec = await tx.product.updateMany({
              where: { id: it.productId, stock: { gte: it.qty } },
              data: { stock: { decrement: it.qty }, sold: { increment: it.qty } },
            });
            if (dec.count === 0) {
              throw new OrderError(
                `موجودی «${it.title}» کافی نیست — همین حالا خرید دیگری تمام موجودی را برد`,
                409,
                "OUT_OF_STOCK"
              );
            }
          }

          /* --- ۲) کوپن: مصرف اتمیک (Phase 2.4) --- */
          if (couponSnapshot) {
            const consumed = await tx.coupon.updateMany({
              where: { id: couponSnapshot.id, usedCount: couponSnapshot.usedCount },
              data: { usedCount: { increment: 1 } },
            });
            if (consumed.count === 0) {
              throw new OrderError("ظرفیت استفاده از این کد تکمیل شده است", 409, "COUPON_EXHAUSTED");
            }
          }

          /* --- ۳) کسر اتمیک امتیازهای باشگاه --- */
          if (redeemedPoints > 0) {
            const dec = await tx.user.updateMany({
              where: { id: user.id, loyaltyPoints: { gte: redeemedPoints } },
              data: { loyaltyPoints: { decrement: redeemedPoints } },
            });
            if (dec.count === 0) {
              throw new OrderError("امتیازهای شما هم‌اکنون کافی نیست", 409, "INSUFFICIENT_POINTS");
            }
          }

          /* --- ۴) ثبت سفارش ---
                 online → awaiting_payment (فقط verify سروری درگاه paid می‌کند — Phase 3.3) */
          const order = await tx.order.create({
            data: {
              userId: user.id,
              items: JSON.stringify(normalizedItems), // آرشیو legacy — خواندن از OrderItem
              total,
              discountTotal: total - payable,
              couponCode: appliedCode,
              couponDiscount,
              payable: finalPayable,
              status: method === "online" ? "awaiting_payment" : method === "cod" ? "processing" : "paid",
              paymentMethod: method,
              gateway: gatewayName,
              paymentRef,
              address: JSON.stringify(address), // آرشیو legacy — خواندن از Snapshot
              shippingMethod: sMethod.id,
              shippingCost: shipping,
              deliveryDate: deliveryDate || null,
              deliverySlot: deliverySlot || null,
              paidAt: method === "wallet" ? new Date() : null,
            },
          });

          /* --- ۵) آیتم‌های نرمال سفارش (Phase 4.4) — Snapshot قیمت/عنوان --- */
          await tx.orderItem.createMany({
            data: normalizedItems.map((it) => ({
              orderId: order.id,
              productId: it.productId,
              sellerId: it.sellerId,
              title: it.title,
              image: it.image,
              brand: it.brand,
              color: it.color ? JSON.stringify(it.color) : null,
              unitPrice: it.price,
              discount: it.discount,
              finalPrice: it.finalPrice,
              qty: it.qty,
              total: it.total,
              freeShipping: it.freeShipping,
              preparationDays: it.preparationDays,
            })),
          });

          /* --- ۶) Snapshot آدرس ارسال (Phase 4.5) --- */
          await tx.orderShippingAddress.create({
            data: {
              orderId: order.id,
              title: address.title || "",
              receiver: String(address.receiver || ""),
              phone: String(address.phone || ""),
              province: String(address.province || ""),
              city: String(address.city || ""),
              address: String(address.address || ""),
              postal: address.postal ? String(address.postal) : null,
            },
          });

          /* --- ۷) رکورد Payment برای پرداخت آنلاین (Phase 3.2 + 2.2) ---
                 gatewayOrderId = شناسه عددی یکتای «سفارش پذیرنده» —
                 در همین تراکنش صادر و برای همیشه سنجاق می‌شود؛
                 bpPayRequest/Verify/Reversal ملت همه همین عدد را
                 می‌بینند (منطق واحد شناسه‌ها). */
          let paymentRow: { id: string; gatewayOrderId: number | null } | null = null;
          if (method === "online") {
            paymentRow = await tx.payment.create({
              data: {
                userId: user.id,
                orderId: order.id,
                purpose: "order",
                gateway: gatewayName!,
                amount: finalPayable,
                status: "pending",
                attemptNo: 1,
                expiresAt: new Date(Date.now() + 30 * 60 * 1000),
                gatewayOrderId: await nextGatewayOrderId(tx),
              },
              select: { id: true, gatewayOrderId: true },
            });
          }

          /* --- ۸) پرداخت از کیف پول — کسر اتمیک از دفتر کل --- */
          let walletTxInfo: { balanceBefore: number; balanceAfter: number } | null = null;
          if (method === "wallet") {
            try {
              walletTxInfo = await debitWallet(tx, user.id, {
                amount: finalPayable,
                type: "order_payment",
                description: `پرداخت سفارش ${order.id.slice(-8)}`,
                referenceType: "order",
                referenceId: order.id,
                orderId: order.id,
              });
            } catch (e: any) {
              if (e?.code === "INSUFFICIENT_WALLET") {
                throw new OrderError(
                  `موجودی کیف پول کافی نیست (موجودی: ${formatPrice(user.walletBalance)} تومان)`,
                  400,
                  "INSUFFICIENT_WALLET"
                );
              }
              throw e;
            }
          }

          /* --- ۹) رکورد امتیاز مصرف‌شده --- */
          if (redeemedPoints > 0) {
            await tx.loyaltyTransaction.create({
              data: {
                userId: user.id,
                points: -redeemedPoints,
                type: "redeem",
                description: `استفاده از ${redeemedPoints} امتیاز در سفارش ${order.id.slice(-8)} (معادل ${formatPrice(pointsDiscount)} تومان)`,
                orderId: order.id,
              },
            });
          }

          /* --- ۱۰) امتیاز کسب‌شده — فقط wallet/cod؛
                    برای online در لحظه verify درگاه اعطا می‌شود (Phase 3.3) --- */
          let earnedPoints = 0;
          if (method !== "online") {
            earnedPoints = computeEarned(finalPayable, user.loyaltyPoints - redeemedPoints, rules);
            if (earnedPoints > 0) {
              await tx.user.update({
                where: { id: user.id },
                data: { loyaltyPoints: { increment: earnedPoints } },
              });
              await tx.loyaltyTransaction.create({
                data: {
                  userId: user.id,
                  points: earnedPoints,
                  type: "earn",
                  description: `کسب امتیاز از سفارش ${order.id.slice(-8)}`,
                  orderId: order.id,
                },
              });
            }
          }

          const walletBalanceAfter = walletTxInfo ? walletTxInfo.balanceAfter : user.walletBalance;

          const payload = {
            order: serializeOrder({ ...order, orderItems: undefined, addressSnap: undefined }),
            ...(method === "online" ? {} : {
              loyalty: {
                earned: earnedPoints,
                redeemed: redeemedPoints,
                pointsDiscount,
                newBalance: user.loyaltyPoints - redeemedPoints + earnedPoints,
                walletBalance: walletBalanceAfter,
              },
            }),
            ...(paymentRow ? { payment: { id: paymentRow.id, status: "pending", gateway: gatewayName, amount: finalPayable } } : {}),
          };

          /* --- ۱۱) ثبت Idempotency (داخل تراکنش) --- */
          if (idemKey) {
            try {
              await tx.orderRequest.create({
                data: {
                  key: idemKey,
                  userId: user.id,
                  orderId: order.id,
                  status: "completed",
                  response: JSON.stringify(payload),
                },
              });
            } catch (e: any) {
              if (e?.code === "P2002") {
                const prev = await tx.orderRequest.findUnique({ where: { key: idemKey } });
                if (prev?.status === "completed" && prev.response) {
                  throw new IdempotentReplay(prev.response);
                }
                throw new OrderError(
                  "درخواست تکراری با همین کلید در حال پردازش است",
                  409,
                  "IDEMPOTENCY_IN_PROGRESS"
                );
              }
              throw e;
            }
          }

          return { payload, paymentId: paymentRow?.id || null, payment: paymentRow };
        },
        { timeout: 15000, maxWait: 10000 }
        )
        );
      } finally {
        release();
      }
    })();

    /* ================================================================
       پس از COMMIT
       - online: صدور نشست پرداخت از درگاه (createPayment خارج از
         تراکنش — فراخوانی شبکه) → authority + redirectUrl
       - wallet/cod: عوارض غیرمالی (XP/اعلان) مثل قبل
       ================================================================ */
    const payload = result.payload;
    const order = payload.order;
    let paymentInfo: any = (payload as any).payment || null;

    if (method === "online" && result.paymentId) {
      const gw = await getPaymentGateway(gatewayName);
      if (!gw) {
        await db.payment.update({
          where: { id: result.paymentId },
          data: { status: "failed", message: "درگاه پرداخت پیکربندی نشده است" },
        });
        return NextResponse.json(
          { error: "درگاه پرداخت در دسترس نیست — سفارش ثبت شد و می‌توانید دوباره پرداخت کنید", code: "GATEWAY_UNAVAILABLE", order },
          { status: 502 }
        );
      }
      const creation = await gw.createPayment({
        paymentId: result.paymentId,
        orderId: order.id,
        amount: finalPayable,
        callbackUrl: paymentCallbackUrl(gatewayName!),
        description: `سفارش ${order.id.slice(-8)} دیجی‌استور`,
        mobile: user.phone,
        gatewayOrderId: result.payment?.gatewayOrderId ?? null,
      });
      if (!creation.ok || !creation.authority) {
        await db.payment.update({
          where: { id: result.paymentId },
          data: { status: "failed", message: creation.message, raw: creation.raw ? JSON.stringify(creation.raw).slice(0, 4000) : null },
        });
        return NextResponse.json(
          { error: `صدور نشست پرداخت از درگاه ناموفق بود: ${creation.message}`, code: "GATEWAY_CREATE_FAILED", order },
          { status: 502 }
        );
      }
      await db.payment.update({
        where: { id: result.paymentId },
        data: { authority: creation.authority, status: "redirected", raw: creation.raw ? JSON.stringify(creation.raw).slice(0, 4000) : null },
      });
      paymentInfo = {
        id: result.paymentId,
        status: "redirected",
        gateway: gatewayName,
        amount: finalPayable,
        authority: creation.authority,
        gatewayOrderId: result.payment?.gatewayOrderId ?? null,
        mode: gw.mode,
        redirectUrl: creation.redirectUrl, // حالت real → هدایت واقعی به بانک
        expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      };
      (payload as any).payment = paymentInfo;

      // اطلاع «سفارش ثبت شد» برای online (پرداخت هنوز باز است)
      /* Phase 5.4 — موجودی کالاها تغییر کرد؛ کش صفحات محصول تازه شود */
      for (const it of order.items) revalidateProduct(it.productId, it.categoryId || null);
      return NextResponse.json({ ...payload });
    }

    /* ===== wallet / cod — عوارض غیرمالی best-effort (مثل قبل) ===== */
    const orderXp = Math.min(200, 10 + Math.floor(finalPayable / 100000));
    let levelUp: Awaited<ReturnType<typeof awardXp>> = null;
    let missionsCompleted: Awaited<ReturnType<typeof recordEvent>> = [];
    let badgesUnlocked: Awaited<ReturnType<typeof checkBadges>> = [];
    try {
      levelUp = await awardXp(user.id, orderXp);
      missionsCompleted = await recordEvent(user.id, "order");
      badgesUnlocked = await checkBadges(user.id);
    } catch (gmErr) {
      console.error("[orders] post-commit gamify (non-fatal):", gmErr);
    }

    /* Phase 5.4 — موجودی کالاها تغییر کرد؛ کش صفحات محصول تازه شود */
    for (const it of order.items) revalidateProduct(it.productId, it.categoryId || null);

    const maxPrep = Math.max(0, ...order.items.map((i: any) => i.preparationDays || 0));
    const isTehran = !order.address.province || order.address.province === "تهران";
    const [minD, maxD] = isTehran ? sMethod.tehranDays : sMethod.otherDays;
    const deliveryEstimate = `${faNum(minD + maxPrep)} تا ${faNum(maxD + maxPrep)} روز کاری`;
    notifyOrderPlaced(
      { id: user.id, phone: user.phone, email: user.email, name: user.name },
      order.id,
      finalPayable,
      { shippingMethodLabel: sMethod.title, deliveryEstimate }
    ).catch(() => {});
    import("@/lib/realtime")
      .then(({ emitToAdmins }) =>
        emitToAdmins("order:created", {
          orderId: order.id,
          orderShortId: order.id.slice(-8),
          customerName: user.name,
          payable: finalPayable,
          itemsCount: order.items.length,
        })
      )
      .catch(() => {});
    const loyalty = (payload as any).loyalty;
    if (loyalty?.earned > 0) {
      notifyLoyaltyEarned(
        { id: user.id, phone: user.phone, email: user.email, name: user.name },
        loyalty.earned,
        loyalty.newBalance
      ).catch(() => {});
    }

    return NextResponse.json({
      ...payload,
      gamify: { xpGained: orderXp, levelUp, missionsCompleted, badgesUnlocked },
    });
  } catch (e: any) {
    // بازپخش Idempotent (از داخل تراکنش)
    if (e instanceof IdempotentReplay) {
      return new Response(e.response, {
        status: 200,
        headers: { "Content-Type": "application/json", "Idempotent-Replay": "true" },
      });
    }
    if (e instanceof OrderError) {
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    }
    logRouteError("/api/orders", e);
    return NextResponse.json({ error: "خطا در ثبت سفارش" }, { status: 500 });
  }
});

/** سیگنال داخلی برای بازپخش پاسخ Idempotent از داخل تراکنش */
class IdempotentReplay extends Error {
  response: string;
  constructor(response: string) {
    super("IDEMPOTENCY_REPLAY");
    this.response = response;
  }
}

/**
 * Retry تراکنش برای خطاهای «گذرا» قفل SQLite (Phase 2)
 */
async function withOrderTxRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof OrderError || e instanceof IdempotentReplay) throw e;
      const err = e as any;
      const msg = String(err?.message || "");
      const transient =
        err?.code === "P2024" ||
        err?.code === "P2034" ||
        /* P2002 روی ستون یکتای gatewayOrderId = تصادم MAX+1 در چندپروسه؛
           تراکنش rollback شده و تکرار آن امن است (شناسه جدید صادر می‌شود). */
        (err?.code === "P2002" && JSON.stringify(err?.meta?.target || "").includes("gatewayOrderId")) ||
        /database is locked|database table is locked|Socket timeout|Unable to start a transaction|Transaction already closed/i.test(msg);
      if (!transient) throw e;
      lastErr = e;
      await new Promise((res) => setTimeout(res, 80 + Math.random() * 320 * (i + 1)));
    }
  }
  throw lastErr;
}

/* ---- Semaphore تراکنش‌های سفارش (کنترل ازدحام SQLite) ---- */
const MAX_CONCURRENT_ORDER_TX = 1;
let activeOrderTx = 0;
const orderTxWaiters: (() => void)[] = [];

async function acquireOrderTxSlot(): Promise<() => void> {
  if (activeOrderTx >= MAX_CONCURRENT_ORDER_TX) {
    await new Promise<void>((resolve) => orderTxWaiters.push(resolve));
  }
  activeOrderTx++;
  return () => {
    activeOrderTx--;
    const next = orderTxWaiters.shift();
    if (next) next();
  };
}

function faNum(n: number): string {
  return String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[+d]);
}
