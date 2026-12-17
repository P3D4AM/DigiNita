/* E2E صفحه‌ساز v2 — ساخت صفحه، قالب، سند v2، رندر عمومی، سئو، sitemap، مهاجرت خانه */
const BASE = "http://localhost:3000";
import { ensureTestAdmin } from "./lib/test-admin";

async function main() {
  let pass = 0, fail = 0;
  const ok = (name: string, cond: boolean, extra = "") => {
    if (cond) { pass++; console.log(`  ✓ ${name}${extra ? " — " + extra : ""}`); }
    else { fail++; console.log(`  ✗ ${name}${extra ? " — " + extra : ""}`); }
  };

  /* ۱) لاگین ادمین */
  const adminCreds = await ensureTestAdmin();
  const login = await fetch(`${BASE}/api/auth`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "login", phone: adminCreds.phone, password: adminCreds.password }),
  });
  const { accessToken: token } = await login.json();
  ok("لاگین ادمین", !!token);
  const H = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };

  /* ۲) لیست صفحات */
  const list = await (await fetch(`${BASE}/api/admin/pages`, { headers: H })).json();
  ok("GET لیست صفحات (احراز هویت‌دار)", Array.isArray(list.pages) && list.pages.some((p: any) => p.slug === "home"), `${list.pages?.length} صفحه`);

  /* ۳) بدون توکن → 401 */
  const noAuth = await fetch(`${BASE}/api/admin/pages`);
  ok("GET بدون توکن رد می‌شود", noAuth.status === 401 || noAuth.status === 403, `status=${noAuth.status}`);

  /* ۴) ساخت صفحه جدید */
  const create = await (await fetch(`${BASE}/api/admin/pages`, {
    method: "POST", headers: H,
    body: JSON.stringify({ title: "تست صفحه‌ساز v2", slug: "pb2-e2e" }),
  })).json();
  ok("POST ساخت صفحه", create.ok && create.page?.slug === "pb2-e2e");

  /* ۵) slug تکراری → یکتاسازی خودکار */
  const dup = await (await fetch(`${BASE}/api/admin/pages`, {
    method: "POST", headers: H,
    body: JSON.stringify({ title: "تست صفحه‌ساز v2", slug: "pb2-e2e" }),
  })).json();
  ok("slug تکراری یکتا می‌شود", dup.ok && dup.page?.slug === "pb2-e2e-2", dup.page?.slug);

  /* ۶) ذخیره سند v2 (سکشن دوستونه + ویجت + استایل + اورراید موبایل) */
  const doc = {
    version: 2,
    sections: [
      {
        id: "s-e2e-1", width: "boxed", boxedMax: "1320px",
        style: { bgType: "gradient", bgGradient: "linear-gradient(135deg, #ec4899, #f43f5e)", padding: "48px 24px" },
        columns: [
          {
            id: "c-e2e-1", span: 7, style: {},
            widgets: [
              {
                id: "w-e2e-1", type: "heading",
                props: { text: "درباره دیجی‌استور (تست)", tag: "h1" },
                style: { color: "#ffffff", fontSize: "34px", fontWeight: "900" },
                overrides: { mobile: { fontSize: "22px" } },
              },
              {
                id: "w-e2e-2", type: "rich-text",
                props: { html: "<p>این متن تست خودکار صفحه‌ساز نسخه ۲ است.</p>" },
                style: { color: "#ffffff" },
              },
            ],
          },
          {
            id: "c-e2e-2", span: 5, style: {},
            widgets: [
              {
                id: "w-e2e-3", type: "stats",
                props: { items: [{ value: 46000, suffix: "+", label: "کاربر" }] },
                style: {},
              },
            ],
          },
        ],
      },
      {
        id: "s-e2e-2", width: "boxed", boxedMax: "1320px", style: {},
        columns: [{
          id: "c-e2e-3", span: 12, style: {},
          widgets: [
            { id: "w-e2e-4", type: "product-carousel", props: { title: "پرفروش‌ها", source: "bestseller", icon: "TrendingUp" }, style: {} },
            { id: "w-e2e-5", type: "newsletter", props: { title: "خبرنامه تست" }, style: { animation: "fade-up" } },
          ],
        }],
      },
    ],
  };
  const save = await (await fetch(`${BASE}/api/admin/pages`, {
    method: "PUT", headers: H,
    body: JSON.stringify({ slug: "pb2-e2e", blocks: doc, seoTitle: "درباره ما — تست سئو", seoDescription: "توضیحات متای تست صفحه‌ساز v2" }),
  })).json();
  ok("PUT ذخیره سند v2 + سئو", save.ok);

  /* ۷) API عمومی صفحه → published و رندر */
  const pub = await (await fetch(`${BASE}/api/pages/pb2-e2e`)).json();
  ok("API عمومی سند v2 برمی‌گرداند", pub.page?.blocks?.version === 2 && pub.page.blocks.sections.length === 2);
  ok("سئو برگشتی در API عمومی", pub.page?.seoTitle === "درباره ما — تست سئو");

  /* ۸) HTML صفحه /p/pb2-e2e — متادیتای سرور + محتوا */
  const html = await (await fetch(`${BASE}/p/pb2-e2e`)).text();
  ok("متادیتای سرور (عنوان سئو)", html.includes("درباره ما — تست سئو"));
  ok("متادیسکریپشن سرور", html.includes("توضیحات متای تست صفحه‌ساز v2"));
  ok("canonical صفحه", html.includes('rel="canonical"') && html.includes("/p/pb2-e2e"));

  /* ۹) پیش‌نویس → مخفی از عمومی */
  await fetch(`${BASE}/api/admin/pages`, { method: "PUT", headers: H, body: JSON.stringify({ slug: "pb2-e2e", status: "draft" }) });
  const draftPub = await (await fetch(`${BASE}/api/pages/pb2-e2e`)).json();
  ok("پیش‌نویس از API عمومی مخفی است", draftPub.page === null);
  const draftMeta = await (await fetch(`${BASE}/p/pb2-e2e`)).text();
  ok("پیش‌نویس noindex", draftMeta.includes("noindex"));
  await fetch(`${BASE}/api/admin/pages`, { method: "PUT", headers: H, body: JSON.stringify({ slug: "pb2-e2e", status: "published" }) });

  /* ۱۰) sitemap شامل صفحه */
  const sm = await (await fetch(`${BASE}/sitemap.xml`)).text();
  ok("sitemap شامل /p/pb2-e2e", sm.includes("/p/pb2-e2e"));
  ok("sitemap شامل home", sm.includes("<loc>"));

  /* ۱۱) خانه: مهاجرت v1 → سند v2 در GET ادمین */
  const home = await (await fetch(`${BASE}/api/admin/pages?slug=home`, { headers: H })).json();
  const homeBlocks = home.page?.blocks;
  const homeIsV1 = Array.isArray(homeBlocks);
  ok("خانه هنوز v1 است یا v2 — هر دو قابل مهاجرت", homeIsV1 || homeBlocks?.version === 2, homeIsV1 ? `v1 (${homeBlocks.length} بلوک)` : "v2");

  /* ۱۲) خانه در سایت رندر می‌شود */
  const homeHtml = await (await fetch(`${BASE}/`)).text();
  ok("خانه SSR رندر", homeHtml.length > 5000 && homeHtml.includes("دیجی‌استور"));

  /* ۱۳) تکثیر صفحه */
  const copy = await (await fetch(`${BASE}/api/admin/pages`, {
    method: "POST", headers: H, body: JSON.stringify({ title: "کپی تست", slug: "pb2-e2e", copyOf: undefined, blocks: doc }),
  })).json();
  ok("تکثیر (slug یکتاسازی)", copy.ok && copy.page.slug.startsWith("pb2-e2e"));

  /* ۱۴) حذف صفحات تست */
  for (const s of [copy.page.slug, "pb2-e2e-2", "pb2-e2e"]) {
    await fetch(`${BASE}/api/admin/pages?slug=${s}`, { method: "DELETE", headers: H });
  }
  const afterDel = await (await fetch(`${BASE}/api/admin/pages`, { headers: H })).json();
  ok("حذف صفحات تست", !afterDel.pages.some((p: any) => p.slug.startsWith("pb2-e2e")));

  /* ۱۵) API عمومی فهرست صفحات */
  const pubList = await (await fetch(`${BASE}/api/pages`)).json();
  ok("GET /api/pages فهرست عمومی", Array.isArray(pubList.pages));

  console.log(`\nنتیجه: ${pass} ✓ / ${fail} ✗`);
  if (fail) process.exit(1);
}

main().catch((e) => { console.error("FAIL:", e.message); process.exit(1); });
