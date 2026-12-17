"use client";

import { useCallback, useEffect, useState } from "react";
import { BadgePercent, Copy, Loader2, Percent, Plus, Tag, ToggleLeft, ToggleRight, Trash2, TrendingUp } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { EmptyState, ModuleHeader, Money, TableSkeleton, Td, Th } from "@/components/admin/shared";
import { toast } from "sonner";

interface AdminCoupon {
  id: string;
  code: string;
  title: string;
  type: "percent" | "amount";
  value: number;
  minAmount: number;
  maxDiscount: number;
  usageLimit: number;
  usedCount: number;
  active: boolean;
  expired: boolean;
  expiresAt: string | null;
  createdAt: string;
}

const emptyForm = {
  code: "",
  title: "",
  type: "percent" as "percent" | "amount",
  value: "",
  minAmount: "",
  maxDiscount: "",
  usageLimit: "",
  active: true,
  expiresAt: "",
};

/** Discount codes management module (CRUD + stats) */
export function CouponsModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [coupons, setCoupons] = useState<AdminCoupon[]>([]);
  const [stats, setStats] = useState({ total: 0, active: 0, totalUses: 0 });
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<AdminCoupon | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/coupons`);
      setCoupons(d.coupons);
      setStats(d.stats || { total: 0, active: 0, totalUses: 0 });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  async function createCoupon() {
    if (!user) return;
    if (!form.code.trim() || !form.title.trim() || !form.value) {
      toast.error("کد، عنوان و مقدار الزامی است");
      return;
    }
    setSaving(true);
    try {
      await adminFetch(user)(`/api/admin/coupons`, {
        method: "POST",
        body: JSON.stringify({
          code: form.code,
          title: form.title,
          type: form.type,
          value: Number(form.value),
          minAmount: Number(form.minAmount) || 0,
          maxDiscount: Number(form.maxDiscount) || 0,
          usageLimit: Number(form.usageLimit) || 0,
          active: form.active,
          expiresAt: form.expiresAt ? new Date(form.expiresAt).toISOString() : null,
        }),
      });
      toast.success(`کد ${form.code.toUpperCase()} ایجاد شد`);
      setCreateOpen(false);
      setForm(emptyForm);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(c: AdminCoupon) {
    if (!user) return;
    try {
      await adminFetch(user)(`/api/admin/coupons`, {
        method: "PATCH",
        body: JSON.stringify({ id: c.id, toggleActive: true }),
      });
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  async function handleDelete() {
    if (!deleting || !user) return;
    try {
      await adminFetch(user)(`/api/admin/coupons?id=${deleting.id}`, { method: "DELETE" });
      toast.success("کد تخفیف حذف شد");
      setDeleting(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
      setDeleting(null);
    }
  }

  const jalaliDate = (iso: string | null) => {
    if (!iso) return "بدون انقضا";
    return new Date(iso).toLocaleDateString("fa-IR");
  };

  return (
    <div>
      <ModuleHeader
        title="کدهای تخفیف"
        description={`${fa(stats.active)} کد فعال از ${fa(stats.total)} کد — ${fa(stats.totalUses)} بار استفاده شده`}
      />

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4 mb-4">
        <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-digi/10 text-digi grid place-items-center shrink-0"><Tag className="w-5 h-5" /></span>
          <div>
            <p className="text-[11px] text-muted-foreground">کل کدها</p>
            <p className="text-xl font-extrabold tnum">{fa(stats.total)}</p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 grid place-items-center shrink-0"><BadgePercent className="w-5 h-5" /></span>
          <div>
            <p className="text-[11px] text-muted-foreground">کدهای فعال</p>
            <p className="text-xl font-extrabold tnum">{fa(stats.active)}</p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 grid place-items-center shrink-0"><TrendingUp className="w-5 h-5" /></span>
          <div>
            <p className="text-[11px] text-muted-foreground">مجموع استفاده</p>
            <p className="text-xl font-extrabold tnum">{fa(stats.totalUses)}</p>
          </div>
        </div>
      </div>

      {/* toolbar */}
      <div className="rounded-xl border border-border bg-card p-3.5 mb-4 flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground hidden sm:block">
          کدهای درصدی و مبلغی با سقف تخفیف، حداقل خرید و محدودیت تعداد استفاده
        </p>
        <Button size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5 shrink-0">
          <Plus className="w-4 h-4" />
          کد تخفیف جدید
        </Button>
      </div>

      {/* table */}
      {loading ? (
        <div className="rounded-xl border border-border bg-card p-5"><TableSkeleton rows={4} cols={5} /></div>
      ) : coupons.length === 0 ? (
        <div className="rounded-xl border border-border bg-card"><EmptyState text="هنوز کد تخفیفی ثبت نشده است" /></div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-x-auto custom-scroll">
          <table className="w-full text-sm min-w-[760px]">
            <thead>
              <tr className="border-b border-border bg-secondary/40">
                <Th>کد</Th>
                <Th>عنوان</Th>
                <Th>مقدار</Th>
                <Th>شروط</Th>
                <Th>استفاده</Th>
                <Th>وضعیت</Th>
                <Th> </Th>
              </tr>
            </thead>
            <tbody>
              {coupons.map((c) => (
                <tr key={c.id} className="border-b border-border/60 last:border-0 hover:bg-secondary/20 transition-colors">
                  <Td>
                    <button
                      onClick={() => { navigator.clipboard?.writeText(c.code); toast.success(`کد ${c.code} کپی شد`); }}
                      className="flex items-center gap-1.5 font-mono font-bold text-digi text-xs"
                      dir="ltr"
                      title="کپی کد"
                    >
                      {c.code}
                      <Copy className="w-3 h-3" />
                    </button>
                  </Td>
                  <Td>
                    <span className="text-xs">{c.title}</span>
                  </Td>
                  <Td>
                    {c.type === "percent" ? (
                      <span className="inline-flex items-center gap-1 text-xs font-bold">
                        <Percent className="w-3 h-3 text-digi" />
                        {fa(c.value)}٪
                        {c.maxDiscount > 0 && (
                          <span className="text-[10px] text-muted-foreground font-normal">(سقف {fa(c.maxDiscount / 1000)}هزار)</span>
                        )}
                      </span>
                    ) : (
                      <Money value={c.value} />
                    )}
                  </Td>
                  <Td>
                    <span className="text-[11px] text-muted-foreground leading-5 block">
                      {c.minAmount > 0 ? `حداقل خرید: ${fa(c.minAmount / 1000)}هزار تومان` : "بدون حداقل خرید"}
                      <br />
                      {c.expiresAt ? `انقضا: ${jalaliDate(c.expiresAt)}` : "بدون تاریخ انقضا"}
                    </span>
                  </Td>
                  <Td>
                    <span className="text-xs tnum">
                      {fa(c.usedCount)}
                      {c.usageLimit > 0 && (
                        <span className="text-muted-foreground"> / {fa(c.usageLimit)}</span>
                      )}
                    </span>
                  </Td>
                  <Td>
                    <button onClick={() => toggleActive(c)} aria-label="فعال/غیرفعال" className="text-digi">
                      {c.active && !c.expired ? (
                        <ToggleRight className="w-6 h-6 text-emerald-500" />
                      ) : (
                        <ToggleLeft className="w-6 h-6 text-muted-foreground" />
                      )}
                    </button>
                  </Td>
                  <Td>
                    <Button variant="ghost" size="icon" className="w-8 h-8 text-digi" onClick={() => setDeleting(c)} aria-label="حذف">
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent dir="rtl" className="max-w-lg">
          <DialogHeader>
            <DialogTitle>ایجاد کد تخفیف</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>کد تخفیف *</Label>
              <Input
                dir="ltr"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
                placeholder="FESTIVAL20"
                className="text-center font-mono"
              />
            </div>
            <div className="space-y-1.5">
              <Label>عنوان *</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="۲۰٪ تخفیف جشنواره"
              />
            </div>
            <div className="space-y-1.5">
              <Label>نوع تخفیف</Label>
              <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v as "percent" | "amount" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="percent">درصدی (٪)</SelectItem>
                  <SelectItem value="amount">مبلغ ثابت (تومان)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{form.type === "percent" ? "درصد تخفیف *" : "مبلغ تخفیف (تومان) *"}</Label>
              <Input
                dir="ltr" inputMode="numeric"
                value={form.value}
                onChange={(e) => setForm((f) => ({ ...f, value: e.target.value.replace(/\D/g, "") }))}
                placeholder={form.type === "percent" ? "20" : "500000"}
                className="text-center"
              />
            </div>
            <div className="space-y-1.5">
              <Label>حداقل مبلغ سبد (تومان)</Label>
              <Input
                dir="ltr" inputMode="numeric"
                value={form.minAmount}
                onChange={(e) => setForm((f) => ({ ...f, minAmount: e.target.value.replace(/\D/g, "") }))}
                placeholder="0"
                className="text-center"
              />
            </div>
            <div className="space-y-1.5">
              <Label>سقف تخفیف (تومان)</Label>
              <Input
                dir="ltr" inputMode="numeric"
                value={form.maxDiscount}
                onChange={(e) => setForm((f) => ({ ...f, maxDiscount: e.target.value.replace(/\D/g, "") }))}
                placeholder="0 = بدون سقف"
                className="text-center"
                disabled={form.type === "amount"}
              />
            </div>
            <div className="space-y-1.5">
              <Label>محدودیت استفاده</Label>
              <Input
                dir="ltr" inputMode="numeric"
                value={form.usageLimit}
                onChange={(e) => setForm((f) => ({ ...f, usageLimit: e.target.value.replace(/\D/g, "") }))}
                placeholder="0 = نامحدود"
                className="text-center"
              />
            </div>
            <div className="space-y-1.5">
              <Label>تاریخ انقضا</Label>
              <Input
                type="date"
                value={form.expiresAt}
                onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                className="text-center"
              />
            </div>
            <div className="col-span-2 flex items-center justify-between rounded-lg border border-border px-3 py-2.5">
              <div>
                <Label className="text-xs">کد فعال باشد</Label>
                <p className="text-[10px] text-muted-foreground mt-0.5">کدهای غیرفعال در فروشگاه قابل استفاده نیستند</p>
              </div>
              <Switch checked={form.active} onCheckedChange={(v) => setForm((f) => ({ ...f, active: v }))} />
            </div>
          </div>
          <div className="flex items-center gap-2 mt-1">
            <Button onClick={createCoupon} disabled={saving} className="gap-1.5">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              ایجاد کد
            </Button>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>انصراف</Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف کد تخفیف</AlertDialogTitle>
            <AlertDialogDescription>
              کد <b dir="ltr" className="font-mono">{deleting?.code}</b> و سابقه استفاده آن حذف خواهد شد. این عمل قابل بازگشت نیست.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 justify-start">
            <AlertDialogAction onClick={handleDelete} className="bg-digi hover:bg-digi-dark">حذف شود</AlertDialogAction>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
