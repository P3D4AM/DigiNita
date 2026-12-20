import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { logRouteError } from "@/lib/logger";

/**
 * POST /api/coupons — validate a discount code against a payable amount.
 * body: { code, amount }
 * Server computes the actual discount (never trust the client).
 */
export async function POST(req: NextRequest) {
  try {
    const { code, amount } = await req.json();
    const normalized = String(code || "").trim().toUpperCase();
    const payable = Number(amount || 0);

    if (!normalized) {
      return NextResponse.json({ error: "کد تخفیف را وارد کنید" }, { status: 400 });
    }

    const coupon = await db.coupon.findUnique({ where: { code: normalized } });

    if (!coupon) {
      return NextResponse.json({ error: "کد تخفیف یافت نشد" }, { status: 404 });
    }
    if (!coupon.active) {
      return NextResponse.json({ error: "این کد تخفیف غیرفعال است" }, { status: 400 });
    }
    if (coupon.expiresAt && coupon.expiresAt < new Date()) {
      return NextResponse.json({ error: "مهلت استفاده از این کد تخفیف به پایان رسیده است" }, { status: 400 });
    }
    if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
      return NextResponse.json({ error: "ظرفیت استفاده از این کد تکمیل شده است" }, { status: 400 });
    }
    if (payable < coupon.minAmount) {
      return NextResponse.json(
        { error: `حداقل مبلغ سبد خرید برای این کد باید ${coupon.minAmount.toLocaleString("fa-IR")} تومان باشد` },
        { status: 400 }
      );
    }

    // compute discount
    let discount =
      coupon.type === "percent"
        ? Math.round((payable * coupon.value) / 100 / 1000) * 1000
        : coupon.value;
    if (coupon.maxDiscount > 0) discount = Math.min(discount, coupon.maxDiscount);
    discount = Math.min(discount, payable);

    return NextResponse.json({
      coupon: {
        code: coupon.code,
        title: coupon.title,
        type: coupon.type,
        value: coupon.value,
        discount,
      },
    });
  } catch (e) {
    logRouteError("/api/coupons", e);
    return NextResponse.json({ error: "خطا در بررسی کد تخفیف" }, { status: 500 });
  }
}
