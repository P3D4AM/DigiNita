"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Ban, CheckCircle2, Loader2, MessageSquare, Pencil, Search, ShieldCheck, ShoppingBag, Trash2, UserRound, Wallet,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatDate, formatPrice } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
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
import { cn } from "@/lib/utils";
import {
  EmptyState, ModuleHeader, Money, TableSkeleton, Td, Th,
} from "@/components/admin/shared";

/* ================================================================
   مدیریت کاربران — لیست + ویرایش کامل (اطلاعات/نقش/مالی/وضعیت)
   ================================================================ */

interface AdminUser {
  id: string; name: string; phone: string; email: string | null; role: string;
  blocked: boolean; walletBalance: number; loyaltyPoints: number; xp: number; spins: number;
  seller: { id: string; name: string; logo: string } | null;
  ordersCount: number; commentsCount: number; totalSpend: number; createdAt: string;
}

interface EditForm {
  name: string; phone: string; email: string; role: string; password: string;
  blocked: boolean; walletDelta: string; pointsDelta: string;
}

export function UsersModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [deleting, setDeleting] = useState<AdminUser | null>(null);

  /* ویرایش */
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [form, setForm] = useState<EditForm | null>(null);
  const [saving, setSaving] = useState(false);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebounced(search), 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/users?search=${encodeURIComponent(debounced)}`);
      setUsers(d.users);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, debounced]);

  useEffect(() => { load(); }, [load, tick]);

  async function handleDelete() {
    if (!deleting || !user) return;
    try {
      await adminFetch(user)(`/api/admin/users?id=${deleting.id}`, { method: "DELETE" });
      toast.success("کاربر حذف شد");
      setDeleting(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
      setDeleting(null);
    }
  }

  function openEdit(u: AdminUser) {
    setEditing(u);
    setForm({
      name: u.name === "بدون نام" ? "" : u.name,
      phone: u.phone,
      email: u.email || "",
      role: u.role,
      password: "",
      blocked: u.blocked,
      walletDelta: "",
      pointsDelta: "",
    });
  }

  async function saveEdit() {
    if (!form || !editing || !user) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        id: editing.id,
        name: form.name.trim() || "کاربر دیجی‌استور",
        phone: form.phone,
        email: form.email,
        role: form.role,
        blocked: form.blocked,
      };
      if (form.password.trim()) body.password = form.password.trim();
      if (form.walletDelta.trim()) body.walletDelta = Number(form.walletDelta.replace(/[^\d-]/g, ""));
      if (form.pointsDelta.trim()) body.pointsDelta = Number(form.pointsDelta.replace(/[^\d-]/g, ""));
      const d = await adminFetch(user)("/api/admin/users", {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      toast.success(d.message);
      setEditing(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <ModuleHeader title="مدیریت کاربران" description={`${fa(users.length)} حساب کاربری — ویرایش کامل، نقش، کیف پول و وضعیت`} />

      <div className="rounded-xl border border-border bg-card p-3.5 mb-4">
        <div className="relative max-w-md">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی نام، شماره موبایل یا ایمیل..."
            className="ps-9 bg-background"
          />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-5"><TableSkeleton rows={6} cols={7} /></div>
        ) : users.length === 0 ? (
          <EmptyState text="کاربری یافت نشد" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px]">
              <thead className="bg-secondary/50">
                <tr>
                  <Th className="ps-5">کاربر</Th>
                  <Th>نقش</Th>
                  <Th>کیف پول</Th>
                  <Th>امتیاز</Th>
                  <Th>سفارش‌ها</Th>
                  <Th>مجموع خرید</Th>
                  <Th>وضعیت</Th>
                  <Th className="pe-5">عملیات</Th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                    <Td className="ps-5">
                      <div className="flex items-center gap-2.5">
                        <span className={cn(
                          "w-9 h-9 rounded-full grid place-items-center font-bold text-sm shrink-0",
                          u.role === "admin" ? "bg-digi/10 text-digi" : u.blocked ? "bg-digi/10 text-digi" : "bg-secondary"
                        )}>
                          {u.role === "admin" ? <ShieldCheck className="w-4.5 h-4.5" /> : u.blocked ? <Ban className="w-4.5 h-4.5" /> : u.name.charAt(0)}
                        </span>
                        <span>
                          <span className="block text-xs font-bold">{u.name}</span>
                          <span className="block text-[11px] text-muted-foreground tabular-nums">{fa(u.phone)}</span>
                          {u.seller && (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-bold mt-0.5">
                              {u.seller.logo} فروشنده «{u.seller.name}»
                            </span>
                          )}
                        </span>
                      </div>
                    </Td>
                    <Td>
                      {u.role === "admin" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-digi/10 text-digi text-[11px] font-bold border border-digi/20">
                          <ShieldCheck className="w-3 h-3" /> مدیر
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-secondary text-[11px] font-bold border border-border">
                          <UserRound className="w-3 h-3" /> کاربر
                        </span>
                      )}
                    </Td>
                    <Td><Money value={u.walletBalance} className="text-xs" /></Td>
                    <Td className="text-xs font-bold tabular-nums">{fa(u.loyaltyPoints)}</Td>
                    <Td>
                      <span className="inline-flex items-center gap-1 text-xs font-bold tabular-nums">
                        <ShoppingBag className="w-3.5 h-3.5 text-muted-foreground" /> {fa(u.ordersCount)}
                      </span>
                    </Td>
                    <Td><Money value={u.totalSpend} className="text-xs" /></Td>
                    <Td>
                      {u.blocked ? (
                        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-digi/10 text-digi">
                          <Ban className="w-3 h-3" /> مسدود
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3 h-3" /> فعال
                        </span>
                      )}
                    </Td>
                    <Td className="pe-5">
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEdit(u)}
                          className="p-2 rounded-lg hover:bg-secondary text-muted-foreground hover:text-digi transition-colors"
                          title="ویرایش کاربر"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        {u.role !== "admin" && u.id !== user?.id && (
                          <button
                            onClick={() => setDeleting(u)}
                            className="p-2 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi transition-colors"
                            title="حذف"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===== دیالوگ ویرایش کاربر ===== */}
      <Dialog open={!!editing} onOpenChange={(v) => { if (!v) { setEditing(null); setForm(null); } }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          {editing && form && (
            <>
              <DialogHeader className="text-right sm:text-right">
                <DialogTitle className="flex items-center gap-2 text-base">
                  <Pencil className="w-4.5 h-4.5 text-digi" />
                  ویرایش «{editing.name}»
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                {/* اطلاعات پروفایل */}
                <section className="space-y-3">
                  <h4 className="text-xs font-bold text-muted-foreground">اطلاعات حساب</h4>
                  <div className="space-y-1.5">
                    <Label className="text-xs">نام و نام خانوادگی</Label>
                    <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className="h-10 text-sm" />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">شماره موبایل</Label>
                      <Input dir="ltr" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="h-10 text-sm text-left" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">ایمیل</Label>
                      <Input dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="h-10 text-sm text-left" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">نقش</Label>
                      <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })} dir="rtl">
                        <SelectTrigger className="h-10 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="user">کاربر عادی</SelectItem>
                          <SelectItem value="admin" disabled={editing.role === "admin"}>مدیر سیستم</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">رمز عبور جدید (اختیاری)</Label>
                      <Input dir="ltr" type="text" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="h-10 text-sm text-left" placeholder="— بدون تغییر —" />
                    </div>
                  </div>
                </section>

                {/* مالی */}
                <section className="space-y-3">
                  <h4 className="text-xs font-bold text-muted-foreground flex items-center gap-1.5">
                    <Wallet className="w-3.5 h-3.5" />
                    مالی (موجودی فعلی: {formatPrice(editing.walletBalance)} تومان — {fa(editing.loyaltyPoints)} امتیاز)
                  </h4>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">تغییر موجودی کیف پول (تومان)</Label>
                      <Input
                        dir="ltr"
                        value={form.walletDelta}
                        onChange={(e) => setForm({ ...form, walletDelta: e.target.value.replace(/[^\d-]/g, "") })}
                        className="h-10 text-sm text-left"
                        placeholder="مثلاً 500000 یا -200000"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">تغییر امتیاز باشگاه</Label>
                      <Input
                        dir="ltr"
                        value={form.pointsDelta}
                        onChange={(e) => setForm({ ...form, pointsDelta: e.target.value.replace(/[^\d-]/g, "") })}
                        className="h-10 text-sm text-left"
                        placeholder="مثلاً 250 یا -100"
                      />
                    </div>
                  </div>
                </section>

                {/* وضعیت */}
                <section className="space-y-3">
                  <h4 className="text-xs font-bold text-muted-foreground">وضعیت حساب</h4>
                  <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2.5">
                    <div>
                      <p className="text-xs font-bold flex items-center gap-1.5">
                        <Ban className="w-3.5 h-3.5 text-digi" />
                        مسدودسازی حساب
                      </p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        کاربر مسدودشده نمی‌تواند وارد شود (سفارش‌ها و سوابق حفظ می‌شود)
                      </p>
                    </div>
                    <Switch
                      checked={form.blocked}
                      disabled={editing.id === user?.id || editing.role === "admin"}
                      onCheckedChange={(v) => setForm({ ...form, blocked: v })}
                    />
                  </div>
                </section>

                <Button onClick={saveEdit} disabled={saving} className="w-full digi-gradient text-white hover:opacity-90 gap-1.5">
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  ذخیره تغییرات
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* حذف */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف کاربر</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف «{deleting?.name}» مطمئن هستید؟ کاربران دارای سفارش قابل حذف نیستند.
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
