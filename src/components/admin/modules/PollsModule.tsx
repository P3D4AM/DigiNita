"use client";

import { useCallback, useEffect, useState } from "react";
import { BarChart3, Loader2, Plus, Trash2, Vote, X } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatDate } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  EmptyState, KpiCard, ModuleHeader, SectionCard, TableSkeleton,
} from "@/components/admin/shared";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface PollOption {
  id: string;
  text: string;
  votes: number;
  pct: number;
}

interface PollRow {
  id: string;
  productId: string | null;
  productTitle: string | null;
  question: string;
  options: PollOption[];
  totalVotes: number;
  active: boolean;
  createdAt: string;
}

interface ProductRef {
  id: string;
  title: string;
}

/** Polls module — create polls, view results, toggle active, delete */
export function PollsModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [stats, setStats] = useState<{ totalPolls: number; activePolls: number; totalVotes: number; avgVotes: number } | null>(null);
  const [polls, setPolls] = useState<PollRow[]>([]);
  const [products, setProducts] = useState<ProductRef[]>([]);
  const [loading, setLoading] = useState(true);

  // create dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [productId, setProductId] = useState("none");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<PollRow | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)(`/api/admin/polls`);
      setStats(d.stats);
      setPolls(d.polls);
      setProducts(d.products);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  async function createPoll() {
    if (!user) return;
    const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
    if (question.trim().length < 5) {
      toast.error("متن سؤال حداقل ۵ کاراکتر باشد");
      return;
    }
    if (cleanOptions.length < 2) {
      toast.error("حداقل ۲ گزینه معتبر وارد کنید");
      return;
    }
    setSaving(true);
    try {
      await adminFetch(user)(`/api/admin/polls`, {
        method: "POST",
        body: JSON.stringify({
          question: question.trim(),
          options: cleanOptions,
          productId: productId !== "none" ? productId : undefined,
        }),
      });
      toast.success("نظرسنجی ایجاد شد");
      setCreateOpen(false);
      setQuestion("");
      setOptions(["", ""]);
      setProductId("none");
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function togglePoll(p: PollRow) {
    if (!user) return;
    try {
      await adminFetch(user)(`/api/admin/polls`, {
        method: "PATCH",
        body: JSON.stringify({ id: p.id, active: !p.active }),
      });
      toast.success(p.active ? "نظرسنجی غیرفعال شد" : "نظرسنجی فعال شد");
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  async function handleDelete() {
    if (!user || !deleting) return;
    try {
      await adminFetch(user)(`/api/admin/polls?id=${deleting.id}`, { method: "DELETE" });
      toast.success("نظرسنجی حذف شد");
      setDeleting(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="مدیریت نظرسنجی‌ها"
        description="نظرسنجی‌های صفحه محصول — ایجاد، مشاهده نتایج و فعال‌سازی"
        action={
          <Button className="digi-gradient text-white hover:opacity-90" onClick={() => setCreateOpen(true)}>
            <Plus className="w-4 h-4" /> نظرسنجی جدید
          </Button>
        }
      />

      {loading && !stats ? (
        <TableSkeleton rows={2} cols={4} />
      ) : stats ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <KpiCard title="کل نظرسنجی‌ها" value={fa(stats.totalPolls)} icon={Vote} tone="digi" />
          <KpiCard title="نظرسنجی فعال" value={fa(stats.activePolls)} icon={BarChart3} tone="green" />
          <KpiCard title="مجموع آرا" value={fa(stats.totalVotes)} icon={Plus} tone="violet" hint="کل رأی‌های ثبت‌شده" />
          <KpiCard title="میانگین آرا" value={fa(stats.avgVotes)} icon={BarChart3} tone="amber" hint="به ازای هر نظرسنجی" />
        </div>
      ) : null}

      {loading && polls.length === 0 ? (
        <TableSkeleton rows={3} cols={3} />
      ) : polls.length === 0 ? (
        <SectionCard title="نظرسنجی‌ها">
          <EmptyState text="هنوز نظرسنجی‌ای ایجاد نشده است" />
        </SectionCard>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {polls.map((p) => {
            const maxPct = Math.max(...p.options.map((o) => o.pct), 1);
            return (
              <SectionCard
                key={p.id}
                title={p.question}
                action={
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => togglePoll(p)}
                      className={cn(
                        "relative w-11 h-6 rounded-full transition-colors",
                        p.active ? "bg-emerald-500" : "bg-muted-foreground/30"
                      )}
                      title={p.active ? "غیرفعال کردن" : "فعال کردن"}
                    >
                      <span
                        className={cn(
                          "absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all",
                          p.active ? "right-0.5" : "right-[22px]"
                        )}
                      />
                    </button>
                    <button
                      onClick={() => setDeleting(p)}
                      className="w-8 h-8 rounded-lg grid place-items-center bg-digi/10 text-digi hover:bg-digi/20 transition-colors"
                      title="حذف"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                }
              >
                <div className="space-y-2.5">
                  {p.options.map((o) => (
                    <div key={o.id}>
                      <div className="flex items-center justify-between gap-2 text-xs mb-1">
                        <span className={cn("font-bold truncate", o.pct === maxPct && p.totalVotes > 0 ? "text-emerald-600 dark:text-emerald-400" : "")}>
                          {o.text}
                          {o.pct === maxPct && p.totalVotes > 0 && <span className="ms-1 text-[10px]">(برنده)</span>}
                        </span>
                        <span className="tnum text-muted-foreground shrink-0">{fa(o.pct)}٪ · {fa(o.votes)} رأی</span>
                      </div>
                      <div className="h-2.5 rounded-full bg-secondary overflow-hidden">
                        <div
                          className={cn("h-full rounded-full transition-all", o.pct === maxPct && p.totalVotes > 0 ? "digi-gradient" : "bg-muted-foreground/40")}
                          style={{ width: `${Math.max(2, o.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                  <div className="flex items-center justify-between pt-1 text-[10px] text-muted-foreground">
                    <span>{p.productTitle ? `محصول: ${p.productTitle}` : "نظرسنجی عمومی"}</span>
                    <span>{fa(p.totalVotes)} رأی · {formatDate(p.createdAt)}</span>
                  </div>
                </div>
              </SectionCard>
            );
          })}
        </div>
      )}

      {/* ===== create dialog ===== */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !saving && setCreateOpen(false)} />
          <div className="relative bg-card rounded-2xl border border-border w-full max-w-md p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto custom-scroll">
            <h3 className="font-bold flex items-center gap-2">
              <Vote className="w-4.5 h-4.5 text-digi" />
              ایجاد نظرسنجی جدید
            </h3>

            <div>
              <Label className="text-xs mb-1.5">متن سؤال</Label>
              <Input
                value={question}
                onChange={(e) => setQuestion(e.target.value.slice(0, 120))}
                placeholder="مثلاً: کدام رنگ این محصول را می‌پسندید؟"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs">گزینه‌ها (۲ تا ۶ گزینه)</Label>
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-secondary grid place-items-center text-[10px] font-bold text-muted-foreground shrink-0">
                    {fa(i + 1)}
                  </span>
                  <Input
                    value={o}
                    onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value.slice(0, 60) : x)))}
                    placeholder={`گزینه ${fa(i + 1)}`}
                    className="h-9 text-xs"
                  />
                  {options.length > 2 && (
                    <button
                      onClick={() => setOptions(options.filter((_, j) => j !== i))}
                      className="w-7 h-7 rounded-md grid place-items-center text-muted-foreground hover:text-digi hover:bg-digi/10 transition-colors shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {options.length < 6 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs w-full"
                  onClick={() => setOptions([...options, ""])}
                >
                  <Plus className="w-3.5 h-3.5" /> افزودن گزینه
                </Button>
              )}
            </div>

            <div>
              <Label className="text-xs mb-1.5">محصول مرتبط (اختیاری)</Label>
              <Select value={productId} onValueChange={setProductId}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="انتخاب محصول" />
                </SelectTrigger>
                <SelectContent className="max-h-64">
                  <SelectItem value="none" className="text-xs">— نظرسنجی عمومی —</SelectItem>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id} className="text-xs">
                      {p.title.length > 40 ? p.title.slice(0, 40) + "…" : p.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground mt-1.5 leading-4">
                نظرسنجی‌های مرتبط با محصول در تب «نظرسنجی» صفحه همان محصول نمایش داده می‌شوند.
              </p>
            </div>

            <div className="flex gap-2.5">
              <Button variant="outline" className="flex-1" onClick={() => setCreateOpen(false)} disabled={saving}>
                انصراف
              </Button>
              <Button
                className="flex-1 digi-gradient text-white hover:opacity-90"
                disabled={saving || question.trim().length < 5 || options.filter((o) => o.trim()).length < 2}
                onClick={createPoll}
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : "ایجاد نظرسنجی"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===== delete confirm ===== */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف نظرسنجی</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف «{deleting?.question}» مطمئن هستید؟ همه {fa(deleting?.totalVotes || 0)} رأی ثبت‌شده نیز حذف می‌شود و این عمل قابل بازگشت نیست.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2">
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-digi text-white hover:bg-digi/90">
              حذف شود
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
