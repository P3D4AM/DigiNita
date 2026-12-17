import type { MetadataRoute } from "next";
import { serverSiteUrl } from "@/lib/serverUrl";

/* robots.txt — صفحات عمومی آزاد، صفحات خصوصی و API مسدود */
export default async function robots(): Promise<MetadataRoute.Robots> {
  const SITE = await serverSiteUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/api/",
          "/admin",
          "/seller-panel",
          "/checkout",
          "/cart",
          "/profile",
          "/wallet",
          "/chat",
          "/order-success",
          "/install",
          "/search",
        ],
      },
    ],
    sitemap: `${SITE}/sitemap.xml`,
    host: SITE,
  };
}
