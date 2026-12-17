/**
 * تست E2E ماژول سئو و منوهای تصویری — t-seo-e2e
 * ۱) لاگین ادمین
 * ۲) GET /api/admin/seo → تنظیمات + محتواها + آمار فنی
 * ۳) PUT /api/admin/seo → ذخیره کلیدواژه یک نوشته
 * ۴) POST /api/admin/seo → ذخیره تنظیمات سراسری
 * ۵) /api/menus → image آیتم‌ها
 * ۶) متادیتای صفحه مقاله → seoTitle/seoDescription
 * ۷) layout: JSON-LD Organization/WebSite + og
 */
const BASE = "http://localhost:3000";
import { ensureTestAdmin } from "./lib/test-admin";

async function main() {
  const ok = (name: string, cond: boolean, extra = "") => {
    console.log(`${cond ? "✅" : "❌"} ${name}${extra ? ` — ${extra}` : ""}`);
    if (!cond) process.exitCode = 1;
  };

  /* ۱) لاگین */
  const adminCreds = await ensureTestAdmin();
  const loginRes = await fetch(`${BASE}/api/auth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone: adminCreds.phone, password: adminCreds.password, mode: "login" }),
  });
  const { accessToken: token } = await loginRes.json();
  ok("لاگین ادمین", !!token);

  const H = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  /* ۲) GET /api/admin/seo */
  const seoRes = await fetch(`${BASE}/api/admin/seo`, { headers: H });
  const seo = await seoRes.json();
  ok("GET /api/admin/seo", seoRes.ok, `posts=${seo.posts?.length} products=${seo.products?.length} pages=${seo.pages?.length}`);
  ok("تنظیمات پیش‌فرض سئو", seo.settings?.ogImage === "/og-image.jpg", `sep=${seo.settings?.separator}`);
  ok("آمار فنی", typeof seo.tech?.productsNoMeta === "number", `productsNoMeta=${seo.tech?.productsNoMeta}`);

  /* ۳) PUT — ذخیره کلیدواژه و متای یک نوشته */
  const post = seo.posts.find((p: any) => !p.focusKeyword) || seo.posts[0];
  const kw = "خرید گوشی سامسونگ";
  const putRes = await fetch(`${BASE}/api/admin/seo`, {
    method: "PUT",
    headers: H,
    body: JSON.stringify({ type: "post", id: post.id, focusKeyword: kw, seoTitle: `${post.title} | راهنمای خرید`, seoDescription: "توضیح تستی سئو برای مقاله" }),
  });
  const putJson = await putRes.json();
  ok("PUT ذخیره سئوی نوشته", putRes.ok, putJson.message?.slice(0, 40));

  /* راستی‌آزمایی از API بلاگ */
  const blogRes = await fetch(`${BASE}/api/admin/blog`, { headers: H });
  const blog = await blogRes.json();
  const saved = blog.posts.find((p: any) => p.id === post.id);
  ok("بازخوانی از API بلاگ", saved?.focusKeyword === kw && !!saved?.seoTitle, `kw=${saved?.focusKeyword}`);

  /* ۴) POST — تنظیمات سراسری */
  const postSettings = await fetch(`${BASE}/api/admin/seo`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({ separator: "|", homeTitle: "تست عنوان خانه", homeDescription: "تست توضیح خانه", ogImage: "/og-image.jpg", googleVerification: "test-google-verify", titleTemplate: "%s | دیجی‌استور" }),
  });
  ok("POST تنظیمات سراسری", postSettings.ok);

  /* تأثیر روی صفحه اصلی */
  const homeHtml = await fetch(`${BASE}/`).then((r) => r.text());
  ok("عنوان خانه از تنظیمات سئو", homeHtml.includes("تست عنوان خانه"));
  ok("متای وریفیکیشن گوگل", homeHtml.includes('google-site-verification")" content="test-google-verify') || homeHtml.includes("test-google-verify"));
  ok("JSON-LD Organization", homeHtml.includes('"@type":"Organization"'));
  ok("JSON-LD WebSite + SearchAction", homeHtml.includes('"SearchAction"'));

  /* ۵) منوها با تصویر */
  const menus = await fetch(`${BASE}/api/menus`).then((r) => r.json());
  const withImg = menus.header.filter((m: any) => m.image);
  ok("منوی هدر دارای تصویر", withImg.length > 0, `${withImg.length} آیتم`);
  const catRes = await fetch(`${BASE}/api/categories`).then((r) => r.json());
  const catsWithImg = catRes.filter((c: any) => c.image);
  ok("دسته‌ها دارای تصویر (مگامنو)", catsWithImg.length >= 15, `${catsWithImg.length} دسته`);

  /* ۶) متادیتای مقاله از فیلدهای سئو */
  const postPage = await fetch(`${BASE}/post/${encodeURIComponent(post.slug)}`).then((r) => r.text());
  ok("صفحه مقاله seoTitle", postPage.includes("راهنمای خرید") && postPage.includes("<title>"));
  ok("صفحه مقاله seoDescription", postPage.includes("توضیح تستی سئو"));

  /* ۷) بعد از تست، تنظیمات خانه را خالی کن تا پیش‌فرض برگردد */
  await fetch(`${BASE}/api/admin/seo`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({ separator: "|", homeTitle: "", homeDescription: "", ogImage: "/og-image.jpg", googleVerification: "", titleTemplate: "%s | دیجی‌استور" }),
  });
  const home2 = await fetch(`${BASE}/`).then((r) => r.text());
  ok("بازگشت به پیش‌فرض بعد از خالی‌کردن", home2.includes("دیجی‌استور | فروشگاه اینترنتی") || !home2.includes("تست عنوان خانه"));

  console.log("\n=== پردازش تست سئو تمام شد ===");
}

main().catch((e) => {
  console.error("💥 خطای تست:", e);
  process.exit(1);
});
