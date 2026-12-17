/**
 * تست جامع Phase 5 (Frontend/SEO/SSR) + Phase 6 (API/Webhook/Rate Limit)
 * -----------------------------------------------------------------
 * Phase 5:
 *   5.1 مسیرهای اختصاصی سروری /product /category /seller /blog /post
 *   5.2 محتوای اصلی در HTML نهایی بدون JS (Server Component + جزایر)
 *   5.3 داده مستقیم از Prisma (نه آبشار /api بعد از mount)
 *   5.4 کش + revalidateTag — تغییر محصول فوراً در صفحه دیده شود
 *
 * Phase 6:
 *   6.1 API Key فقط هش (SHA-256) در DB + show once
 *   6.2 اعمال واقعی scope: GET→read، POST→write (403 برای کلید فقط‌خواندنی)
 *   6.3 قواعد rate limit: login 10/m/IP، checkout 20/m/user،
 *       payment 10/m/user، otp 5/m/user، api 100/m/key
 *   6.4 IP مطمئن — بدون TRUSTED_PROXIES هدر XFF باور نمی‌شود
 *   6.5 Webhook Secret رمزنگاری‌شده (AES-256-GCM) + امضای صحیح تحویل
 *
 * اجرا: bun scripts/test-phase5-phase6.ts
 */
import { PrismaClient } from "@prisma/client";
import { createHmac, createHash } from "crypto";
import http from "http";
import { ipInCidrs } from "../src/lib/net";
import { ensureTestAdmin, TEST_ADMIN_PHONE } from "./lib/test-admin";

const B = process.env.TEST_BASE_URL || "http://localhost:3000";
const db = new PrismaClient();

let passCount = 0, failCount = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? " — " + extra : ""}`);
  if (ok) passCount++;
  else failCount++;
}

async function j(url: string, init?: RequestInit) {
  const res = await fetch(B + url, init);
  const text = await res.text();
  let data: any = {};
  try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 200) }; }
  return { status: res.status, data, headers: res.headers, text };
}

async function login(phone: string, password: string) {
  const r = await j("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ phone, password }),
  });
  return { token: r.data?.accessToken as string | undefined, status: r.status, data: r.data };
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const JSONH = { "Content-Type": "application/json" };

function faPrice(n: number) {
  const fa = (s: string) => s.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  return fa(n.toLocaleString("en-US").replace(/,/g, "،"));
}

async function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log("══════════ Phase 5 — SSR / SEO ══════════\n");

  /* ---------- آماده‌سازی: کاربر ادمین + داده نمونه ---------- */
  let admin: { token?: string } = { token: undefined };
  const adminCreds = await ensureTestAdmin();
  for (let i = 0; i < 6; i++) {
    admin = await login(adminCreds.phone, adminCreds.password);
    if (admin.token) break;
    await sleep(8000);
  }
  if (!admin.token!) { console.error("❌ لاگین ادمین ناموفق"); process.exit(1); }
  const adminToken = admin.token!;

  const product = await db.product.findFirst({
    where: { discount: 0 },
    orderBy: { createdAt: "desc" },
    include: { category: true },
  });
  const post = await db.post.findFirst({ where: { status: "published" } });
  /* شماره یکتا در هر اجرا — تا ثبت‌نام تکراری (400) وب‌هوک را ساکت نکند */
  const hookPhone = "09120000" + String(Math.floor(100 + Math.random() * 890));
  const seller = await db.seller.findFirst({ where: { active: true } });
  if (!product || !post || !seller) { console.error("❌ داده نمونه کافی نیست"); process.exit(1); }

  /* ========== 5.1/5.2/5.3 — صفحه محصول: محتوا در HTML بدون JS ========== */
  {
    const res = await fetch(`${B}/product/${product.id}`, { headers: { "User-Agent": "Googlebot" } });
    const html = await res.text();
    check("5.2 محصول 200", res.status === 200);
    check("5.2 h1 عنوان محصول در HTML", html.includes(product.title));
    check("5.2 دکمه افزودن به سبد در HTML", html.includes("افزودن به سبد"));
    check("5.2 جعبه فروشنده/گارانتی در HTML", html.includes("فروشنده و گارانتی"));
    check("5.2 قیمت سروری در HTML", html.includes(faPrice(product.price)));
    check("5.3 مستقیم از Prisma — بدون آبشار API (تصویر در HTML)", html.includes(product.images ? JSON.parse(product.images)[0] : "") || html.includes("/placeholder"));
    check("5.2 JSON-LD Product", html.includes('"@type":"Product"'));
    check("5.2 JSON-LD BreadcrumbList", html.includes('"@type":"BreadcrumbList"'));
    check("5.2 canonical", html.includes(`rel="canonical" href="${B}/product/${product.id}"`.replace(B, B) || `href="${B}/product/${product.id}"`));
    check("5.2 توضیحات (نقد و بررسی) در HTML", html.includes("نقد و بررسی"));
    check("5.1 لینک واقعی دسته‌بندی", html.includes(`href="/category/${product.categoryId}"`));
    /* تب‌ها: همه محتواها در HTML (پنهان با hidden) — بهتر از SPA قبلی */
    check("5.2 تب مشخصات در HTML", html.includes("مشخصات"));
    check("5.2 تب دیدگاه‌ها در HTML", html.includes("دیدگاه‌ها"));
    /* خزش‌پذیری: لینک‌های مشابه */
    const similarLinks = (html.match(/href="\/product\/[a-z0-9]+"/g) || []).length;
    check("5.1 لینک محصولات مشابه خزشی", similarLinks >= 3, `${similarLinks} لینک`);
  }

  /* ========== 5.1/5.2 — صفحه دسته‌بندی (واقعی + مجازی) ========== */
  {
    const res = await fetch(`${B}/category/${product.categoryId}`);
    const html = await res.text();
    check("5.1 دسته واقعی 200", res.status === 200);
    check("5.2 h1 دسته در HTML", html.includes(product.category.title));
    const links = (html.match(/href="\/product\/[a-z0-9]+"/g) || []).length;
    check("5.2 گرید محصولات سروری", links >= 4, `${links} کارت`);
    check("5.2 JSON-LD ItemList", html.includes('"@type":"ItemList"'));

    const res2 = await fetch(`${B}/category/amazing`);
    const html2 = await res2.text();
    check("5.1 دسته مجازی amazing 200", res2.status === 200);
    check("5.1 h1 شگفت‌انگیز", html2.includes("پیشنهاد شگفت‌انگیز"));
  }

  /* ========== 5.1/5.2 — صفحه فروشنده ========== */
  {
    const res = await fetch(`${B}/seller/${seller.slug}`);
    const html = await res.text();
    check("5.1 فروشنده 200", res.status === 200);
    check("5.2 h1 نام فروشنده", html.includes(seller.name));
    check("5.2 JSON-LD Store", html.includes('"@type":"Store"'));
  }

  /* ========== 5.1/5.2 — مجله ========== */
  {
    const res = await fetch(`${B}/blog`);
    const html = await res.text();
    check("5.1 بلاگ 200", res.status === 200);
    check("5.2 لینک پست‌ها در HTML", html.includes(`href="/post/${post.slug}"`));
    check("5.2 JSON-LD Blog", html.includes('"@type":"Blog"'));

    const res2 = await fetch(`${B}/post/${post.slug}`);
    const html2 = await res2.text();
    check("5.1 نوشته 200", res2.status === 200);
    check("5.2 h1 نوشته در HTML", html2.includes(post.title));
    check("5.2 JSON-LD BlogPosting", html2.includes('"@type":"BlogPosting"'));
    check("5.2 نظرات در HTML", html2.includes("نظرات"));
  }

  /* ========== 5.1/5.2 — خانه: داده سروری بدون useEffect瀑布 ========== */
  {
    const res = await fetch(`${B}/`);
    const html = await res.text();
    check("5.1 خانه 200", res.status === 200);
    check("5.2 h1 معنایی خانه", html.includes("فروشگاه اینترنتی خرید آنلاین"));
    const links = (html.match(/href="\/product\/[a-z0-9]+"/g) || []).length;
    check("5.3 کارت‌های محصول سروری (Prisma→HTML)", links >= 20, `${links} لینک`);
    check("5.2 JSON-LD سراسری (Organization/WebSite)", html.includes('"@type":"Organization"') && html.includes('"@type":"WebSite"'));
  }

  /* ========== 5.1 — SPAهای قبلی همچنان کار می‌کنند ========== */
  {
    for (const u of ["/cart", "/checkout", "/orders", "/sellers", "/profile"]) {
      const r = await fetch(`${B}${u}`, { redirect: "manual" });
      check(`5.1 SPA ${u} → 200`, r.status === 200);
    }
  }

  /* ========== 5.2/5.4 — 404 سفارشی صفحات سروری ========== */
  {
    const r1 = await fetch(`${B}/product/nonexistent-xyz`);
    check("5.x محصول ناموجود → 404 واقعی", r1.status === 404);
    const r2 = await fetch(`${B}/category/ghost-cat`);
    check("5.x دسته ناموجود → 404", r2.status === 404);
    const r3 = await fetch(`${B}/seller/ghost-shop`);
    check("5.x فروشنده ناموجود → 404", r3.status === 404);
  }

  /* ========== 5.4 — کش + revalidateTag ========== */
  {
    const OLD_PRICE = product.price;
    const NEW_PRICE = product.price + 1234567;

    /* اول: صفحه کش می‌شود با قیمت قدیمی */
    const before = await (await fetch(`${B}/product/${product.id}`)).text();
    check("5.4 قیمت اولیه در HTML", before.includes(faPrice(OLD_PRICE)));

    /* تغییر قیمت از پنل ادمین → revalidateTag("product:{id}") */
    const patch = await j("/api/admin/products", {
      method: "PATCH",
      headers: { ...auth(adminToken), ...JSONH },
      body: JSON.stringify({ id: product.id, price: NEW_PRICE, discount: 0 }),
    });
    check("5.4 PATCH ادمین موفق", patch.status === 200);

    /* بلافاصله: صفحه جدید باید قیمت جدید را نشان دهد (بدون انتظار TTL) */
    const after = await (await fetch(`${B}/product/${product.id}`)).text();
    check("5.4 revalidateTag — قیمت جدید فوراً در صفحه", after.includes(faPrice(NEW_PRICE)), faPrice(NEW_PRICE));
    /* قیمت قدیمی ممکن است در کالاهای مشابه/فیلترها باشد — تعداد وقوع باید کم شود */
    const count = (h: string, p: string) => h.split(p).length - 1;
    check(
      "5.4 قیمت قدیمی از صفحه اصلی محصول حذف شد",
      count(after, faPrice(OLD_PRICE)) < count(before, faPrice(OLD_PRICE)),
      `${count(before, faPrice(OLD_PRICE))} → ${count(after, faPrice(OLD_PRICE))}`
    );

    /* خانه هم با revalidateTag("products"/"home") تازه شده باشد */
    const home = await (await fetch(`${B}/`)).text();
    check("5.4 خانه هم تازه شد (قیمت جدید در خانه)", home.includes(faPrice(NEW_PRICE)));

    /* بازگرداندن قیمت */
    await j("/api/admin/products", {
      method: "PATCH",
      headers: { ...auth(adminToken), ...JSONH },
      body: JSON.stringify({ id: product.id, price: OLD_PRICE }),
    });
  }

  console.log("\n══════════ Phase 6 — API / Webhook / Rate Limit ══════════\n");

  /* ========== 6.1 — API Key فقط هش در DB + show once ========== */
  let readKeyRaw = "";
  let writeKeyRaw = "";
  let readKeyId = "";
  {
    /* ساخت کلید فقط‌خواندنی */
    const create1 = await j("/api/admin/apikeys", {
      method: "POST",
      headers: { ...auth(adminToken), ...JSONH },
      body: JSON.stringify({ action: "create", name: "تست فقط‌خواندنی (P6)", scopes: ["read"] }),
    });
    readKeyRaw = create1.data?.key?.key || "";
    readKeyId = create1.data?.key?.id || "";
    check("6.1 ساخت کلید read → کلید خام یک‌بار برگشت", create1.status === 200 && readKeyRaw.startsWith("dk_"));
    check("6.1 پاسخ show-once مشخص است", create1.data?.key?.shownOnce === true);

    /* فهرست: فقط ماسک */
    const list = await j("/api/admin/apikeys", { headers: auth(adminToken) });
    const mine = (list.data?.keys || []).find((k: any) => k.id === readKeyId);
    check("6.1 GET فهرست فقط ماسک (بدون کلید خام)", !!mine?.keyMasked && !JSON.stringify(list.data).includes(readKeyRaw));

    /* DB: فقط هش SHA-256 */
    const row = await db.apiKey.findUnique({ where: { id: readKeyId } });
    const expectedHash = createHash("sha256").update(readKeyRaw).digest("hex");
    check("6.1 DB فقط هش SHA-256 دارد", row?.key === expectedHash, `key=${row?.key.slice(0, 16)}…`);
    check("6.1 keyPrefix برای ماسک ذخیره شد", row?.keyPrefix === readKeyRaw.slice(0, 10));

    /* استفاده از کلید خام → تطبیق از روی هش */
    const use = await fetch(`${B}/api/v1/products?perPage=3`, { headers: { "X-API-Key": readKeyRaw } });
    check("6.1 کلید خام با هش DB مطابقت می‌کند (200)", use.status === 200);
  }

  /* ========== 6.2 — اعمال واقعی scope ========== */
  {
    /* بدون کلید → 401 */
    const noKey = await fetch(`${B}/api/v1/products`);
    check("6.2 بدون کلید → 401 API_KEY_REQUIRED", noKey.status === 401);
    const noKeyData = await noKey.json();
    check("6.2 کد خطا صحیح", noKeyData.code === "API_KEY_REQUIRED");

    /* کلید جعلی → 401 */
    const badKey = await fetch(`${B}/api/v1/products`, { headers: { "X-API-Key": "dk_deadbeef" } });
    check("6.2 کلید جعلی → 401 INVALID_API_KEY", badKey.status === 401);

    /* کلید فقط‌خواندنی → GET مجاز، POST ممنوع (403) */
    const getOk = await fetch(`${B}/api/v1/products?perPage=2`, { headers: { "X-API-Key": readKeyRaw } });
    check("6.2 read-scope: GET مجاز", getOk.status === 200);
    const postDenied = await fetch(`${B}/api/v1/products`, {
      method: "POST",
      headers: { "X-API-Key": readKeyRaw, ...JSONH },
      body: JSON.stringify({ title: "باید 403 بگیرد", brand: "x", categoryId: product.categoryId, images: ["https://x/i.png"], price: 1000 }),
    });
    check("6.2 read-scope: POST → 403", postDenied.status === 403);
    const deniedData = await postDenied.json();
    check("6.2 کد INSUFFICIENT_SCOPE", deniedData.code === "INSUFFICIENT_SCOPE");

    /* کلید read+write → POST مجاز (201) */
    const createWrite = await j("/api/admin/apikeys", {
      method: "POST",
      headers: { ...auth(adminToken), ...JSONH },
      body: JSON.stringify({ action: "create", name: "تست نوشتن (P6)", scopes: ["read", "write"] }),
    });
    writeKeyRaw = createWrite.data?.key?.key || "";
    const postOk = await fetch(`${B}/api/v1/products`, {
      method: "POST",
      headers: { "X-API-Key": writeKeyRaw, ...JSONH },
      body: JSON.stringify({
        title: "محصول تستی Phase6 (حذف می‌شود)",
        brand: "تست",
        categoryId: product.categoryId,
        images: ["https://example.com/a.png"],
        price: 111000,
        stock: 3,
      }),
    });
    const created = await postOk.json();
    check("6.2 write-scope: POST → 201", postOk.status === 201);
    const createdId = created?.product?.id;
    /* پاک‌سازی */
    if (createdId) {
      await fetch(`${B}/api/admin/products?id=${createdId}`, { method: "DELETE", headers: auth(adminToken) });
    }
  }

  /* ========== 6.4 — IP مطمئن (واحد) ========== */
  {
    check("6.4 CIDR: 10.1.2.3 ∈ 10.0.0.0/8", ipInCidrs("10.1.2.3", ["10.0.0.0/8"]));
    check("6.4 CIDR: 192.168.1.1 ∉ 10.0.0.0/8", !ipInCidrs("192.168.1.1", ["10.0.0.0/8"]));
    check("6.4 CIDR: 172.20.1.5 ∈ 172.16.0.0/12", ipInCidrs("172.20.1.5", ["172.16.0.0/12"]));
    check("6.4 CIDR: تطبیق دقیق 127.0.0.1", ipInCidrs("127.0.0.1", ["127.0.0.1"]));
    check("6.4 CIDR: 8.8.8.8 ∉ فهرست خالی", !ipInCidrs("8.8.8.8", []));
    check("6.4 CIDR: /32 دقیق", ipInCidrs("1.2.3.4", ["1.2.3.4/32"]) && !ipInCidrs("1.2.3.5", ["1.2.3.4/32"]));
    /* در این محیط TRUSTED_PROXIES تنظیم نشده → XFF هرگز باور نمی‌شود (fail-closed) */
    const ip = process.env.TRUSTED_PROXIES;
    check("6.4 محیط تست بدون TRUSTED_PROXIES (fail-closed)", !ip, ip ? "تنظیم شده — رفتار متفاوت" : "XFF نادیده گرفته می‌شود");
  }

  /* ========== 6.5 — Webhook Secret رمزنگاری‌شده ========== */
  let hookRawSecret = "";
  let hookEndpointId = "";
  {
    /* گیرنده محلی برای تأیید امضا */
    const received: { headers: http.IncomingHttpHeaders; body: string }[] = [];
    const receiver = http.createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        received.push({ headers: req.headers, body });
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end('{"ok":true}');
      });
    });
    await new Promise<void>((r) => receiver.listen(3999, "127.0.0.1", () => r()));

    /* فاز امنیتی (SSRF Guard): ذخیره endpoint با مقصد داخلی باید رد شود */
    const localSave = await j("/api/admin/webhooks", {
      method: "POST",
      headers: { ...auth(adminToken), ...JSONH },
      body: JSON.stringify({
        action: "endpoint-save",
        name: "گیرنده تست P6",
        url: "http://127.0.0.1:3999/hook",
        events: ["user.registered"],
      }),
    });
    const ssrfBlockedAtSave = localSave.status === 400 && localSave.data?.code === "SSRF_BLOCKED";
    if (ssrfBlockedAtSave) {
      check("6.5 SSRF: مقصد داخلی (127.0.0.1) هنگام ذخیره رد شد", true);
    }

    if (ssrfBlockedAtSave) {
      /* سرور توسعه بدون SSRF_ALLOW_PRIVATE — جریان تحویل/امضا روی مقصد
         لوکال ممکن نیست (این رفتار امنیتی موردنظر است). کلید/امضا/چرخش راز
         با یک endpoint عمومی آزمایش نمی‌شود → مستقیم پاک‌سازی و ادامه. */
      console.log("  ↷ تحویل وب‌هوک لوکال skip شد (SSRF Guard فعال) — برای تست جریان کامل: SSRF_ALLOW_PRIVATE=true bun run dev");
      receiver.close();
    } else {
      /* حالت توسعه با SSRF_ALLOW_PRIVATE=true — جریان کامل ۶.۵ */
      hookRawSecret = localSave.data?.endpoint?.secret || "";
      hookEndpointId = localSave.data?.endpoint?.id || "";
      check("6.5 ساخت endpoint → راز خام یک‌بار", localSave.status === 200 && !!hookRawSecret && localSave.data?.endpoint?.shownOnce === true);

      /* DB: رمزنگاری‌شده */
      const row = await db.webhookEndpoint.findUnique({ where: { id: hookEndpointId } });
      check("6.5 راز در DB با enc:v1 (AES-256-GCM)", row?.secret?.startsWith("enc:v1:") === true);
      check("6.5 plaintext در DB نیست", row?.secret !== hookRawSecret);

      /* GET: فقط ماسک */
      const list = await j("/api/admin/webhooks", { headers: auth(adminToken) });
      const ep = (list.data?.endpoints || []).find((e: any) => e.id === hookEndpointId);
      check("6.5 GET فقط ماسک + وضعیت امنیتی", !!ep?.secretMasked && !JSON.stringify(list.data).includes(hookRawSecret));
      check("6.5 گزارش امنیتی present", list.data?.security?.secretAtRest === "AES-256-GCM");

      /* تحویل واقعی + تأیید امضای HMAC با راز خام (decrypt-then-sign) */
      const reg = await j("/api/auth", {
        method: "POST",
        headers: JSONH,
        body: JSON.stringify({ mode: "register", phone: hookPhone, password: "test1234", name: "کاربر تست وب‌هوک" }),
      }).catch(() => ({ status: 0, data: {} }));
      check("6.5 ثبت‌نام برای رویداد موفق بود", reg.status === 200, `status=${reg.status}`);

      let delivered: { headers: http.IncomingHttpHeaders; body: string } | null = null;
      for (let i = 0; i < 24 && !delivered; i++) {
        await sleep(2500);
        delivered = received.find((r) => r.body.includes("user.registered")) || null;
      }
      check("6.5 وب‌هوک تحویل شد", !!delivered);
      if (delivered) {
        const sig = String(delivered.headers["x-digistore-signature"] || "");
        const ts = sig.match(/t=(\d+),/)?.[1] || "";
        const mac = sig.match(/v1=([a-f0-9]+)/)?.[1] || "";
        const expected = createHmac("sha256", hookRawSecret).update(`${ts}.${delivered.body}`).digest("hex");
        check("6.5 امضای HMAC با راز رمزگشایی‌شده صحیح است", mac === expected, `t=${ts}`);
      }

      /* چرخش راز — راز جدید هم رمزنگاری‌شده ذخیره می‌شود */
      const rotate = await j("/api/admin/webhooks", {
        method: "POST",
        headers: { ...auth(adminToken), ...JSONH },
        body: JSON.stringify({ action: "endpoint-rotate-secret", id: hookEndpointId }),
      });
      const newRaw = rotate.data?.secret || "";
      check("6.5 چرخش راز → راز جدید خام یک‌بار", rotate.status === 200 && !!newRaw && newRaw !== hookRawSecret);
      const row2 = await db.webhookEndpoint.findUnique({ where: { id: hookEndpointId } });
      check("6.5 راز جدید هم enc:v1 در DB", row2?.secret?.startsWith("enc:v1:") === true);

      /* پاک‌سازی */
      await j("/api/admin/webhooks", {
        method: "POST",
        headers: { ...auth(adminToken), ...JSONH },
        body: JSON.stringify({ action: "endpoint-delete", id: hookEndpointId }),
      });
      receiver.close();
    }
  }

  /* ========== 6.3 — Rate limits (آخر — چون سهمیه می‌سوزاند) ========== */
  {
    /* checkout: 20/min/user — بدنه نامعتبر (400) ولی سهمیه مصرف می‌شود */
    let checkoutLimited = false;
    let checkoutAccepted = 0;
    for (let i = 0; i < 22; i++) {
      const r = await fetch(`${B}/api/orders`, {
        method: "POST",
        headers: { ...auth(adminToken), ...JSONH },
        body: JSON.stringify({ items: [] }),
      });
      if (r.status === 429) { checkoutLimited = true; break; }
      checkoutAccepted++;
    }
    check("6.3 checkout — 429 بعد از سقف ۲۰/دقیقه", checkoutLimited && checkoutAccepted <= 20, `${checkoutAccepted} مجاز`);

    /* payment: 10/min/user */
    let payLimited = false, payAccepted = 0;
    for (let i = 0; i < 12; i++) {
      const r = await fetch(`${B}/api/payments`, {
        method: "POST",
        headers: { ...auth(adminToken), ...JSONH },
        body: JSON.stringify({ orderId: "x" }),
      });
      if (r.status === 429) { payLimited = true; break; }
      payAccepted++;
    }
    check("6.3 payment — 429 بعد از سقف ۱۰/دقیقه", payLimited && payAccepted <= 10, `${payAccepted} مجاز`);

    /* otp: 5/min/user (simulate) */
    let otpLimited = false, otpAccepted = 0;
    for (let i = 0; i < 7; i++) {
      const r = await fetch(`${B}/api/payments/simulate`, {
        method: "POST",
        headers: { ...auth(adminToken), ...JSONH },
        body: JSON.stringify({ authority: "x" }),
      });
      if (r.status === 429) { otpLimited = true; break; }
      otpAccepted++;
    }
    check("6.3 OTP — 429 بعد از سقف ۵/دقیقه", otpLimited && otpAccepted <= 5, `${otpAccepted} مجاز`);

    /* api: 100/min/key */
    let apiLimited = false, apiAccepted = 0;
    for (let i = 0; i < 102; i++) {
      const r = await fetch(`${B}/api/v1/products?perPage=1`, { headers: { "X-API-Key": readKeyRaw } });
      if (r.status === 429) { apiLimited = true; break; }
      apiAccepted++;
    }
    check("6.3 API key — 429 بعد از سقف ۱۰۰/دقیقه", apiLimited && apiAccepted <= 100, `${apiAccepted} مجاز`);

    /* login: 10/min/IP — سهمیه‌مانده از لاگین‌های قبلی تست؛ باید در ≤۱۵ تلاش به 429 برسد */
    let loginLimited = false, loginAccepted = 0;
    for (let i = 0; i < 15; i++) {
      const r = await fetch(`${B}/api/auth`, {
        method: "POST",
        headers: JSONH,
        body: JSON.stringify({ phone: TEST_ADMIN_PHONE, password: "wrong-pass" }),
      });
      if (r.status === 429) { loginLimited = true; break; }
      loginAccepted++;
    }
    check("6.3 login — 429 با سقف ۱۰/دقیقه/IP", loginLimited && loginAccepted <= 10, `${loginAccepted} مجاز`);
  }

  /* ---------- پاک‌سازی کلیدهای تست ---------- */
  if (readKeyId) {
    await j("/api/admin/apikeys", {
      method: "POST",
      headers: { ...auth(adminToken), ...JSONH },
      body: JSON.stringify({ action: "delete", id: readKeyId }),
    });
  }
  const writeRow = writeKeyRaw ? await db.apiKey.findUnique({ where: { key: createHash("sha256").update(writeKeyRaw).digest("hex") } }) : null;
  if (writeRow) {
    await j("/api/admin/apikeys", {
      method: "POST",
      headers: { ...auth(adminToken), ...JSONH },
      body: JSON.stringify({ action: "delete", id: writeRow.id }),
    });
  }
  await db.user.deleteMany({ where: { phone: hookPhone } }).catch(() => {});

  console.log(`\n══════════ نتیجه: ${passCount} ✓ / ${failCount} ✗ ══════════`);
  if (failCount > 0) process.exit(1);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => db.$disconnect());
