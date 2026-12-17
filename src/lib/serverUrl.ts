import { headers } from "next/headers";

/* ================================================================
   آدرس سایت در سمت سرور — از هدر درخواست خوانده می‌شود تا
   هر دامنه/زیردامنه‌ای که CMS روی آن سرو می‌شود خودکار کار کند
   (CMS چنددامنه — بدون نیاز به تنظیم دستی)
   ================================================================ */
export async function serverSiteUrl(): Promise<string> {
  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") || h.get("host");
    if (host) {
      const proto = h.get("x-forwarded-proto") || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {
    /* ignore */
  }
  return process.env.NEXT_PUBLIC_SITE_URL || "https://digistore.example.com";
}
