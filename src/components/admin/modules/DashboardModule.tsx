"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import {
  BanknoteIcon, Boxes, Loader2, MessageSquare, Package, ShoppingCart, TrendingUp, TriangleAlert, Users,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { useAuth } from "@/store/useApp";
import { useApp } from "@/store/useApp";
import { adminFetch } from "@/store/useAdmin";
import { fa, formatPrice, timeAgo } from "@/lib/persian";
import {
  EmptyState, KpiCard, Money, SectionCard, StatusBadge, Td, Th,
} from "@/components/admin/shared";

interface Stats {
  kpis: {
    revenue: number; revenueChange: number; ordersCount: number; ordersChange: number;
    usersCount: number; usersChange: number; productsCount: number; avgOrderValue: number;
    lowStockCount: number; pendingOrders: number; amazingCount: number; commentsCount: number;
  };
  salesByDay: { day: string; revenue: number; orders: number }[];
  statusDistribution: { status: string; label: string; value: number; fill: string }[];
  topProducts: { id: string; title: string; image: string; sold: number; stock: number; revenue: number }[];
  recentOrders: { id: string; customer: string; itemsCount: number; payable: number; status: string; createdAt: string }[];
  lowStock: { id: string; title: string; image: string; stock: number; sold: number }[];
  newUsers: { id: string; name: string; phone: string; createdAt: string }[];
}

export function DashboardModule() {
  const user = useAuth((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      try {
        const d = await adminFetch(user)("/api/admin/stats?days=14");
        if (!cancelled) setStats(d);
      } catch (e) {
        if (!cancelled) setError((e as Error).message);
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
        <Loader2 className="w-5 h-5 animate-spin" /> در حال بارگذاری آمار...
      </div>
    );
  if (error || !stats)
    return <EmptyState text={error || "آماری موجود نیست"} />;

  const { kpis } = stats;

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="درآمد کل"
          value={`${formatPrice(kpis.revenue)} تومان`}
          icon={BanknoteIcon}
          change={kpis.revenueChange}
          hint="نسبت به هفته گذشته"
        />
        <KpiCard
          title="سفارش‌ها"
          value={fa(kpis.ordersCount)}
          icon={ShoppingCart}
          change={kpis.ordersChange}
          hint={`${fa(kpis.pendingOrders)} در انتظار پردازش`}
          tone="violet"
        />
        <KpiCard
          title="کاربران"
          value={fa(kpis.usersCount)}
          icon={Users}
          change={kpis.usersChange}
          hint="مجموع حساب‌های ثبت‌شده"
          tone="green"
        />
        <KpiCard
          title="محصولات فعال"
          value={fa(kpis.productsCount)}
          icon={Boxes}
          hint={`${fa(kpis.amazingCount)} پیشنهاد شگفت‌انگیز`}
          tone="amber"
        />
      </div>

      {/* charts row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <SectionCard
          title="روند فروش ۱۴ روز اخیر"
          className="lg:col-span-2"
          action={<span className="text-xs text-muted-foreground flex items-center gap-1"><TrendingUp className="w-3.5 h-3.5 text-emerald-500" /> درآمد روزانه (تومان)</span>}
        >
          <div className="h-64 sm:h-72" dir="ltr">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.salesByDay} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ef4056" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#ef4056" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" opacity={0.5} />
                <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} interval="preserveStartEnd" />
                <YAxis
                  tick={{ fontSize: 10 }}
                  tickLine={false}
                  axisLine={false}
                  width={52}
                  tickFormatter={(v: number) => (v >= 1000000 ? `${fa(Math.round(v / 1000000))}م` : v >= 1000 ? `${fa(Math.round(v / 1000))}هزار` : fa(v))}
                />
                <Tooltip
                  formatter={(v: number) => [`${formatPrice(v)} تومان`, "درآمد"]}
                  contentStyle={{
                    borderRadius: 10, border: "1px solid hsl(var(--border))",
                    background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))",
                    fontSize: 12, direction: "rtl",
                  }}
                />
                <Area type="monotone" dataKey="revenue" stroke="#ef4056" strokeWidth={2.5} fill="url(#revGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="وضعیت سفارش‌ها">
          {stats.statusDistribution.length ? (
            <>
              <div className="h-48" dir="ltr">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={stats.statusDistribution}
                      dataKey="value"
                      nameKey="label"
                      innerRadius={52}
                      outerRadius={78}
                      paddingAngle={3}
                      strokeWidth={0}
                    >
                      {stats.statusDistribution.map((s) => (
                        <Cell key={s.status} fill={s.fill} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        borderRadius: 10, border: "1px solid hsl(var(--border))",
                        background: "hsl(var(--popover))", fontSize: 12, direction: "rtl",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2 mt-2">
                {stats.statusDistribution.map((s) => (
                  <li key={s.status} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.fill }} />
                      {s.label}
                    </span>
                    <span className="font-bold tabular-nums">{fa(s.value)}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <EmptyState text="سفارشی ثبت نشده است" />
          )}
        </SectionCard>
      </div>

      {/* lists row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SectionCard title="پرفروش‌ترین محصولات" bodyClassName="p-0">
          {stats.topProducts.length ? (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-secondary/50">
                  <tr>
                    <Th>محصول</Th>
                    <Th>فروش</Th>
                    <Th>درآمد</Th>
                  </tr>
                </thead>
                <tbody>
                  {stats.topProducts.map((p) => (
                    <tr key={p.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                      <Td>
                        <button
                          onClick={() => navigate({ type: "product", productId: p.id })}
                          className="flex items-center gap-2.5 min-w-44 text-right"
                        >
                          {p.image && (
                            <span className="relative w-9 h-9 rounded-lg overflow-hidden bg-secondary shrink-0">
                              <Image src={p.image} alt={p.title} fill sizes="36px" className="object-cover" unoptimized />
                            </span>
                          )}
                          <span className="line-clamp-1 text-xs font-medium">{p.title}</span>
                        </button>
                      </Td>
                      <Td className="font-bold tabular-nums">{fa(p.sold)}</Td>
                      <Td><Money value={p.revenue} className="text-xs" /></Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState />
          )}
        </SectionCard>

        <SectionCard title="سفارش‌های اخیر" bodyClassName="p-0">
          {stats.recentOrders.length ? (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-secondary/50">
                  <tr>
                    <Th>مشتری</Th>
                    <Th>اقلام</Th>
                    <Th>مبلغ</Th>
                    <Th>وضعیت</Th>
                    <Th>زمان</Th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentOrders.map((o) => (
                    <tr key={o.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                      <Td className="font-medium whitespace-nowrap">{o.customer}</Td>
                      <Td className="tabular-nums">{fa(o.itemsCount)} عدد</Td>
                      <Td><Money value={o.payable} className="text-xs" /></Td>
                      <Td><StatusBadge status={o.status} /></Td>
                      <Td className="text-xs text-muted-foreground whitespace-nowrap">{timeAgo(o.createdAt)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState />
          )}
        </SectionCard>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Low stock alerts */}
        <SectionCard
          title="هشدار موجودی"
          action={
            <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 font-bold">
              <TriangleAlert className="w-3.5 h-3.5" />
              {fa(kpis.lowStockCount)} محصول
            </span>
          }
          bodyClassName="p-0"
        >
          {stats.lowStock.length ? (
            <ul className="divide-y divide-border">
              {stats.lowStock.map((p) => (
                <li key={p.id} className="flex items-center gap-3 px-4 sm:px-5 py-3 hover:bg-secondary/30 transition-colors">
                  {p.image && (
                    <span className="relative w-10 h-10 rounded-lg overflow-hidden bg-secondary shrink-0">
                      <Image src={p.image} alt={p.title} fill sizes="40px" className="object-cover" unoptimized />
                    </span>
                  )}
                  <span className="line-clamp-1 text-sm flex-1">{p.title}</span>
                  <span
                    className={`text-xs font-bold px-2 py-1 rounded-md shrink-0 ${
                      p.stock <= 0 ? "bg-digi/10 text-digi" : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {p.stock <= 0 ? "ناموجود" : `${fa(p.stock)} عدد باقی‌مانده`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState text="موجودی همه محصولات مناسب است" />
          )}
        </SectionCard>

        {/* New users + quick stats */}
        <div className="space-y-4">
          <SectionCard title="آخرین کاربران" bodyClassName="p-0">
            {stats.newUsers.length ? (
              <ul className="divide-y divide-border">
                {stats.newUsers.map((u) => (
                  <li key={u.id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3">
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-full bg-digi/10 text-digi grid place-items-center font-bold text-sm shrink-0">
                        {u.name.charAt(0)}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium truncate">{u.name}</span>
                        <span className="block text-xs text-muted-foreground tabular-nums">{fa(u.phone)}</span>
                      </span>
                    </span>
                    <span className="text-xs text-muted-foreground whitespace-nowrap">{timeAgo(u.createdAt)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState />
            )}
          </SectionCard>

          <div className="grid grid-cols-3 gap-4">
            <KpiCard title="میانگین سفارش" value={`${formatPrice(kpis.avgOrderValue)}`} icon={ShoppingCart} tone="violet" />
            <KpiCard title="نظرات ثبت‌شده" value={fa(kpis.commentsCount)} icon={MessageSquare} tone="green" />
            <KpiCard title="محصولات کم‌موجودی" value={fa(kpis.lowStockCount)} icon={Package} tone="amber" />
          </div>
        </div>
      </div>
    </div>
  );
}
