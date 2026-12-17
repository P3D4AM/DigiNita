/**
 * تست E2E بک‌اند تسک ۱۷:
 * 1) لاگین خریدار + ادمین
 * 2) صفحه‌ساز: ذخیره چیدمان → خواندن عمومی → بازنشانی
 * 3) پلاگین بهینه‌سازی: اجرای فوری ۵ تسک
 * 4) عکس دیدگاه خریدار + امتیاز جداگانه + بلاک غیرخریدار
 */
const B = "http://localhost:3000";
import { ensureTestAdmin } from "./lib/test-admin";

async function j(url: string, init?: RequestInit) {
  const res = await fetch(B + url, init);
  const text = await res.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 120) }; }
  return { status: res.status, data };
}

async function login(phone: string, password: string) {
  const r = await j("/api/auth", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, password }) });
  return { token: r.data?.accessToken, user: r.data?.user, status: r.status };
}

const results: string[] = [];
function check(name: string, ok: boolean, extra = "") {
  results.push(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`);
  if (!ok) process.exitCode = 1;
}

(async () => {
  /* ---------- 1) لاگین ---------- */
  const buyer = await login("09121234567", "demo1234");
  const adminCreds = await ensureTestAdmin();
  const admin = await login(adminCreds.phone, adminCreds.password);
  check("لاگین خریدار (علی)", !!buyer.token, `status=${buyer.status}`);
  check("لاگین ادمین", !!admin.token, `status=${admin.status}`);
  const H = (t: string) => ({ Authorization: `Bearer ${t}`, "Content-Type": "application/json" });

  /* ---------- 2) صفحه‌ساز ---------- */
  const before = await j("/api/pages/home");
  check("صفحه عمومی خانه: null در حالت پیش‌فرض", before.data?.page === null || before.data?.page?.blocks);

  const layout = {
    slug: "home",
    title: "صفحه اصلی",
    active: true,
    blocks: [
      { id: "t1", type: "hero-slider", visible: true, props: {} },
      { id: "t2", type: "countdown", visible: true, props: { title: "تست شمارش معکوس", categoryId: "amazing" } },
      { id: "t3", type: "product-carousel", visible: true, props: { title: "پرفروش‌های تست", source: "bestseller", icon: "TrendingUp" } },
      { id: "t4", type: "service-strip", visible: false, props: {} },
    ],
  };
  const put = await j("/api/admin/pages", { method: "PUT", headers: H(admin.token), body: JSON.stringify(layout) });
  check("ذخیره چیدمان سفارشی", put.status === 200 && put.data?.ok, put.data?.error || put.data?.message);

  const pub = await j("/api/pages/home");
  check("چیدمان عمومی خوانده شد", pub.data?.page?.blocks?.length === 4, `blocks=${pub.data?.page?.blocks?.length}`);

  const del = await j("/api/admin/pages?slug=home", { method: "DELETE", headers: H(admin.token) });
  const after = await j("/api/pages/home");
  check("بازنشانی به پیش‌فرض", del.status === 200 && after.data?.page === null);

  /* ---------- 3) پلاگین بهینه‌سازی ---------- */
  const opt = await j("/api/admin/optimizer", { headers: H(admin.token) });
  check("وضعیت بهینه‌سازی: ۵ جاب seed شده", opt.data?.jobs?.length === 5, `jobs=${opt.data?.jobs?.length}`);
  for (const key of ["db-optimize", "image-compress", "temp-clean", "asset-minify", "cache-warm"]) {
    const r = await j("/api/admin/optimizer", { method: "POST", headers: H(admin.token), body: JSON.stringify({ action: "run-now", key }) });
    const ok = r.status === 200 && r.data?.result?.ok;
    check(`اجرای فوری ${key}`, ok, ok ? (r.data.result.savedBytes ? `saved=${r.data.result.savedBytes}B` : r.data.result.details?.[0]?.slice(0, 60)) : JSON.stringify(r.data).slice(0, 120));
  }
  const opt2 = await j("/api/admin/optimizer", { headers: H(admin.token) });
  check("تاریخچه اجرا ثبت شد", (opt2.data?.runs?.length || 0) >= 5, `runs=${opt2.data?.runs?.length}`);
  const dbJob = opt2.data?.jobs?.find((x: any) => x.key === "db-optimize");
  check("جاب دیتابیس: اجرا + نتیجه", dbJob?.runsCount === 1 && dbJob?.lastStatus === "success", `runs=${dbJob?.runsCount} status=${dbJob?.lastStatus}`);

  /* ---------- 4) عکس دیدگاه خریدار ---------- */
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { PrismaClient } = require("@prisma/client");
  const db = new PrismaClient();
  const iphone = await db.product.findFirst({ where: { title: { contains: "iPhone 15 Pro Max" } }, select: { id: true, title: true } });
  const unpurchased = await db.product.findFirst({ where: { title: { contains: "هدفون" } }, select: { id: true, title: true } });
  await db.$disconnect();

  /* ساخت عکس واقعی ۱×۱ JPEG */
  const jpeg = Buffer.from(
    "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwcJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPDs0NDP/wAALCAABAAEBAREA/8QAFAABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AmAA//9k=",
    "base64"
  );
  const fd = (productId: string) => {
    const f = new FormData();
    f.append("file", new Blob([jpeg], { type: "image/jpeg" }), "test-photo.jpg");
    f.append("userId", buyer.user.id);
    f.append("productId", productId);
    return f;
  };
  const upOk = await fetch(`${B}/api/reviews/upload`, { method: "POST", body: fd(iphone.id) });
  const upData = await upOk.json();
  check("آپلود عکس خریدار (iPhone)", upOk.status === 200 && !!upData.url, upData.error || upData.url);

  const upDeny = await fetch(`${B}/api/reviews/upload`, { method: "POST", body: fd(unpurchased.id) });
  const upDenyData = await upDeny.json();
  check("بلاک آپلود برای غیرخریدار (هدفون)", upDeny.status === 403, upDenyData.error?.slice(0, 60) || "");

  const cmt = await j("/api/comments", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      productId: iphone.id,
      userId: buyer.user.id,
      rating: 5,
      title: "تست عکس‌دار",
      body: "دیدگاه تستی با عکس واقعی از کالا — کیفیت ساخت فوق‌العاده است.",
      positives: ["کیفیت دوربین"],
      negatives: [],
      recommends: true,
      images: [upData.url],
    }),
  });
  const g = cmt.data?.gamify || {};
  check("ثبت دیدگاه عکس‌دار موفق", !!cmt.data?.comment?.id, cmt.data?.error);
  check("امتیاز جداگانه: ۵۰ دیدگاه + ۲۵ عکس", g.commentPoints === 50 && g.photoPoints === 25 && g.photoCount === 1, `comment=${g.commentPoints} photo=${g.photoPoints}`);
  check("نشان خریدار ست شد", cmt.data?.comment?.verifiedPurchase === true);

  const pd = await j(`/api/products/${iphone.id}`);
  const lastC = (pd.data?.comments || []).find((c: any) => c.title === "تست عکس‌دار");
  check("عکس در API محصول برگشت", lastC?.images?.length === 1 && lastC?.verifiedPurchase === true, `images=${lastC?.images?.length}`);

  /* پاکسازی: دیدگاه تستی حذف تا دمو تمیز بماند + امتیاز محصول بازمحاسبه؟ (ادمین حذف می‌کند) */
  if (cmt.data?.comment?.id) {
    await j(`/api/admin/comments?id=${cmt.data.comment.id}`, { method: "DELETE", headers: H(admin.token) }).catch(() => {});
  }

  console.log("\n===== نتایج تست تسک ۱۷ =====");
  results.forEach((r) => console.log(r));
  console.log("=============================");
})().catch((e) => {
  console.error("FATAL:", e);
  process.exit(1);
});
