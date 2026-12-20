import { db } from "@/lib/db";
import { formatPrice } from "@/lib/persian";
import { getCarrier, shipmentStatusInfo, getSlotLabel } from "@/lib/shipping";
import { enqueue } from "@/lib/queue";
import { dispatchWebhookEvent } from "@/lib/webhooks";

/* ================================================================
   هماهنگ‌کننده اطلاع‌رسانی سه‌کاناله + صف پردازش:
   ۱) اعلان درون‌برنامه‌ای (Notification → WebSocket/SSE زنده)
   ۲) پیامک و ایمیل → از طریق Message Queue (پردازش پس‌زمینه)
   ۳) انتشار رویداد Webhook برای سیستم‌های خارجی
   خطای یک کانال، روند دیگر را متوقف نمی‌کند.
   ================================================================ */

interface NotifyTarget {
  phone: string;
  email?: string | null;
  name?: string | null;
}

/** ثبت اعلان درون‌برنامه‌ای → پوش زنده WebSocket + صف اعلان‌های کاربر */
export async function pushNotification(
  userId: string,
  data: { type: string; title: string; body?: string; icon?: string; link?: string }
) {
  try {
    const n = await db.notification.create({
      data: {
        userId,
        type: data.type,
        title: data.title,
        body: data.body || "",
        icon: data.icon || "bell",
        link: data.link || null,
      },
    });
    // پوش بلادرنگ از طریق صف (WebSocket → روم کاربر)
    await enqueue(
      "notify.push",
      { userId, notification: { id: n.id, userId, type: n.type, title: n.title, body: n.body, icon: n.icon, link: n.link, read: false, createdAt: n.createdAt } },
      { priority: 2 }
    );
  } catch (e) {
    const { structLog, errorInfo } = await import("@/lib/logger");
    structLog("warn", "push_notification_failed", { route: "lib/notify", error: errorInfo(e) });
  }
}

/* ---------- پیام‌سازهای مشترک — پیامک/ایمیل از طریق صف ---------- */

async function smsAndEmail(
  user: NotifyTarget,
  smsText: string,
  template: string,
  emailVars: Record<string, string>,
  subject?: string
) {
  // پیامک → Message Queue (پردازش پس‌زمینه با retry)
  await enqueue("sms.send", { phone: user.phone, text: smsText, template }, { priority: 4 }).catch(() => {});
  // ایمیل → Message Queue
  if (user.email) {
    await enqueue(
      "email.send",
      { template, to: user.email, vars: emailVars, name: user.name || undefined, subject },
      { priority: 5 }
    ).catch(() => {});
  }
}

/** ثبت سفارش → اعلان + پیامک + ایمیل تأیید */
export async function notifyOrderPlaced(
  user: NotifyTarget & { id: string },
  orderId: string,
  payable: number,
  extras?: { shippingMethodLabel?: string; deliveryEstimate?: string }
) {
  const shortId = orderId.slice(-8);
  const body = extras?.deliveryEstimate
    ? `تحویل تقریبی: ${extras.deliveryEstimate}`
    : `مبلغ: ${formatPrice(payable)} تومان`;
  await pushNotification(user.id, {
    type: "order",
    title: "سفارش شما با موفقیت ثبت شد",
    body: `سفارش ${shortId} به مبلغ ${formatPrice(payable)} تومان ثبت شد. ${body}`,
    icon: "package",
    link: "orders",
  });
  await smsAndEmail(
    user,
    `دیجی‌استور\n${user.name || "مشتری"} گرامی، سفارش ${shortId} به مبلغ ${formatPrice(payable)} تومان با موفقیت ثبت شد.${extras?.deliveryEstimate ? `\nزمان تحویل تقریبی: ${extras.deliveryEstimate}` : ""}\ndigistore.ir`,
    "order-placed",
    { name: user.name || "مشتری", orderId: shortId, amount: formatPrice(payable) }
  );
  // Webhook: رویداد ثبت سفارش برای سیستم‌های خارجی
  await dispatchWebhookEvent("order.placed", {
    orderId,
    orderShortId: shortId,
    userId: user.id,
    customerName: user.name || null,
    payable,
    shippingMethod: extras?.shippingMethodLabel || null,
    deliveryEstimate: extras?.deliveryEstimate || null,
  });
}

/** شارژ کیف پول → اعلان + پیامک + ایمیل */
export async function notifyWalletTopup(
  user: NotifyTarget & { id: string },
  amount: number,
  balance: number
) {
  await pushNotification(user.id, {
    type: "wallet",
    title: "کیف پول شما شارژ شد",
    body: `مبلغ ${formatPrice(amount)} تومان به کیف پول شما افزوده شد. موجودی: ${formatPrice(balance)} تومان`,
    icon: "wallet",
    link: "wallet",
  });
  await smsAndEmail(
    user,
    `دیجی‌استور\nکیف پول شما به مبلغ ${formatPrice(amount)} تومان شارژ شد.\nموجودی جدید: ${formatPrice(balance)} تومان`,
    "wallet-topup",
    { name: user.name || "مشتری", amount: formatPrice(amount), balance: formatPrice(balance) }
  );
  await dispatchWebhookEvent("wallet.credited", {
    userId: user.id,
    amount,
    balance,
    source: "topup",
  });
}

/** تغییر وضعیت کیف پول توسط ادمین (بازپرداخت مرجوعی و…) */
export async function notifyWalletCredit(
  user: NotifyTarget & { id: string },
  amount: number,
  balance: number,
  reason: string
) {
  await pushNotification(user.id, {
    type: "wallet",
    title: "افزایش موجودی کیف پول",
    body: `${reason} — مبلغ ${formatPrice(amount)} تومان به کیف پول شما افزوده شد. موجودی: ${formatPrice(balance)} تومان`,
    icon: "wallet",
    link: "wallet",
  });
  await smsAndEmail(
    user,
    `دیجی‌استور\n${reason}\nمبلغ ${formatPrice(amount)} تومان به کیف پول شما افزوده شد. موجودی: ${formatPrice(balance)} تومان`,
    "wallet-topup",
    { name: user.name || "مشتری", amount: formatPrice(amount), balance: formatPrice(balance) }
  );
  await dispatchWebhookEvent("wallet.credited", {
    userId: user.id,
    amount,
    balance,
    source: "admin_credit",
    reason,
  });
}

/** کسب امتیاز باشگاه مشتریان → اعلان + پیامک + ایمیل */
export async function notifyLoyaltyEarned(
  user: NotifyTarget & { id: string },
  points: number,
  totalPoints: number
) {
  await pushNotification(user.id, {
    type: "loyalty",
    title: `${formatPrice(points)} امتیاز باشگاه مشتریان دریافت کردید`,
    body: `موجودی امتیاز شما: ${formatPrice(totalPoints)} — امتیازها را در پرداخت بعدی استفاده کنید.`,
    icon: "award",
    link: "loyalty",
  });
  await smsAndEmail(
    user,
    `دیجی‌استور\n${points} امتیاز باشگاه مشتریان به حساب شما اضافه شد!\nموجودی امتیاز: ${formatPrice(totalPoints)}`,
    "loyalty-earned",
    { name: user.name || "مشتری", points: String(points) }
  );
  await dispatchWebhookEvent("loyalty.earned", {
    userId: user.id,
    points,
    totalPoints,
  });
}

/** تغییر وضعیت سفارش (توسط ادمین) → اعلان + پیامک + ایمیل + وب‌هوک */
export async function notifyOrderStatus(
  user: NotifyTarget & { id: string },
  orderId: string,
  statusLabel: string,
  rawStatus?: string
) {
  const shortId = orderId.slice(-8);
  await pushNotification(user.id, {
    type: "order",
    title: `وضعیت سفارش ${shortId} تغییر کرد`,
    body: `وضعیت سفارش شما به «${statusLabel}» تغییر یافت.`,
    icon: "truck",
    link: "orders",
  });
  await smsAndEmail(
    user,
    `دیجی‌استور\nوضعیت سفارش ${shortId} به «${statusLabel}» تغییر کرد.`,
    "order-shipped",
    { name: user.name || "مشتری", orderId: shortId },
    `سفارش ${shortId} — ${statusLabel}`
  );
  const isCancelled = rawStatus === "cancelled";
  await dispatchWebhookEvent(isCancelled ? "order.cancelled" : "order.status_changed", {
    orderId,
    orderShortId: shortId,
    userId: user.id,
    status: rawStatus || statusLabel,
    statusLabel,
  });
}

/* ================================================================
   رویدادهای مرجوعی
   ================================================================ */
export const RETURN_STATUS_LABELS: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأیید شد — در انتظار دریافت کالا",
  pickup_scheduled: "پیک دریافت کالا اعلام شد",
  picked_up: "کالا دریافت شد",
  inspecting: "در حال بررسی کالا",
  refunded: "بازپرداخت انجام شد",
  rejected: "رد شد",
  cancelled: "لغو شد",
};

export async function notifyReturnStatus(
  user: NotifyTarget & { id: string },
  returnId: string,
  status: string,
  refundAmount?: number
) {
  const label = RETURN_STATUS_LABELS[status] || status;
  const shortId = returnId.slice(-8);
  const body =
    status === "refunded" && refundAmount
      ? `درخواست مرجوعی ${shortId} نهایی شد و مبلغ ${formatPrice(refundAmount)} تومان ${"wallet" === "wallet" ? "به کیف پول شما" : "به حساب شما"} بازگردانده شد.`
      : `وضعیت درخواست مرجوعی ${shortId}: ${label}`;
  await pushNotification(user.id, {
    type: "return",
    title: "به‌روزرسانی درخواست مرجوعی",
    body,
    icon: "rotate-ccw",
    link: "returns",
  });
  await smsAndEmail(
    user,
    `دیجی‌استور\n${body}\nپیگیری: بخش سفارش‌های من → مرجوعی‌ها`,
    "return-status",
    { name: user.name || "مشتری", returnId: shortId, status: label, amount: refundAmount ? formatPrice(refundAmount) : "—" },
    `درخواست مرجوعی ${shortId} — ${label}`
  );
  const isRefunded = status === "refunded";
  await dispatchWebhookEvent(isRefunded ? "return.refunded" : "return.status_changed", {
    returnId,
    returnShortId: shortId,
    userId: user.id,
    status,
    statusLabel: label,
    refundAmount: refundAmount || 0,
  });
}

/* ================================================================
   رویدادهای حمل و نقل (مرسوله)
   ================================================================ */
export async function notifyShipmentStatus(
  user: NotifyTarget & { id: string },
  shipment: { id: string; orderId: string; carrierId: string; trackingCode: string; status: string; estimatedFrom?: Date | null; estimatedTo?: Date | null },
  deliveryInfo?: { date?: string | null; slot?: string | null }
) {
  const carrier = getCarrier(shipment.carrierId);
  const st = shipmentStatusInfo(shipment.status);
  const shortOrder = shipment.orderId.slice(-8);
  const parts: string[] = [`سفارش ${shortOrder}: ${st.label}`];
  if (carrier) parts.push(`حمل با ${carrier.name}`);
  parts.push(`کد رهگیری: ${shipment.trackingCode}`);
  if (deliveryInfo?.date && deliveryInfo?.slot) {
    parts.push(`بازه تحویل انتخابی: ${deliveryInfo.slot}`);
  } else if (shipment.estimatedFrom && shipment.estimatedTo) {
    parts.push(`تحویل تقریبی: ${new Intl.DateTimeFormat("fa-IR", { month: "long", day: "numeric", timeZone: "Asia/Tehran" }).format(shipment.estimatedFrom)} تا ${new Intl.DateTimeFormat("fa-IR", { month: "long", day: "numeric", timeZone: "Asia/Tehran" }).format(shipment.estimatedTo)}`);
  }
  const body = parts.join(" | ");
  await pushNotification(user.id, {
    type: "shipping",
    title: `وضعیت مرسوله سفارش ${shortOrder}`,
    body,
    icon: "truck",
    link: "orders",
  });
  await smsAndEmail(
    user,
    `دیجی‌استور 📦\n${body}\ndigistore.ir`,
    "shipment-status",
    { name: user.name || "مشتری", orderId: shortOrder, trackingCode: shipment.trackingCode, status: st.label, carrier: carrier?.name || "" },
    `مرسوله سفارش ${shortOrder} — ${st.label}`
  );
  await dispatchWebhookEvent("shipment.status_changed", {
    shipmentId: shipment.id,
    orderId: shipment.orderId,
    orderShortId: shortOrder,
    userId: user.id,
    carrier: carrier?.name || shipment.carrierId,
    trackingCode: shipment.trackingCode,
    status: shipment.status,
    statusLabel: st.label,
  });
}

/* ================================================================
   رویدادهای فروشندگان (درخواست فروشندگی)
   ================================================================ */
export async function notifySellerRequest(
  user: NotifyTarget & { id: string },
  storeName: string,
  status: "approved" | "rejected" | "pending",
  note?: string
) {
  const map = {
    approved: { title: "درخواست فروشندگی شما تأیید شد! 🎉", body: `فروشگاه «${storeName}» به دیجی‌استور اضافه شد. از پنل فروشنده می‌توانید کالاهای خود را ثبت کنید.` },
    rejected: { title: "درخواست فروشندگی رد شد", body: `متأسفانه درخواست «${storeName}» تأیید نشد. ${note || ""}`.trim() },
    pending: { title: "درخواست فروشندگی ثبت شد", body: `درخواست شما برای فروشگاه «${storeName}» ثبت شد و تا ۴۸ ساعت بررسی می‌شود.` },
  };
  const m = map[status];
  await pushNotification(user.id, {
    type: "seller",
    title: m.title,
    body: m.body,
    icon: "store",
    link: "sellers",
  });
  if (status !== "pending") {
    await smsAndEmail(
      user,
      `دیجی‌استور\n${m.title}\n${m.body}`,
      "seller-request",
      { name: user.name || "مشتری", storeName, status },
      `درخواست فروشندگی — ${storeName}`
    );
  }
  await dispatchWebhookEvent(
    status === "approved" ? "seller.approved" : status === "rejected" ? "seller.rejected" : "seller.requested",
    { userId: user.id, storeName, status, note: note || null }
  );
}

export { getSlotLabel };
