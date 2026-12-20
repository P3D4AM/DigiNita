"use client";

import { ReactNode } from "react";
import { ArrowDownLeft, ArrowUpRight, Inbox, Star } from "lucide-react";
import { cn } from "@/lib/utils";
import { fa, formatPrice } from "@/lib/persian";

/* ============ Money ============ */
export function Money({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("font-medium tabular-nums whitespace-nowrap", className)}>
      {formatPrice(value)} <span className="text-[0.7em] text-muted-foreground">تومان</span>
    </span>
  );
}

/* ============ KPI Card ============ */
export function KpiCard({
  title,
  value,
  icon: Icon,
  change,
  hint,
  tone = "digi",
}: {
  title: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  change?: number;
  hint?: string;
  tone?: "digi" | "green" | "amber" | "violet";
}) {
  const tones: Record<string, string> = {
    digi: "bg-digi/10 text-digi",
    green: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  };
  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5 flex flex-col gap-3 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs sm:text-sm text-muted-foreground">{title}</span>
        <span className={cn("shrink-0 w-9 h-9 rounded-lg grid place-items-center", tones[tone])}>
          <Icon className="w-[18px] h-[18px]" />
        </span>
      </div>
      <div className="text-lg sm:text-2xl font-extrabold tabular-nums">{value}</div>
      <div className="flex items-center gap-2 text-xs min-h-4">
        {change !== undefined && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md font-bold",
              change >= 0
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                : "bg-digi/10 text-digi"
            )}
          >
            {change >= 0 ? <ArrowUpRight className="w-3 h-3" /> : <ArrowDownLeft className="w-3 h-3" />}
            {fa(Math.abs(change))}٪
          </span>
        )}
        {hint && <span className="text-muted-foreground truncate">{hint}</span>}
      </div>
    </div>
  );
}

/* ============ Section Card ============ */
export function SectionCard({
  title,
  action,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("rounded-xl border border-border bg-card overflow-hidden", className)}>
      <header className="flex items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-border">
        <h3 className="font-bold text-sm sm:text-base">{title}</h3>
        {action}
      </header>
      <div className={cn("p-4 sm:p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

/* ============ Order Status Badge ============ */
export const ORDER_STATUS: Record<string, { label: string; className: string }> = {
  awaiting_payment: { label: "در انتظار پرداخت", className: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20" },
  processing: { label: "در حال پردازش", className: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20" },
  paid: { label: "پرداخت شده", className: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border-cyan-500/20" },
  shipped: { label: "ارسال شده", className: "bg-violet-500/10 text-violet-600 dark:text-violet-400 border-violet-500/20" },
  delivered: { label: "تحویل شده", className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" },
  cancelled: { label: "لغو شده", className: "bg-digi/10 text-digi border-digi/20" },
};

export function StatusBadge({ status }: { status: string }) {
  const s = ORDER_STATUS[status] || { label: status, className: "bg-secondary text-secondary-foreground border-border" };
  return (
    <span className={cn("inline-block px-2 py-0.5 rounded-md border text-[11px] font-bold whitespace-nowrap", s.className)}>
      {s.label}
    </span>
  );
}

/* ============ Rating Stars ============ */
export function RatingStars({ rating, size = 14 }: { rating: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" title={`${fa(rating)} از ۵`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          style={{ width: size, height: size }}
          className={i <= Math.round(rating) ? "fill-amber-400 text-amber-400" : "fill-muted text-muted"}
        />
      ))}
    </span>
  );
}

/* ============ Module Header ============ */
export function ModuleHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold">{title}</h2>
        {description && <p className="text-xs sm:text-sm text-muted-foreground mt-1">{description}</p>}
      </div>
      {action}
    </div>
  );
}

/* ============ Empty State ============ */
export function EmptyState({ text = "موردی برای نمایش نیست" }: { text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
      <Inbox className="w-10 h-10 opacity-40" />
      <p className="text-sm">{text}</p>
    </div>
  );
}

/* ============ Table Skeleton ============ */
export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="grid gap-3" style={{ gridTemplateColumns: `repeat(${cols}, 1fr)` }}>
          {Array.from({ length: cols }).map((_, c) => (
            <div key={c} className="h-8 rounded-md bg-secondary animate-pulse" />
          ))}
        </div>
      ))}
    </div>
  );
}

/* ============ Table primitives (RTL) ============ */
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th className={cn("text-right px-3 py-3 text-xs font-bold text-muted-foreground whitespace-nowrap", className)}>
      {children}
    </th>
  );
}

export function Td({
  children,
  className,
  onClick,
}: {
  children?: ReactNode;
  className?: string;
  onClick?: React.MouseEventHandler<HTMLTableCellElement>;
}) {
  return (
    <td onClick={onClick} className={cn("px-3 py-3 text-sm align-middle", className)}>
      {children}
    </td>
  );
}

/* ============ Pagination ============ */
export function Pagination({
  page,
  pages,
  onChange,
  total,
}: {
  page: number;
  pages: number;
  onChange: (p: number) => void;
  total?: number;
}) {
  if (pages <= 1) return null;
  const nums: number[] = [];
  const from = Math.max(1, page - 2);
  const to = Math.min(pages, from + 4);
  for (let i = from; i <= to; i++) nums.push(i);
  return (
    <div className="flex items-center justify-between gap-3 pt-4 flex-wrap">
      {total !== undefined && (
        <span className="text-xs text-muted-foreground">مجموع: {fa(total)} مورد</span>
      )}
      <div className="flex items-center gap-1">
        <button
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          className="px-2.5 h-8 rounded-md border border-border text-sm disabled:opacity-40 hover:bg-secondary"
        >
          قبلی
        </button>
        {nums.map((n) => (
          <button
            key={n}
            onClick={() => onChange(n)}
            className={cn(
              "w-8 h-8 rounded-md border text-sm font-bold transition-colors",
              n === page
                ? "bg-digi text-white border-digi"
                : "border-border hover:bg-secondary"
            )}
          >
            {fa(n)}
          </button>
        ))}
        <button
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
          className="px-2.5 h-8 rounded-md border border-border text-sm disabled:opacity-40 hover:bg-secondary"
        >
          بعدی
        </button>
      </div>
    </div>
  );
}

/* ============ Stock Badge ============ */
export function StockBadge({ stock }: { stock: number }) {
  if (stock <= 0)
    return <span className="inline-block px-2 py-0.5 rounded-md bg-digi/10 text-digi text-[11px] font-bold border border-digi/20">ناموجود</span>;
  if (stock <= 3)
    return <span className="inline-block px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px] font-bold border border-amber-500/20">{fa(stock)} عدد (کم)</span>;
  return <span className="inline-block px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[11px] font-bold border border-emerald-500/20">{fa(stock)} عدد</span>;
}
