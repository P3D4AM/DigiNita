"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Search, ThumbsUp, Trash2, X } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { useApp } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, timeAgo } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  EmptyState, ModuleHeader, RatingStars, TableSkeleton, Td, Th,
} from "@/components/admin/shared";
import { toast } from "sonner";

interface AdminComment {
  id: string; rating: number; title: string; body: string;
  positives: string[]; negatives: string[]; recommends: boolean; likes: number;
  images?: string[]; verifiedPurchase?: boolean;
  user: string; product: { id: string; title: string; image: string };
  createdAt: string;
}

export function CommentsModule() {
  const user = useAuth((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [comments, setComments] = useState<AdminComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [rating, setRating] = useState("all");
  const [deleting, setDeleting] = useState<AdminComment | null>(null);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebounced(search), 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const params = new URLSearchParams({ search: debounced, rating: rating === "all" ? "" : rating });
    try {
      const d = await adminFetch(user)(`/api/admin/comments?${params}`);
      setComments(d.comments);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, debounced, rating]);

  useEffect(() => { load(); }, [load, tick]);

  async function handleDelete() {
    if (!deleting || !user) return;
    try {
      await adminFetch(user)(`/api/admin/comments?id=${deleting.id}`, { method: "DELETE" });
      toast.success("نظر حذف شد و امتیاز محصول بازمحاسبه شد");
      setDeleting(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
      setDeleting(null);
    }
  }

  return (
    <div>
      <ModuleHeader title="مدیریت نظرات" description={`${fa(comments.length)} نظر ثبت‌شده توسط کاربران`} />

      {/* toolbar */}
      <div className="rounded-xl border border-border bg-card p-3.5 mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در متن نظر یا نام کاربر..."
            className="ps-9 bg-background"
          />
        </div>
        <Select value={rating} onValueChange={setRating}>
          <SelectTrigger className="w-40 bg-background"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه نظرات</SelectItem>
            <SelectItem value="good">مثبت (۴ و ۵ ستاره)</SelectItem>
            <SelectItem value="bad">منفی (۱ و ۲ ستاره)</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-5"><TableSkeleton rows={4} cols={4} /></div>
      ) : comments.length === 0 ? (
        <div className="rounded-xl border border-border bg-card"><EmptyState text="نظری یافت نشد" /></div>
      ) : (
        <div className="space-y-3">
          {comments.map((c) => (
            <article key={c.id} className="rounded-xl border border-border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {c.product.image && (
                    <button
                      onClick={() => navigate({ type: "product", productId: c.product.id })}
                      className="relative w-11 h-11 rounded-lg overflow-hidden bg-secondary shrink-0"
                      aria-label={c.product.title}
                    >
                      <Image src={c.product.image} alt={c.product.title} fill sizes="44px" className="object-cover" unoptimized />
                    </button>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold line-clamp-1 max-w-72">{c.product.title}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {c.user}{c.verifiedPurchase && (
                        <span className="ms-1.5 text-emerald-600 dark:text-emerald-400 font-bold">· خریدار</span>
                      )} — <span dir="auto">{timeAgo(c.createdAt)}</span>
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <RatingStars rating={c.rating} />
                  <Button variant="ghost" size="icon" className="w-8 h-8 text-digi" onClick={() => setDeleting(c)} aria-label="حذف نظر">
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              <div className="mt-3">
                <h4 className="text-sm font-bold mb-1">{c.title}</h4>
                <p className="text-sm text-muted-foreground leading-7 line-clamp-3">{c.body}</p>
                {c.images && c.images.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap mt-2">
                    {c.images.map((img, i) => (
                      <a key={i} href={img} target="_blank" rel="noreferrer" className="relative w-14 h-14 rounded-lg overflow-hidden border border-border hover:border-digi/60 transition-colors">
                        <Image src={img} alt={`عکس کاربر ${i + 1}`} fill sizes="56px" className="object-cover" unoptimized />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {(c.positives.length > 0 || c.negatives.length > 0 || c.recommends) && (
                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                  {c.positives.length > 0 && (
                    <span className="flex flex-wrap gap-1.5">
                      {c.positives.map((p, i) => (
                        <span key={i} className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <Check className="w-3.5 h-3.5" /> {p}
                        </span>
                      ))}
                    </span>
                  )}
                  {c.negatives.length > 0 && (
                    <span className="flex flex-wrap gap-1.5">
                      {c.negatives.map((n, i) => (
                        <span key={i} className="flex items-center gap-1 text-digi">
                          <X className="w-3.5 h-3.5" /> {n}
                        </span>
                      ))}
                    </span>
                  )}
                  <span className={`ms-auto flex items-center gap-1 font-bold ${c.recommends ? "text-emerald-600 dark:text-emerald-400" : "text-digi"}`}>
                    {c.recommends ? "خرید این محصول را توصیه می‌کند" : "خرید این محصول را توصیه نمی‌کند"}
                  </span>
                  {c.likes > 0 && (
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <ThumbsUp className="w-3.5 h-3.5" /> {fa(c.likes)}
                    </span>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف نظر</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف این نظر مطمئن هستید؟ امتیاز محصول مربوطه پس از حذف، از نو محاسبه می‌شود.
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
