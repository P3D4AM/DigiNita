"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { BadgeCheck, Camera, Plus, Star, X } from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { formatPrice } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { authFetch } from "@/lib/apiClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/hooks/use-toast";
import { useRouter } from "next/navigation";

/* ================================================================
   فرم‌های تعاملی صفحه محصول (Phase 5.2):
   • CommentForm — ثبت دیدگاه + امتیاز + عکس خریداران
   • QuestionForm — پرسش جدید
   بعد از ثبت موفق، router.refresh() محتوای سروری را تازه می‌کند.
   ================================================================ */

export function CommentForm({ productId }: { productId: string }) {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const router = useRouter();
  const [form, setForm] = useState({ rating: 5, title: "", body: "", positive: "", negative: "" });
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [purchased, setPurchased] = useState<boolean | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  /* آیا کاربر فعلی این کالا را خریده؟ (برای آپلود عکس) — هویت از JWT */
  useEffect(() => {
    if (!user?.id || !productId) return;
    authFetch("/api/orders")
      .then((r) => r.json())
      .then((d) => {
        const orders = (d.orders || []).filter((o: any) => o.status !== "cancelled");
        const bought = orders.some((o: any) =>
          (o.items || []).some((it: any) => it?.productId === productId)
        );
        setPurchased(bought);
      })
      .catch(() => setPurchased(null));
  }, [user?.id, productId]);

  const uploadPhotos = async (files: FileList | null) => {
    if (!user) { setAuthOpen(true); return; }
    if (!files || files.length === 0) return;
    if (purchased === false) {
      toast({
        title: "عکس فقط برای خریداران این کالا",
        description: "ابتدا کالا را خریداری کنید تا بتوانید عکس واقعی از آن بگذارید",
        variant: "destructive",
      });
      return;
    }
    const room = 4 - photos.length;
    if (room <= 0) {
      toast({ title: "حداکثر ۴ عکس برای هر دیدگاه", variant: "destructive" });
      return;
    }
    setUploading(true);
    try {
      const list = Array.from(files).slice(0, room);
      for (const f of list) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("productId", productId);
        const res = await authFetch("/api/reviews/upload", { method: "POST", body: fd });
        const d = await res.json();
        if (d.url) {
          setPhotos((prev) => (prev.length >= 4 ? prev : [...prev, d.url]));
        } else {
          toast({ title: d.error || "خطا در آپلود عکس", variant: "destructive" });
        }
      }
    } catch {
      toast({ title: "خطا در ارتباط با سرور", variant: "destructive" });
    } finally {
      setUploading(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const submit = async () => {
    if (!user) { setAuthOpen(true); return; }
    if (!form.body.trim()) {
      toast({ title: "متن دیدگاه را وارد کنید", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId,
          rating: form.rating,
          title: form.title,
          body: form.body,
          positives: form.positive ? form.positive.split("،").map((s) => s.trim()).filter(Boolean) : [],
          negatives: form.negative ? form.negative.split("،").map((s) => s.trim()).filter(Boolean) : [],
          recommends: form.rating >= 4,
          images: photos,
        }),
      });
      const d = await res.json();
      if (d.comment) {
        setForm({ rating: 5, title: "", body: "", positive: "", negative: "" });
        setPhotos([]);
        const g = d.gamify || {};
        toast({
          title: "دیدگاه شما ثبت شد — پاداش گرفتید! ✨",
          description: g.photoPoints
            ? `+۵۰ امتیاز برای دیدگاه و +${formatPrice(g.photoPoints)} امتیاز جداگانه برای ${formatPrice(g.photoCount)} عکس شما`
            : "+۵۰ امتیاز باشگاه مشتریان و +۳۰ XP به حساب شما اضافه شد",
        });
        /* محتوای سروری (لیست دیدگاه‌ها) تازه شود */
        router.refresh();
      } else {
        toast({ title: d.error || "خطا در ثبت دیدگاه", variant: "destructive" });
      }
    } catch {
      toast({ title: "خطا در ارتباط با سرور", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-border p-4 sm:p-5">
      <h4 className="font-bold text-sm mb-4">دیدگاه خود را ثبت کنید</h4>
      <div className="flex items-center gap-2 mb-4">
        <span className="text-xs text-muted-foreground">امتیاز شما:</span>
        <div className="flex items-center gap-1" dir="ltr">
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              onClick={() => setForm((f) => ({ ...f, rating: i }))}
              aria-label={`${i} ستاره`}
            >
              <Star
                className={cn(
                  "w-6 h-6 transition-colors",
                  i <= form.rating ? "fill-amber-rating text-amber-rating" : "text-border"
                )}
              />
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <Input
          placeholder="عنوان دیدگاه (اختیاری)"
          value={form.title}
          onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
          className="text-sm"
        />
        <Input
          placeholder="نقاط قوت — با «،» جدا کنید (اختیاری)"
          value={form.positive}
          onChange={(e) => setForm((f) => ({ ...f, positive: e.target.value }))}
          className="text-sm"
        />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <Input
          placeholder="نقاط ضعف — با «،» جدا کنید (اختیاری)"
          value={form.negative}
          onChange={(e) => setForm((f) => ({ ...f, negative: e.target.value }))}
          className="text-sm"
        />
      </div>
      <Textarea
        placeholder="تجربه خود از این کالا را بنویسید…"
        value={form.body}
        onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
        rows={4}
        className="text-sm mb-3"
      />

      {/* آپلود عکس — فقط خریداران */}
      <div className={`rounded-xl border p-3 mb-4 ${purchased ? "border-success/30 bg-success-light/60 dark:bg-success/5" : "border-border"}`}>
        <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-bold">
            <Camera className="w-4 h-4 text-digi" />
            عکس واقعی از کالای خود بگذارید
            {purchased && (
              <span className="text-[10px] font-bold text-success bg-success/15 rounded-full px-2 py-0.5 flex items-center gap-1">
                <BadgeCheck className="w-3 h-3" /> خرید شما تأیید شد
              </span>
            )}
          </div>
          <span className="text-[10px] text-muted-foreground">به‌ازای هر عکس ۲۵ امتیاز جدا از دیدگاه</span>
        </div>
        {purchased ? (
          <>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              className="hidden"
              onChange={(e) => uploadPhotos(e.target.files)}
            />
            <div className="flex items-center gap-2 flex-wrap">
              {photos.map((url, i) => (
                <div key={url} className="relative w-16 h-16 rounded-lg overflow-hidden border border-border group">
                  <Image src={url} alt={`عکس ${i + 1}`} fill sizes="64px" className="object-cover" unoptimized />
                  <button
                    onClick={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                    className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                    aria-label="حذف عکس"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
              {photos.length < 4 && (
                <button
                  onClick={() => photoInputRef.current?.click()}
                  disabled={uploading}
                  className="w-16 h-16 rounded-lg border-2 border-dashed border-border hover:border-digi/50 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-digi transition-colors"
                >
                  {uploading ? (
                    <span className="w-4 h-4 rounded-full border-2 border-digi border-t-transparent animate-spin" />
                  ) : (
                    <>
                      <Plus className="w-4 h-4" />
                      <span className="text-[9px]">افزودن عکس</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </>
        ) : (
          <p className="text-[11px] text-muted-foreground leading-5">
            ثبت عکس مخصوص خریداران این کالاست — با خرید، عکس واقعی بگذارید و برای هر عکس ۲۵ امتیاز جداگانه بگیرید.
          </p>
        )}
      </div>

      <Button onClick={submit} disabled={submitting} className="text-sm">
        {submitting ? "در حال ثبت…" : user ? "ثبت دیدگاه" : "ورود و ثبت دیدگاه"}
      </Button>
    </div>
  );
}

export function QuestionForm({ productId }: { productId: string }) {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const router = useRouter();
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (!user) { setAuthOpen(true); return; }
    if (body.trim().length < 10) {
      toast({ title: "پرسش باید حداقل ۱۰ کاراکتر باشد", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const res = await authFetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, body }),
      });
      const d = await res.json();
      if (d.question) {
        setBody("");
        toast({ title: "پرسش شما ثبت شد", description: "پس از بررسی توسط کارشناسان، پاسخ در همین صفحه منتشر می‌شود" });
        router.refresh();
      } else {
        toast({ title: d.error || "خطا در ثبت پرسش", variant: "destructive" });
      }
    } catch {
      toast({ title: "خطا در ارتباط با سرور", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-border p-4 sm:p-5">
      <h4 className="font-bold text-sm mb-3">پرسش خود را مطرح کنید</h4>
      <Textarea
        placeholder="مثلاً: آیا این کالا برای استفاده روزمره مناسب است؟"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        className="text-sm mb-3"
        maxLength={500}
      />
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="text-[11px] text-muted-foreground">
          {formatPrice(body.length)} / ۵۰۰ کاراکتر
        </span>
        <Button onClick={submit} disabled={submitting} className="text-sm">
          {submitting ? "در حال ارسال…" : user ? "ارسال پرسش" : "ورود و ارسال پرسش"}
        </Button>
      </div>
    </div>
  );
}

/** ثبت مشاهده محصول برای گیمیفیکیشن (کاربر واردشده) */
export function ProductViewTracker({ productId }: { productId: string }) {
  const user = useAuth((s) => s.user);
  const track = useGamifyTrack();
  useEffect(() => {
    if (user?.id) track(user.id, "product_view");
  }, [user?.id, productId, track]);
  return null;
}

/* اتصال کوتاه به استور گیمیفیکیشن (import دایره‌ای نشود) */
import { useGamify } from "@/store/useGamify";
function useGamifyTrack() {
  return useGamify((s) => s.track);
}
