import { safeJsonForScript } from "@/lib/sanitize";
import Link from "next/link";
import { ChevronLeft, Home } from "lucide-react";
import type { ReactNode } from "react";

/* ================================================================
   بردکرامب سروری (Phase 5.2) — HTML نهایی با <a> واقعی؛
   خزنده‌ها بدون JS زنجیره مسیر و JSON-LD Breadcrumb را می‌بینند.
   ================================================================ */

export interface CrumbSpec {
  label: string;
  href?: string;
}

export function ServerBreadcrumbs({ crumbs, className }: { crumbs: CrumbSpec[]; className?: string }) {
  const last = crumbs.length - 1;
  return (
    <nav aria-label="مسیر صفحه (بردکرامب)" className={className ?? "mb-3 sm:mb-4"}>
      <ol className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs text-muted-foreground min-w-0">
        {crumbs.map((c, i) => (
          <li key={i} className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            {i > 0 && <ChevronLeft className="w-3.5 h-3.5 shrink-0 text-muted-foreground/50" aria-hidden="true" />}
            {i === last || !c.href ? (
              <span
                aria-current={i === last ? "page" : undefined}
                title={c.label}
                className={i === last ? "text-foreground font-medium line-clamp-1 min-w-0" : "line-clamp-1 min-w-0 max-w-32 sm:max-w-48"}
              >
                {c.label}
              </span>
            ) : (
              <Link
                href={c.href}
                className="flex items-center gap-1 hover:text-digi transition-colors min-w-0"
              >
                {i === 0 && <Home className="w-3.5 h-3.5" aria-hidden="true" />}
                <span className="line-clamp-1 min-w-0 max-w-32 sm:max-w-48" title={c.label}>
                  {c.label}
                </span>
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** JSON-LD زنجیره مسیر — سرور ساخته و مستقیم در HTML تزریق می‌شود */
export function breadcrumbJsonLd(site: string, crumbs: CrumbSpec[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.label,
      ...(c.href ? { item: `${site}${c.href}` } : {}),
    })),
  };
}

export function JsonLd({ data }: { data: object | object[] }) {
  const graph = Array.isArray(data) ? data : [data];
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonForScript({ "@context": "https://schema.org", "@graph": graph }) }}
    />
  );
}

export function JsonLdScripts({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
