"use client";

/* ================================================================
   نمای عمومی صفحه سفارشی — /p/<slug>
   سند v2 را از API می‌خواند و با بافت داده واقعی رندر می‌کند.
   ================================================================ */
import { useEffect, useState } from "react";
import Link from "next/link";
import { FileQuestion, Loader2 } from "lucide-react";
import type { PageDoc } from "./builder/types";
import { toV2Doc } from "./builder/migrate";
import { PageRenderer } from "./builder/renderer";
import { useBuilderData } from "./builder/data";

export function PageView({ slug }: { slug: string }) {
  /* state اولیه loading — ریست با key=slug از والد (remount) */
  const [page, setPage] = useState<{ doc: PageDoc | null; title: string } | "loading" | "404">("loading");
  const ctx = useBuilderData(true);

  useEffect(() => {
    let alive = true;
    fetch(`/api/pages/${encodeURIComponent(slug)}`)
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        if (d.page?.blocks) {
          const doc = toV2Doc(d.page.blocks);
          if (doc) {
            setPage({ doc, title: d.page.title || slug });
            document.title = `${d.page.seoTitle || d.page.title || slug} | دیجی‌استور`;
            return;
          }
        }
        setPage("404");
      })
      .catch(() => alive && setPage("404"));
    return () => {
      alive = false;
    };
  }, [slug]);

  if (page === "loading") {
    return (
      <div className="py-24 flex flex-col items-center gap-4 text-muted-foreground">
        <Loader2 className="w-8 h-8 animate-spin text-digi" />
        <span className="text-sm">در حال بارگذاری صفحه…</span>
      </div>
    );
  }

  if (page === "404") {
    return (
      <div className="py-24 flex flex-col items-center gap-4 text-center">
        <FileQuestion className="w-14 h-14 text-muted-foreground/50" />
        <h1 className="text-xl font-extrabold">صفحه پیدا نشد</h1>
        <p className="text-sm text-muted-foreground">این صفحه حذف شده یا منتشر نشده است.</p>
        <Link href="/" className="mt-2 px-6 py-2.5 rounded-full digi-gradient text-white text-sm font-bold">بازگشت به فروشگاه</Link>
      </div>
    );
  }

  return (
    <article className="w-full flex flex-col gap-4">
      <PageRenderer doc={page.doc} ctx={ctx} mode="public" />
    </article>
  );
}
