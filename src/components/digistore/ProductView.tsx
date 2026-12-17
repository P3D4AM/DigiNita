"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  BadgeCheck, Check, Clock, Heart, MessageCircle, MessageCircleQuestion, Minus, Package, Play, Plus,
  RotateCcw, Share2, ShieldCheck, ShoppingCart, Star, Store, ThumbsUp, Truck, Vote, X, Zap,
} from "lucide-react";
import { useApp, useAuth, useWishlist } from "@/store/useApp";
import { useCart } from "@/store/useCart";
import { useGamify } from "@/store/useGamify";
import { formatPrice, timeAgo } from "@/lib/persian";
import type { CommentItem, PollItem, Product, ProductColor, QuestionItem } from "@/lib/types";
import { ProductCarousel } from "./AmazingOffers";
import { PollSection } from "./PollSection";
import { SellerChatDialog } from "./ChatView";
import { VideoPlayer } from "./VideoPlayer";
import { parseVideoUrl } from "@/lib/video";
import { ImageLightbox } from "./ImageLightbox";
import { Camera, ImageIcon } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { authFetch } from "@/lib/apiClient";
import { toast } from "@/hooks/use-toast";
import { sanitizeHtml } from "@/lib/sanitize";

interface ProductData {
  product: Product & { category: { id: string; title: string; slug: string; parentId?: string | null } };
  comments: CommentItem[];
  questions: QuestionItem[];
  similar: Product[];
  polls?: PollItem[];
}

function Stars({ rating, size = 4 }: { rating: number; size?: number }) {
  return (
    <div className="flex items-center gap-0.5" dir="ltr">
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            `w-${size} h-${size}`,
            i <= Math.round(rating) ? "fill-amber-rating text-amber-rating" : "text-border"
          )}
        />
      ))}
    </div>
  );
}

function Gallery({
  images,
  title,
  videoUrl,
  onOpenLightbox,
}: {
  images: string[];
  title: string;
  videoUrl?: string | null;
  onOpenLightbox: (index: number) => void;
}) {
  const [active, setActive] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const touchX = useRef<number | null>(null);
  const touchY = useRef<number | null>(null);
  const list = images.length ? images : ["/placeholder.svg"];
  const video = parseVideoUrl(videoUrl);
  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative w-full aspect-square rounded-xl overflow-hidden bg-secondary/50 border border-border/50 cursor-zoom-in"
        onClick={() => { if (!showVideo) onOpenLightbox(active); }}
        onTouchStart={(e) => { touchX.current = e.touches[0].clientX; touchY.current = e.touches[0].clientY; }}
        onTouchEnd={(e) => {
          if (touchX.current == null || showVideo) return;
          const dx = e.changedTouches[0].clientX - touchX.current;
          const dy = e.changedTouches[0].clientY - (touchY.current ?? 0);
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            /* کشیدن دست روی عکس به چپ/راست → عکس بعدی/قبلی */
            setActive((i) => (dx < 0 ? Math.min(list.length - 1, i + 1) : Math.max(0, i - 1)));
          }
          touchX.current = null;
        }}
      >
        {showVideo && video ? (
          <div className="absolute inset-0 bg-black grid place-items-center" onClick={(e) => e.stopPropagation()}>
            {video.kind === "file" ? (
              <VideoPlayer src={video.src} kind={video.kind} poster={list[0]} className="w-full h-full object-contain" />
            ) : (
              <div className="w-full aspect-video max-h-full">
                <VideoPlayer src={video.src} kind={video.kind} className="w-full h-full" />
              </div>
            )}
          </div>
        ) : (
          <Image
            src={list[active]}
            alt={title}
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 450px"
            className="object-contain p-6"
            unoptimized
          />
        )}
        {!showVideo && (
          <span className="absolute top-2 left-2 bg-black/45 text-white backdrop-blur-sm rounded-full p-1.5 pointer-events-none" aria-hidden>
            <ImageIcon className="w-4 h-4" />
          </span>
        )}
      </div>
      {(list.length > 1 || video) && (
        <div className="flex items-center gap-2 justify-center flex-wrap">
          {video && (
            <button
              onClick={() => setShowVideo(true)}
              className={cn(
                "relative w-16 h-16 rounded-lg overflow-hidden border-2 transition-colors bg-black",
                showVideo ? "border-digi" : "border-transparent hover:border-border"
              )}
              aria-label="ویدیوی محصول"
              title="ویدیوی محصول"
            >
              <Image src={list[0]} alt="" fill sizes="64px" className="object-contain p-1 opacity-50" unoptimized />
              <span className="absolute inset-0 grid place-items-center">
                <span className="w-7 h-7 rounded-full digi-gradient text-white grid place-items-center shadow-lg">
                  <Play className="w-3.5 h-3.5 fill-white ms-0.5" />
                </span>
              </span>
            </button>
          )}
          {list.map((img, i) => (
            <button
              key={i}
              onClick={() => { setActive(i); setShowVideo(false); }}
              className={cn(
                "relative w-16 h-16 rounded-lg overflow-hidden border-2 transition-colors bg-secondary/50",
                !showVideo && i === active ? "border-digi" : "border-transparent hover:border-border"
              )}
              aria-label={`تصویر ${i + 1}`}
            >
              <Image src={img} alt="" fill sizes="64px" className="object-contain p-1" unoptimized />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ProductView({ productId }: { productId: string }) {
  const navigate = useApp((s) => s.navigate);
  const setCartOpen = useApp((s) => s.setCartOpen);
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const wishlist = useWishlist();
  const addToCart = useCart((s) => s.addToCart);
  const [data, setData] = useState<ProductData | null>(null);
  const [color, setColor] = useState<ProductColor | null>(null);
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState<"desc" | "specs" | "comments" | "qa" | "polls">("desc");
  const [commentForm, setCommentForm] = useState({ rating: 5, title: "", body: "", positive: "", negative: "" });
  const [commentPhotos, setCommentPhotos] = useState<string[]>([]);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [purchased, setPurchased] = useState<boolean | null>(null);
  const [lightbox, setLightbox] = useState<{ open: boolean; images: string[]; index: number }>({ open: false, images: [], index: 0 });
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = useState(false);
  const [newComment, setNewComment] = useState<CommentItem | null>(null);
  const [questionBody, setQuestionBody] = useState("");
  const [questionSubmitting, setQuestionSubmitting] = useState(false);
  const [newQuestion, setNewQuestion] = useState<QuestionItem | null>(null);
  /* چت با فروشنده */
  const [chatOpen, setChatOpen] = useState(false);
  const track = useGamify((s) => s.track);
  const notifyGamify = useGamify((s) => s.notifyGamify);

  useEffect(() => {
    setData(null);
    setQty(1);
    setTab("desc");
    setNewComment(null);
    setNewQuestion(null);
    setQuestionBody("");
    setColor(null);
    setCommentPhotos([]);
    setPurchased(null);
    fetch(`/api/products/${productId}`)
      .then((r) => r.json())
      .then((d) => setData(d.product ? d : null))
      .catch(() => setData(null));
  }, [productId]);

  /* آیا کاربر فعلی این کالا را خریده؟ (برای آپلود عکس دیدگاه) — هویت از JWT */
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

  /* گیمیفیکیشن: ثبت مشاهده محصول */
  useEffect(() => {
    if (data?.product?.id && user?.id) track(user.id, "product_view");
  }, [data?.product?.id, user?.id, track]);

  if (!data) {
    return (
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <Skeleton className="aspect-square rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-6 w-3/4" />
          <Skeleton className="h-4 w-1/4" />
          <Skeleton className="h-12 w-1/2" />
          <Skeleton className="h-40 w-full" />
        </div>
      </div>
    );
  }

  const { product, comments: commentList, questions: questionList, similar, polls = [] } = data;
  const allComments = newComment ? [newComment, ...commentList] : commentList;
  const allQuestions = newQuestion ? [newQuestion, ...questionList] : questionList;
  const liked = wishlist.ids.includes(product.id);
  const inStock = product.stock > 0;

  const ratingDist = [5, 4, 3, 2, 1].map((star) => {
    const count = allComments.filter((c) => c.rating === star).length;
    return { star, count, pct: allComments.length ? (count / allComments.length) * 100 : 0 };
  });
  const recommendPct = allComments.length
    ? Math.round((allComments.filter((c) => c.recommends).length / allComments.length) * 100)
    : 0;

  const submitQuestion = async () => {
    if (!user) { setAuthOpen(true); return; }
    if (questionBody.trim().length < 10) {
      toast({ title: "پرسش باید حداقل ۱۰ کاراکتر باشد", variant: "destructive" });
      return;
    }
    setQuestionSubmitting(true);
    try {
      const res = await authFetch("/api/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId: product.id, body: questionBody }),
      });
      const d = await res.json();
      if (d.question) {
        setNewQuestion(d.question);
        setQuestionBody("");
        notifyGamify(d.gamify);
        toast({ title: "پرسش شما ثبت شد", description: "پس از بررسی توسط کارشناسان، پاسخ در همین صفحه منتشر می‌شود" });
      } else {
        toast({ title: d.error || "خطا در ثبت پرسش", variant: "destructive" });
      }
    } catch {
      toast({ title: "خطا در ارتباط با سرور", variant: "destructive" });
    } finally {
      setQuestionSubmitting(false);
    }
  };

  const handleAdd = () => {
    if (product.sellerId && product.sellerActive === false) {
      toast({ title: "این فروشنده موقتاً غیرفعال است", description: "امکان ثبت سفارش برای کالای این فروشنده وجود ندارد.", variant: "destructive" });
      return;
    }
    const ok = addToCart(
      {
        productId: product.id,
        title: product.title,
        image: product.images[0] || "",
        brand: product.brand,
        price: product.price,
        discount: product.discount,
        color: color || undefined,
        stock: product.stock,
        sellerId: product.sellerId || null,
        sellerName: product.sellerName || null,
        preparationDays: product.preparationDays || 0,
      },
      qty
    );
    if (ok) {
      setCartOpen(true);
      if (user?.id) track(user.id, "add_to_cart");
    }
    else toast({ title: "حداکثر موجودی به سبد اضافه شده است", variant: "destructive" });
  };

  const uploadPhotos = async (files: FileList | null) => {
    if (!user) { setAuthOpen(true); return; }
    if (!files || files.length === 0) return;
    if (purchased === false) {
      toast({ title: "عکس فقط برای خریداران این کالا", description: "ابتدا کالا را خریداری کنید تا بتوانید عکس واقعی از آن بگذارید", variant: "destructive" });
      return;
    }
    const room = 4 - commentPhotos.length;
    if (room <= 0) {
      toast({ title: "حداکثر ۴ عکس برای هر دیدگاه", variant: "destructive" });
      return;
    }
    setPhotoUploading(true);
    try {
      const list = Array.from(files).slice(0, room);
      for (const f of list) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("productId", product.id);
        // ⚠️ امنیت: احراز هویت با JWT Bearer — هویت از توکن سمت سرور خوانده می‌شود
        const res = await authFetch("/api/reviews/upload", { method: "POST", body: fd });
        const d = await res.json();
        if (d.url) {
          setCommentPhotos((prev) => (prev.length >= 4 ? prev : [...prev, d.url]));
        } else {
          toast({ title: d.error || "خطا در آپلود عکس", variant: "destructive" });
        }
      }
    } catch {
      toast({ title: "خطا در ارتباط با سرور", variant: "destructive" });
    } finally {
      setPhotoUploading(false);
      if (photoInputRef.current) photoInputRef.current.value = "";
    }
  };

  const submitComment = async () => {
    if (!user) { setAuthOpen(true); return; }
    if (!commentForm.body.trim()) {
      toast({ title: "متن دیدگاه را وارد کنید", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      // ⚠️ امنیت: احراز هویت با JWT Bearer — userId از توکن سمت سرور خوانده می‌شود
      const res = await authFetch("/api/comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: product.id,
          rating: commentForm.rating,
          title: commentForm.title,
          body: commentForm.body,
          positives: commentForm.positive ? commentForm.positive.split("،").map((s) => s.trim()).filter(Boolean) : [],
          negatives: commentForm.negative ? commentForm.negative.split("،").map((s) => s.trim()).filter(Boolean) : [],
          recommends: commentForm.rating >= 4,
          images: commentPhotos,
        }),
      });
      const d = await res.json();
      if (d.comment) {
        setNewComment(d.comment);
        setCommentForm({ rating: 5, title: "", body: "", positive: "", negative: "" });
        setCommentPhotos([]);
        notifyGamify(d.gamify);
        const g = d.gamify || {};
        toast({
          title: "دیدگاه شما ثبت شد — پاداش گرفتید! ✨",
          description: g.photoPoints
            ? `+۵۰ امتیاز برای دیدگاه و +${formatPrice(g.photoPoints)} امتیاز جداگانه برای ${formatPrice(g.photoCount)} عکس شما`
            : "+۵۰ امتیاز باشگاه مشتریان و +۳۰ XP به حساب شما اضافه شد",
        });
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
    <div>
      {/* بردکرامب سراسری — Breadcrumbs در page.tsx رندر می‌شود */}

      <div className="bg-card rounded-xl p-4 sm:p-6 mb-5">
        <div className="grid grid-cols-1 lg:grid-cols-[420px_1fr] gap-8">
          {/* gallery */}
          <Gallery images={product.images} title={product.title} videoUrl={product.videoUrl} onOpenLightbox={(i) => setLightbox({ open: true, images: product.images, index: i })} />

          {/* info */}
          <div className="flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <button
                  onClick={() => navigate({ type: "search", q: product.brand })}
                  className="text-xs text-digi font-medium mb-1.5 hover:underline"
                >
                  {product.brand}
                </button>
                <h1 className="text-base sm:text-xl font-bold text-foreground leading-7">{product.title}</h1>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={() => wishlist.toggle(product.id)}
                  className="p-2 rounded-lg border border-border hover:border-digi/50 transition-colors"
                  aria-label="علاقه‌مندی"
                >
                  <Heart className={cn("w-4.5 h-4.5 text-muted-foreground", liked && "fill-digi text-digi")} />
                </button>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(window.location.href).catch(() => {});
                    toast({ title: "لینک کپی شد" });
                  }}
                  className="p-2 rounded-lg border border-border hover:border-digi/50 transition-colors"
                  aria-label="اشتراک‌گذاری"
                >
                  <Share2 className="w-4.5 h-4.5 text-muted-foreground" />
                </button>
              </div>
            </div>

            {/* rating + sold */}
            <div className="flex items-center gap-4 mt-3 text-xs text-muted-foreground flex-wrap">
              {product.rating > 0 && (
                <span className="flex items-center gap-1">
                  <Stars rating={product.rating} />
                  <span className="font-medium text-foreground">{formatPrice(product.rating)}</span>
                  <span>({formatPrice(product.reviewCount)} دیدگاه)</span>
                </span>
              )}
              {product.sold > 0 && (
                <span className="flex items-center gap-1">
                  <Package className="w-3.5 h-3.5" />
                  {formatPrice(product.sold)} فروش موفق
                </span>
              )}
            </div>

            {/* ویژگی‌های کلیدی — از پنل ادمین قابل مدیریت */}
            {product.keyFeatures?.length ? (
              <ul className="my-4 space-y-2">
                {product.keyFeatures.slice(0, 6).map((f, i) => (
                  <li key={i} className="flex items-start gap-2 text-[13px] leading-6 text-foreground/85">
                    <Check className="w-4 h-4 text-digi mt-1 shrink-0" />
                    {f}
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="my-5 border-t border-border/60" />

            {/* colors */}
            {product.colors?.length > 0 && (
              <div className="mb-5">
                <p className="text-sm font-medium text-foreground mb-2.5">
                  رنگ: <span className="text-muted-foreground font-normal">{color?.name || "انتخاب کنید"}</span>
                </p>
                <div className="flex items-center gap-2.5 flex-wrap">
                  {product.colors.map((c) => (
                    <button
                      key={c.name}
                      onClick={() => setColor(c)}
                      className={cn(
                        "flex items-center gap-2 border rounded-lg px-3 py-1.5 text-xs transition-all",
                        color?.name === c.name
                          ? "border-digi bg-digi/5 font-medium"
                          : "border-border hover:border-digi/40"
                      )}
                      aria-label={`رنگ ${c.name}`}
                    >
                      <span
                        className="w-4 h-4 rounded-full border border-black/10 shadow-inner"
                        style={{ backgroundColor: c.hex }}
                      />
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* seller box */}
            <div className="rounded-xl border border-border p-4 bg-secondary/30">
              <div className="flex items-center gap-2 mb-2 text-xs text-muted-foreground flex-wrap">
                <ShieldCheck className="w-4 h-4 text-success" />
                فروشنده و گارانتی:
                <span className="text-foreground font-medium">{product.sellerName || "دیجی‌استور"}</span>
                <BadgeCheck className="w-4 h-4 text-digi" />
                <span className="text-success">عملکرد عالی</span>
              </div>
              {product.sellerIsMarketplace && (
                <div className="flex items-center gap-2 mb-3 rounded-lg bg-digi/[0.06] border border-digi/15 px-3 py-2">
                  <Store className="w-4 h-4 text-digi shrink-0" />
                  <p className="text-[10px] leading-5 text-muted-foreground flex-1">
                    این کالا توسط فروشنده دیگر ارسال می‌شود؛ پرداخت و ضمانت با دیجی‌استور است.
                  </p>
                  <span className="text-[10px] font-bold text-digi shrink-0">فروشنده دیگر</span>
                </div>
              )}
              {/* هشدار فروشنده غیرفعال */}
              {product.sellerId && product.sellerActive === false && (
                <div className="flex items-center gap-2 mb-3 rounded-lg bg-amber-500/[0.08] border border-amber-500/25 px-3 py-2">
                  <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                  <p className="text-[10px] leading-5 text-amber-600 dark:text-amber-400 flex-1">
                    این فروشنده موقتاً غیرفعال است؛ امکان ثبت سفارش برای این کالا وجود ندارد.
                  </p>
                </div>
              )}
              {/* دکمه گفتگو با فروشنده (چت زنده) */}
              {product.sellerId && (
                <button
                  onClick={() => {
                    if (!user) { setAuthOpen(true); return; }
                    setChatOpen(true);
                  }}
                  className="w-full flex items-center justify-center gap-1.5 mb-3 rounded-lg border border-digi/25 bg-digi/5 hover:bg-digi/10 text-digi text-xs font-bold py-2.5 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  گفتگو با فروشنده
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                </button>
              )}
              {/* تخمین زمان ارسال (ماژول زمان ارسال محصول) */}
              <div className="flex items-center gap-2 mb-3 rounded-lg bg-blue-500/[0.06] border border-blue-500/15 px-3 py-2">
                <Clock className="w-4 h-4 text-blue-500 shrink-0" />
                <p className="text-[10px] leading-5 text-muted-foreground flex-1">
                  {product.preparationDays && product.preparationDays > 0
                    ? `آماده‌سازی ${formatPrice(product.preparationDays)} روز کاری + ارسال ۲ تا ۴ روز کاری`
                    : "آماده‌سازی و ارسال از انبار دیجی‌استور — ۲ تا ۴ روز کاری"}
                </p>
              </div>
              {product.stock > 0 && product.stock <= 5 && (
                <p className="flex items-center gap-1.5 text-xs text-digi font-medium mb-3">
                  <Zap className="w-3.5 h-3.5 fill-digi" />
                  تنها {formatPrice(product.stock)} عدد در انبار باقی مانده!
                </p>
              )}
              {product.freeShipping && (
                <p className="flex items-center gap-1.5 text-xs text-success mb-3">
                  <Truck className="w-3.5 h-3.5" />
                  ارسال رایگان برای این کالا
                </p>
              )}

              {/* price */}
              <div className="flex items-end justify-between gap-4 flex-wrap">
                <div className="flex flex-col items-end gap-1">
                  {product.discount > 0 && (
                    <div className="flex items-center gap-2">
                      <span className="bg-digi text-white text-[11px] font-bold rounded-full px-2 py-0.5">
                        ٪{formatPrice(product.discount)}
                      </span>
                      <span className="text-xs text-muted-foreground line-through">
                        {formatPrice(product.price)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-extrabold text-foreground tnum">
                      {formatPrice(product.finalPrice)}
                    </span>
                    <span className="text-xs text-muted-foreground">تومان</span>
                  </div>
                </div>

                {inStock ? (
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1 border border-border rounded-lg h-10 px-1 bg-background">
                      <button
                        onClick={() => setQty((q) => Math.min(q + 1, Math.min(product.stock, 5)))}
                        className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-secondary"
                        aria-label="افزایش"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <span className="w-6 text-center text-sm font-bold tnum">{formatPrice(qty)}</span>
                      <button
                        onClick={() => setQty((q) => Math.max(1, q - 1))}
                        className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-secondary"
                        aria-label="کاهش"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                    </div>
                    <Button
                      onClick={handleAdd}
                      className="h-10 px-6 digi-gradient hover:opacity-90 text-white font-bold"
                    >
                      <ShoppingCart className="w-4 h-4 ml-1" />
                      افزودن به سبد
                    </Button>
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground font-medium flex items-center gap-2">
                    <X className="w-4 h-4 text-digi" />
                    این کالا موجود نیست
                  </div>
                )}
              </div>
            </div>

            {/* services — گارانتی از پنل ادمین قابل ویرایش است */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-5">
              {[
                { icon: ShieldCheck, t: product.warranty || "۱۸ ماه گارانتی" },
                { icon: RotateCcw, t: "۷ روز مرجوعی" },
                { icon: BadgeCheck, t: "اصل بودن کالا" },
                { icon: Truck, t: "ارسال سریع" },
              ].map((s, i) => (
                <div key={i} className="flex items-center gap-2 text-[11px] text-muted-foreground bg-secondary/40 rounded-lg px-3 py-2.5">
                  <s.icon className="w-4 h-4 text-digi shrink-0" />
                  {s.t}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* tabs */}
      <div className="bg-card rounded-xl mb-5 overflow-hidden">
        <div className="flex items-center border-b border-border overflow-x-auto no-scrollbar">
          {[
            { id: "desc", label: "نقد و بررسی" },
            { id: "specs", label: "مشخصات" },
            { id: "comments", label: `دیدگاه‌ها (${formatPrice(allComments.length)})` },
            { id: "qa", label: `پرسش و پاسخ (${formatPrice(allQuestions.length)})` },
            { id: "polls", label: `نظرسنجی (${formatPrice(polls.length)})` },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={cn(
                "shrink-0 px-5 py-3.5 text-sm transition-colors border-b-2",
                tab === t.id
                  ? "border-digi text-digi font-bold"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-6">
          {tab === "desc" && (
            <div className="text-foreground/85 leading-7 text-sm">
              <h3 className="font-bold text-foreground mb-3">{product.title}</h3>
              {/* محتوای غنی (HTML از ویرایشگر پیشرفته) یا متن ساده — تشخیص خودکار */}
              {/<[a-z][\s\S]*>/i.test(product.description || "") ? (
                <div className="blog-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(product.description) }} />
              ) : (
                <p className="whitespace-pre-line">{product.description}</p>
              )}
              <p className="mt-4 text-muted-foreground text-xs leading-6">
                {product.returnPolicy ||
                  "دیجی‌استور ضمانت اصل بودن این کالا را ارائه می‌دهد. در صورت مغایرت کالا با توضیحات ارائه‌شده، طی ۷ روز امکان مرجوعی رایگان وجود دارد. ارسال سفارش‌های تهران زیر ۲۴ ساعت و سایر شهرها ۲ تا ۴ روز کاری انجام می‌شود."}
              </p>
            </div>
          )}

          {tab === "specs" && (
            product.specs?.length ? (
              <div className="divide-y divide-border/60 rounded-lg border border-border/60 overflow-hidden">
                {product.specs.map((s, i) => (
                  <div
                    key={i}
                    className={cn(
                      "grid grid-cols-3 sm:grid-cols-4 text-sm",
                      i % 2 === 0 ? "bg-secondary/30" : "bg-transparent"
                    )}
                  >
                    <div className="p-3 text-muted-foreground text-xs sm:text-sm">{s.key}</div>
                    <div className="col-span-2 sm:col-span-3 p-3 text-foreground font-medium text-xs sm:text-sm">
                      {s.value}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">مشخصاتی ثبت نشده است</p>
            )
          )}

          {tab === "comments" && (
            <div className="space-y-8">
              {/* summary */}
              <div className="grid grid-cols-1 sm:grid-cols-[240px_1fr] gap-6">
                <div className="flex flex-col items-center justify-center rounded-xl bg-secondary/40 p-5">
                  <p className="text-4xl font-extrabold text-foreground tnum">
                    {product.rating ? formatPrice(product.rating) : "—"}
                  </p>
                  <Stars rating={product.rating} size={5} />
                  <p className="text-xs text-muted-foreground mt-2">
                    از {formatPrice(allComments.length)} دیدگاه
                  </p>
                  {allComments.length > 0 && (
                    <p className="text-xs text-success mt-1 font-medium">
                      {formatPrice(recommendPct)}٪ خریداران این کالا را توصیه کرده‌اند
                    </p>
                  )}
                </div>
                <div className="flex flex-col justify-center gap-1.5">
                  {ratingDist.map((r) => (
                    <div key={r.star} className="flex items-center gap-3 text-xs">
                      <span className="w-4 text-muted-foreground tnum">{formatPrice(r.star)}</span>
                      <Star className="w-3.5 h-3.5 fill-amber-rating text-amber-rating" />
                      <div className="flex-1 h-2 rounded-full bg-secondary overflow-hidden">
                        <div
                          className="h-full rounded-full bg-amber-rating transition-all"
                          style={{ width: `${r.pct}%` }}
                        />
                      </div>
                      <span className="w-8 text-muted-foreground tnum text-left">{formatPrice(r.count)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* comment form */}
              <div className="rounded-xl border border-border p-4 sm:p-5">
                <h4 className="font-bold text-sm mb-4">دیدگاه خود را ثبت کنید</h4>
                <div className="flex items-center gap-2 mb-4">
                  <span className="text-xs text-muted-foreground">امتیاز شما:</span>
                  <div className="flex items-center gap-1" dir="ltr">
                    {[1, 2, 3, 4, 5].map((i) => (
                      <button
                        key={i}
                        onClick={() => setCommentForm((f) => ({ ...f, rating: i }))}
                        aria-label={`${i} ستاره`}
                      >
                        <Star
                          className={cn(
                            "w-6 h-6 transition-colors",
                            i <= commentForm.rating ? "fill-amber-rating text-amber-rating" : "text-border"
                          )}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <Input
                    placeholder="عنوان دیدگاه (اختیاری)"
                    value={commentForm.title}
                    onChange={(e) => setCommentForm((f) => ({ ...f, title: e.target.value }))}
                    className="text-sm"
                  />
                  <Input
                    placeholder="نقاط قوت — با «،» جدا کنید (اختیاری)"
                    value={commentForm.positive}
                    onChange={(e) => setCommentForm((f) => ({ ...f, positive: e.target.value }))}
                    className="text-sm"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <Input
                    placeholder="نقاط ضعف — با «،» جدا کنید (اختیاری)"
                    value={commentForm.negative}
                    onChange={(e) => setCommentForm((f) => ({ ...f, negative: e.target.value }))}
                    className="text-sm"
                  />
                </div>
                <Textarea
                  placeholder="تجربه خود از این کالا را بنویسید…"
                  value={commentForm.body}
                  onChange={(e) => setCommentForm((f) => ({ ...f, body: e.target.value }))}
                  rows={4}
                  className="text-sm mb-3"
                />

                {/* آپلود عکس محصول خریداری‌شده — فقط خریداران + امتیاز جداگانه */}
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
                        {commentPhotos.map((url, i) => (
                          <div key={url} className="relative w-16 h-16 rounded-lg overflow-hidden border border-border group">
                            <Image src={url} alt={`عکس ${i + 1}`} fill sizes="64px" className="object-cover" unoptimized />
                            <button
                              onClick={() => setCommentPhotos((p) => p.filter((_, j) => j !== i))}
                              className="absolute top-1 left-1 w-5 h-5 rounded-full bg-black/60 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                              aria-label="حذف عکس"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                        {commentPhotos.length < 4 && (
                          <button
                            onClick={() => photoInputRef.current?.click()}
                            disabled={photoUploading}
                            className="w-16 h-16 rounded-lg border-2 border-dashed border-border hover:border-digi/50 flex flex-col items-center justify-center gap-1 text-muted-foreground hover:text-digi transition-colors"
                          >
                            {photoUploading ? (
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

                <Button onClick={submitComment} disabled={submitting} className="text-sm">
                  {submitting ? "در حال ثبت…" : user ? "ثبت دیدگاه" : "ورود و ثبت دیدگاه"}
                </Button>
              </div>

              {/* comments list */}
              {allComments.length ? (
                <div className="space-y-4">
                  {allComments.map((c) => (
                    <article key={c.id} className="rounded-xl border border-border/70 p-4">
                      <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                        <div className="flex items-center gap-3">
                          <span className="w-9 h-9 rounded-full digi-gradient flex items-center justify-center text-white text-sm font-bold">
                            {(c.user.name || "ک").slice(0, 1)}
                          </span>
                          <div>
                            <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                              {c.user.name}
                              {c.verifiedPurchase && (
                                <span className="text-[10px] font-bold text-success bg-success/15 rounded-full px-2 py-0.5 flex items-center gap-1" title="خریدار تأییدشده این کالا">
                                  <BadgeCheck className="w-3 h-3" /> خریدار
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-muted-foreground">{timeAgo(c.createdAt)}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="flex items-center gap-1 bg-secondary rounded-full px-2.5 py-1 text-xs font-bold">
                            <Star className="w-3.5 h-3.5 fill-amber-rating text-amber-rating" />
                            {formatPrice(c.rating)}
                          </span>
                          <span className={cn("text-[11px] font-medium", c.recommends ? "text-success" : "text-digi")}>
                            {c.recommends ? "توصیه می‌کند" : "توصیه نمی‌کند"}
                          </span>
                        </div>
                      </div>
                      <h5 className="text-sm font-bold text-foreground mb-1.5">{c.title}</h5>
                      <p className="text-sm text-foreground/80 leading-6 mb-3">{c.body}</p>
                      {/* عکس‌های کاربر از کالا */}
                      {c.images && c.images.length > 0 && (
                        <div className="flex items-center gap-2 flex-wrap mb-3">
                          {c.images.map((img, i) => (
                            <button
                              key={i}
                              onClick={() => setLightbox({ open: true, images: c.images!, index: i })}
                              className="relative w-20 h-20 rounded-lg overflow-hidden border border-border hover:border-digi/60 hover:scale-105 transition-all"
                              aria-label={`عکس کاربر ${i + 1}`}
                            >
                              <Image src={img} alt={`عکس کاربر ${i + 1}`} fill sizes="80px" className="object-cover" unoptimized />
                            </button>
                          ))}
                        </div>
                      )}
                      {(c.positives?.length > 0 || c.negatives?.length > 0) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                          {c.positives?.length > 0 && (
                            <ul className="space-y-1">
                              {c.positives.map((p, i) => (
                                <li key={i} className="flex items-center gap-1.5 text-xs text-success">
                                  <Check className="w-3.5 h-3.5" /> {p}
                                </li>
                              ))}
                            </ul>
                          )}
                          {c.negatives?.length > 0 && (
                            <ul className="space-y-1">
                              {c.negatives.map((p, i) => (
                                <li key={i} className="flex items-center gap-1.5 text-xs text-digi">
                                  <X className="w-3.5 h-3.5" /> {p}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        <button
                          className="flex items-center gap-1 hover:text-digi transition-colors"
                          aria-label="فایده‌مندی دیدگاه"
                        >
                          <ThumbsUp className="w-3.5 h-3.5" />
                          {formatPrice(c.likes)} نفر مفید بود
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-8">
                  هنوز دیدگاهی ثبت نشده — اولین نفر باشید!
                </p>
              )}
            </div>
          )}

          {/* ===== Q&A tab ===== */}
          {tab === "qa" && (
            <div className="space-y-6">
              {/* header info */}
              <div className="rounded-xl bg-secondary/40 p-4 flex items-start gap-3">
                <MessageCircleQuestion className="w-5 h-5 text-digi shrink-0 mt-0.5" />
                <p className="text-xs text-foreground/80 leading-6">
                  هر پرسشی درباره این کالا دارید بپرسید؛ کارشناسان دیجی‌استور و کاربران دیگر در کوتاه‌ترین
                  زمان پاسخ می‌دهند. لطفاً از ثبت پرسش‌های повторی خودداری کنید و ابتدا پاسخ‌های موجود را بخوانید.
                </p>
              </div>

              {/* ask form */}
              <div className="rounded-xl border border-border p-4 sm:p-5">
                <h4 className="font-bold text-sm mb-3">پرسش خود را مطرح کنید</h4>
                <Textarea
                  placeholder="مثلاً: آیا این کالا برای استفاده روزمره مناسب است؟"
                  value={questionBody}
                  onChange={(e) => setQuestionBody(e.target.value)}
                  rows={3}
                  className="text-sm mb-3"
                  maxLength={500}
                />
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-[11px] text-muted-foreground">
                    {formatPrice(questionBody.length)} / ۵۰۰ کاراکتر
                  </span>
                  <Button onClick={submitQuestion} disabled={questionSubmitting} className="text-sm">
                    {questionSubmitting ? "در حال ارسال…" : user ? "ارسال پرسش" : "ورود و ارسال پرسش"}
                  </Button>
                </div>
              </div>

              {/* questions list */}
              {allQuestions.length ? (
                <div className="space-y-4">
                  {allQuestions.map((q) => (
                    <article key={q.id} className="rounded-xl border border-border/70 p-4">
                      {/* question */}
                      <div className="flex items-start gap-3">
                        <span className="w-8 h-8 rounded-full bg-digi/10 text-digi flex items-center justify-center shrink-0">
                          <MessageCircleQuestion className="w-4 h-4" />
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground leading-6">{q.body}</p>
                          <p className="text-[11px] text-muted-foreground mt-1.5">
                            {q.user.name} • {timeAgo(q.createdAt)}
                            {q.likes > 0 && (
                              <span className="ms-2 inline-flex items-center gap-1">
                                <ThumbsUp className="w-3 h-3" />
                                {formatPrice(q.likes)} مفید
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      {/* answer */}
                      {q.answer ? (
                        <div className="mt-3 me-11 rounded-xl bg-success-light dark:bg-success/10 border border-success/20 p-3.5">
                          <p className="text-[11px] font-bold text-success mb-1 flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            پاسخ دیجی‌استور
                            {q.answeredAt && (
                              <span className="font-normal text-muted-foreground">• {timeAgo(q.answeredAt)}</span>
                            )}
                          </p>
                          <p className="text-xs sm:text-[13px] text-foreground/85 leading-6">{q.answer}</p>
                        </div>
                      ) : (
                        <p className="mt-3 me-11 text-[11px] text-muted-foreground bg-secondary/50 rounded-lg px-3 py-2 inline-block">
                          در انتظار پاسخ کارشناسان…
                        </p>
                      )}
                    </article>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-8">
                  هنوز پرسشی ثبت نشده — اولین پرسش را شما بپرسید!
                </p>
              )}
            </div>
          )}
          {/* ===== polls tab ===== */}
          {tab === "polls" && (
            <div className="space-y-4">
              <div className="rounded-xl bg-secondary/40 p-4 flex items-start gap-3">
                <Vote className="w-5 h-5 text-digi shrink-0 mt-0.5" />
                <p className="text-xs text-foreground/80 leading-6">
                  نظر شما در انتخاب‌های بعدی خریداران این کالا مؤثر است. در نظرسنجی‌های زیر شرکت کنید و
                  نتایج نظر سایر کاربران را بلافاصله ببینید.
                </p>
              </div>
              <PollSection polls={polls} />
            </div>
          )}
        </div>
      </div>

      {/* similar */}
      {similar.length > 0 && (
        <ProductCarousel
          title="کالاهای مشابه"
          products={similar}
          icon={<Package className="w-5 h-5 text-digi" />}
        />
      )}

      {/* دیالوگ چت زنده با فروشنده */}
      {data?.product.sellerId && (
        <SellerChatDialog
          open={chatOpen}
          onOpenChange={setChatOpen}
          sellerId={data.product.sellerId}
          sellerName={data.product.sellerName || "فروشنده"}
          sellerLogo="🏬"
          productId={data.product.id}
          productTitle={data.product.title}
        />
      )}

      {/* لایت‌باکس تصاویر — گالری محصول و عکس‌های کاربران */}
      <ImageLightbox
        open={lightbox.open}
        images={lightbox.images}
        index={lightbox.index}
        onIndexChange={(i) => setLightbox((s) => ({ ...s, index: i }))}
        onClose={() => setLightbox((s) => ({ ...s, open: false }))}
        title={product.title}
      />
    </div>
  );
}
