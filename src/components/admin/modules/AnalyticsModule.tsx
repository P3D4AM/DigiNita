"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { useAuth } from "@/store/useApp";
import { adminFetch } from "@/store/useAdmin";
import { fa, formatPrice } from "@/lib/persian";
import { EmptyState, KpiCard, ModuleHeader, SectionCard } from "@/components/admin/shared";
import { BanknoteIcon, Percent, ShoppingCart, Users } from "lucide-react";

interface Stats {
  kpis: {
    revenue: number; ordersCount: number; usersCount: number; productsCount: number;
    avgOrderValue: number; revenueChange: number; ordersChange: number; usersChange: number;
  };
  salesByDay: { day: string; revenue: number; orders: number }[];
  salesByCategory: { name: string; value: number; fill: string }[];
  topBrands: { name: string; products: number; sold: number }[];
}

const tooltipStyle = {
  borderRadius: 10,
  border: "1px solid hsl(var(--border))",
  background: "hsl(var(--popover))",
  color: "hsl(var(--popover-foreground))",
  fontSize: 12,
  direction: "rtl" as const,
};

export function AnalyticsModule() {
  const user = useAuth((s) => s.user);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        const d = await adminFetch(user)("/api/admin/stats?days=30");
        if (!cancelled) setStats(d);
      } catch {
        /* handled by empty state */
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [user]);

  if (loading)
    return (
      <div className="flex items-center justify-center py-24 text-muted-foreground gap-2">
        <Loader2 className="w-5 h-5 animate-spin" /> در حال تحلیل داده‌ها...
      </div>
    );
  if (!stats) return <EmptyState text="داده‌ای برای تحلیل موجود نیست" />;

  const maxCatValue = Math.max(...stats.salesByCategory.map((c) => c.value), 1);
  const ordersByDayTotal = stats.salesByDay.reduce((s, d) => s + d.orders, 0);

  return (
    <div className="space-y-5">
      <ModuleHeader title="تحلیل و گزارش" description="نمای عمیق از عملکرد فروشگاه در ۳۰ روز گذشته" />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard title="درآمد ۳۰ روزه" value={`${formatPrice(stats.salesByDay.reduce((s, d) => s + d.revenue, 0))} تومان`} icon={BanknoteIcon} change={stats.kpis.revenueChange} />
        <KpiCard title="سفارشات ۳۰ روزه" value={fa(ordersByDayTotal)} icon={ShoppingCart} change={stats.kpis.ordersChange} tone="violet" />
        <KpiCard title="میانگین ارزش سفارش" value={`${formatPrice(stats.kpis.avgOrderValue)} تومان`} icon={Percent} tone="amber" />
        <KpiCard title="مشتریان" value={fa(stats.kpis.usersCount)} icon={Users} change={stats.kpis.usersChange} tone="green" />
      </div>

      <SectionCard title="روند درآمد و تعداد سفارش (۳۰ روز)">
        <div className="h-72" dir="ltr">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={stats.salesByDay} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
              <XAxis dataKey="day" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} interval={4} />
              <YAxis
                yAxisId="left"
                tick={{ fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={52}
                tickFormatter={(v: number) => (v >= 1000000 ? `${fa(Math.round(v / 1000000))}م` : v >= 1000 ? `${fa(Math.round(v / 1000))}ه` : fa(v))}
              />
              <YAxis
                yAxisId="right"
                orientation="right"
                tick={{ fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={30}
                allowDecimals={false}
              />
              <Tooltip contentStyle={tooltipStyle}
                formatter={(v: number, name: string) =>
                  name === "revenue" ? [`${formatPrice(v)} تومان`, "درآمد"] : [fa(v), "سفارش"]} />
              <Line yAxisId="left" type="monotone" dataKey="revenue" stroke="#ef4056" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
              <Line yAxisId="right" type="monotone" dataKey="orders" stroke="#8b5cf6" strokeWidth={2} strokeDasharray="5 4" dot={false} activeDot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <div className="flex items-center gap-5 mt-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded-full bg-digi" /> درآمد (تومان)</span>
          <span className="flex items-center gap-1.5"><span className="w-3 h-1 rounded-full bg-violet-500" /> تعداد سفارش</span>
        </div>
      </SectionCard>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="سهم دسته‌بندی‌ها از فروش">
          {stats.salesByCategory.length ? (
            <div className="h-80" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.salesByCategory}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={60}
                    outerRadius={110}
                    paddingAngle={2}
                    strokeWidth={0}
                    label={({ name, percent }: any) =>
                      `${name.length > 10 ? name.slice(0, 10) + "…" : name} ${fa(Math.round((percent || 0) * 100))}٪`
                    }
                    labelLine={{ stroke: "hsl(var(--muted-foreground))", strokeWidth: 0.5 }}
                  >
                    {stats.salesByCategory.map((c) => (
                      <Cell key={c.name} fill={c.fill} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(v: number) => [`${formatPrice(v)} تومان`, "درآمد"]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <EmptyState text="فروشی ثبت نشده است" />
          )}
        </SectionCard>

        <SectionCard title="پرفروش‌ترین برندها (بر اساس تعداد فروش)">
          {stats.topBrands.length ? (
            <>
              <div className="h-64" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats.topBrands} layout="vertical" margin={{ top: 0, right: 12, left: 12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      width={90}
                    />
                    <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [fa(v), "تعداد فروش"]} />
                    <Bar dataKey="sold" fill="#ef4056" radius={[0, 6, 6, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-2 mt-4 text-xs">
                {stats.topBrands.map((b) => (
                  <li key={b.name} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{b.name}</span>
                    <span className="text-muted-foreground whitespace-nowrap">{fa(b.products)} محصول / {fa(b.sold)} فروش</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState />
          )}
        </SectionCard>
      </div>

      <SectionCard title="درآمد هر دسته‌بندی">
        {stats.salesByCategory.length ? (
          <ul className="space-y-3.5">
            {stats.salesByCategory.map((c) => (
              <li key={c.name}>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="font-bold">{c.name}</span>
                  <span className="text-muted-foreground tabular-nums">{formatPrice(c.value)} تومان</span>
                </div>
                <div className="h-2.5 rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${Math.max(4, (c.value / maxCatValue) * 100)}%`, background: c.fill }}
                  />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState />
        )}
      </SectionCard>
    </div>
  );
}
