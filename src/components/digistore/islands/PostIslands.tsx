"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Link2, Loader2, MessageSquare, Send, Share2, ThumbsUp } from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { authJson } from "@/lib/apiClient";
import { fa, formatDate } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/* ================================================================
   جزیره‌های تعاملی صفحه نوشته (Phase 5.2):
   • PostProgress — نوار پیشرفت مطالعه
   • PostShare — کپی لینک / اشتراک تلگرام
   • PostCommentForm — فرم نظر (لیست نظرات سمت سرور رندر می‌شود)
   ================================================================ */

export function PostProgress({ postId }: { postId: string }) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      setProgress(max > 0 ? Math.min(100, (h.scrollTop / max) * 100) : 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [postId]);
  return (
    <div className="fixed top-0 inset-x-0 z-50 h-1 bg-transparent" aria-hidden>
      <div className="h-full bg-digi transition-[width] duration-150" style={{ width: `${progress}%` }} />
    </div>
  );
}

export function PostShare({ title }: { title: string }) {
  const shareUrl = typeof window !== "undefined" ? window.location.href : "";
  return (
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          navigator.clipboard?.writeText(shareUrl).then(() => toast.success("لینک نوشته کپی شد")).catch(() => {});
        }}
      >
        <Link2 className="w-4 h-4" /> کپی لینک
      </Button>
      <Button
        variant="outline"
        size="sm"
        onClick={() => {
          window.open(
            `https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(title)}`,
            "_blank"
          );
        }}
      >
        <Share2 className="w-4 h-4" /> اشتراک
      </Button>
    </div>
  );
}

export interface PostCommentItem {
  id: string;
  body: string;
  likes: number;
  createdAt: string;
  user: { id?: string; name: string };
}

export function PostCommentForm({ slug }: { slug: string }) {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const router = useRouter();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async () => {
    if (!body.trim()) return;
    setSending(true);
    try {
      await authJson(`/api/posts/${encodeURIComponent(slug)}/comments`, {
        method: "POST",
        body: JSON.stringify({ body }),
      });
      toast.success("نظر شما ثبت شد؛ ممنون!");
      setBody("");
      /* لیست نظرات سمت سروری تازه شود */
      router.refresh();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "ثبت نظر ناموفق بود");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {user ? (
        <>
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="نظر شما درباره این نوشته…"
            rows={3}
            maxLength={1000}
            aria-label="متن نظر"
          />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] text-muted-foreground">{fa(body.length)} / ۱۰۰۰ نویسه</span>
            <Button onClick={submit} disabled={sending || body.trim().length < 3} size="sm">
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              ثبت نظر
            </Button>
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">برای ثبت نظر ابتدا وارد حساب کاربری خود شوید.</p>
          <Button size="sm" variant="outline" onClick={() => setAuthOpen(true)}>ورود / ثبت‌نام</Button>
        </div>
      )}
    </div>
  );
}

/** دکمه پسند یک نظر — همان رفتار قبلی (بهینه‌ستی محلی) */
export function CommentLikeButton({ comment }: { comment: PostCommentItem }) {
  const [liked, setLiked] = useState(false);
  return (
    <button
      className={cn(
        "self-start inline-flex items-center gap-1.5 text-[11px] mt-1 px-2 py-1 rounded-md transition-colors",
        liked ? "bg-digi/10 text-digi" : "text-muted-foreground hover:bg-secondary"
      )}
      onClick={() => setLiked((v) => !v)}
      aria-label="پسندیدن نظر"
    >
      <ThumbsUp className={cn("w-3.5 h-3.5", liked && "fill-current")} />
      {fa(comment.likes + (liked ? 1 : 0))}
    </button>
  );
}

/** سرتیتر بخش نظرات */
export function CommentsHeader({ count }: { count: number }) {
  return (
    <h3 className="font-extrabold flex items-center gap-2">
      <MessageSquare className="w-4.5 h-4.5 text-digi" />
      نظرات ({fa(count)})
    </h3>
  );
}

export function formatCommentDate(iso: string) {
  return formatDate(iso);
}
