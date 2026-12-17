import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as SonnerToaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/theme-provider";
import { db } from "@/lib/db";

const vazir = Vazirmatn({
  variable: "--font-vazir",
  subsets: ["arabic", "latin"],
  display: "swap",
});

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://digistore.example.com";

/* ================================================================
   تنظیمات سئوی سراسری — از ماژول «سئو» پنل ادمین (Setting key="seo")
   شامل متای صفحه اصلی، og-image، الگوی عنوان و کدهای وریفیکیشن
   سرچ‌کنسول گوگل/بینگ/یاندکس. خطای DB = مقادیر پیش‌فرض امن.
   ================================================================ */
interface SeoGlobalSettings {
  homeTitle: string;
  homeDescription: string;
  ogImage: string;
  googleVerification: string;
  bingVerification: string;
  yandexVerification: string;
  titleTemplate: string;
}

async function getSeoSettings(): Promise<SeoGlobalSettings> {
  try {
    const row = await db.setting.findUnique({ where: { key: "seo" } });
    if (!row) throw new Error("no-seo-settings");
    return JSON.parse(row.value);
  } catch {
    return {
      homeTitle: "",
      homeDescription: "",
      ogImage: "/og-image.jpg",
      googleVerification: "",
      bingVerification: "",
      yandexVerification: "",
      titleTemplate: "%s | دیجی‌استور",
    };
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const seo = await getSeoSettings();
  const defaultTitle = "دیجی‌استور | فروشگاه اینترنتی خرید آنلاین کالای اصل";
  const defaultDesc =
    "فروشگاه اینترنتی دیجی‌استور، خرید آنلاین کالای اصل با ارسال سریع، پرداخت در محل و ضمانت بازگشت کالا";

  const template = seo.titleTemplate?.includes("%s") ? seo.titleTemplate : "%s | دیجی‌استور";

  const metadata: Metadata = {
    metadataBase: new URL(SITE),
    title: {
      default: seo.homeTitle || defaultTitle,
      template,
    },
    description: seo.homeDescription || defaultDesc,
    applicationName: "دیجی‌استور",
    openGraph: {
      type: "website",
      locale: "fa_IR",
      siteName: "دیجی‌استور",
      images: [{ url: seo.ogImage || "/og-image.jpg", width: 1200, height: 630, alt: "دیجی‌استور — فروشگاه اینترنتی" }],
    },
    twitter: {
      card: "summary_large_image",
      images: [seo.ogImage || "/og-image.jpg"],
    },
  };

  /* کدهای تأیید مالکیت موتورهای جستجو — فقط اگر ادمین وارد کرده باشد */
  const other: Record<string, string> = {};
  if (seo.bingVerification) other["msvalidate.01"] = seo.bingVerification;
  if (seo.yandexVerification) other["yandex-verification"] = seo.yandexVerification;
  if (seo.googleVerification || Object.keys(other).length > 0) {
    metadata.verification = {
      ...(seo.googleVerification ? { google: seo.googleVerification } : {}),
      ...(Object.keys(other).length > 0 ? { other } : {}),
    };
  }

  return metadata;
}

/* maximumScale حذف شد — بزرگ‌نمایی پینچ برای دسترس‌پذیری و Mobile-Friendly لازم است */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ef4056" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0a09" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  /* JSON-LD سراسری (Organization/WebSite/OnlineStore) در صفحه اصلی (page.tsx)
     رندر می‌شود — اینجا تکرارش نمی‌کنیم تا اسکیمای تکراری نسازیم. */
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning>
      <body
        className={`${vazir.variable} font-sans antialiased bg-background text-foreground`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem={false}
          disableTransitionOnChange
        >
          {children}
          <Toaster />
          <SonnerToaster position="top-center" dir="rtl" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
