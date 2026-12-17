"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight, CheckCircle2, ChevronLeft, Clock, Eye, Link2, Loader2, MessageSquare,
  Send, Share2, ThumbsUp, XCircle,
} from "lucide-react";
import { useApp, useAuth } from "@/store/useApp";
import { authJson } from "@/lib/apiClient";
import { fa, formatDate } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { sanitizeHtml } from "@/lib/sanitize";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ScoreBadge } from "@/components/digistore/BlogView";

/* ================================================================
   PostView — صفحه یک نوشته مجله (زومیت/زومگ)
   نوار پیشرفت مطالعه + محتوا + امتیاز/نقاط قوت و ضعف + نظرات
   ================================================================ */

interface FullPost {
  id: string; title: string; slug: string; subtitle: string; excerpt: string; coverImage: string;
  content: string; authorName: string; tags: string[]; kind: string; videoUrl?: string | null;
  reviewScore?: number | null; reviewVerdict?: string | null; pros: string[] | null; cons: string[] | null;
  views: number; readingMinutes: number; publishedAt: string;
  category: { id: string; title: string; slug: string; icon: string; color: string } | null;
  comments: { id: string; body: string; likes: number; createdAt: string; user: { id: string; name: string } }[];
}

interface RelatedPost {
  id: string; title: string; slug: string; coverImage: string; kind: string; reviewScore: number | null; readingMinutes: number; views: number;
}

export function PostView({ slug }: { slug: string }) {
  const navigate = useApp((s) => s.navigate);
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const [post, setPost] = useState<FullPost | null>(null);
  const [related, setRelated] = useState<RelatedPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [progress, setProgress] = useState(0);

  /* نوار پیشرفت مطالعه */
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      setProgress(max > 0 ? Math.min(100, (h.scrollTop / max) * 100) : 0);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener("scroll", onScroll);
  }, [post?.id]);

  const load = useCallback(async () => {
    setLoading(true);
    setNotFound(false);
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(slug)}`);
      if (!res.ok) {
        setNotFound(true);
        return;
      }
      const d = await res.json();
      setPost(d.post);
      setRelated(d.related || []);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    load();
  }, [load]);

  const shareUrl = useMemo(() => (typeof window !== "undefined" ? window.location.href : ""), [post?.id]);

  if (loading) {
    return (
      <div className="py-32 grid place-items-center text-muted-foreground gap-3">
        <Loader2 className="w-10 h-10 animate-spin" />
        <span className="text-sm">در حال بارگذاری نوشته…</span>
      </div>
    );
  }

  if (notFound || !post) {
    return (
      <div className="py-32 grid place-items-center gap-4">
        <p className="text-muted-foreground">این نوشته پیدا نشد یا حذف شده است.</p>
        <Button variant="outline" onClick={() => navigate({ type: "blog" })}>
          <ChevronLeft className="w-4 h-4" /> بازگشت به مجله
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* نوار پیشرفت مطالعه */}
      <div className="fixed top-0 inset-x-0 z-50 h-1 bg-transparent" aria-hidden>
        <div className="h-full bg-digi transition-[width] duration-150" style={{ width: `${progress}%` }} />
      </div>

      {/* بردکرامب سراسری — Breadcrumbs در page.tsx رندر می‌شود */}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-8">
        {/* ===== بدنه مقاله ===== */}
        <article className="min-w-0 flex flex-col gap-5">
          <header className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {post.category && (
                <span className="px-2.5 py-1 rounded-md text-[12px] font-bold text-white" style={{ background: post.category.color }}>
                  {post.category.icon} {post.category.title}
                </span>
              )}
              <span className="text-[12px] text-muted-foreground">{formatDate(post.publishedAt)}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black leading-[1.6]">{post.title}</h1>
            {post.subtitle && <p className="text-base sm:text-lg text-muted-foreground leading-8">{post.subtitle}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 border-y border-border py-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-digi/10 text-digi grid place-items-center font-black">
                  {post.authorName?.trim().charAt(0) || "د"}
                </div>
                <div className="flex flex-col">
                  <span className="text-sm font-bold">{post.authorName}</span>
                  <span className="text-[11px] text-muted-foreground flex items-center gap-1">
                    <Clock className="w-3 h-3" /> {fa(post.readingMinutes)} دقیقه مطالعه
                    <span>·</span>
                    <Eye className="w-3 h-3" /> {fa(post.views)} بازدید
                  </span>
                </div>
              </div>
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
                    window.open(`https://t.me/share/url?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent(post.title)}`, "_blank");
                  }}
                >
                  <Share2 className="w-4 h-4" /> اشتراک
                </Button>
              </div>
            </div>
          </header>

          {/* کاور */}
          {post.coverImage && (
            <figure className="rounded-2xl overflow-hidden">
              <img src={post.coverImage} alt={post.title} className="w-full aspect-[16/8] object-cover" />
            </figure>
          )}

          {/* ویدیو */}
          {post.kind === "video" && post.videoUrl && (
            <div className="rounded-2xl overflow-hidden border border-border bg-black aspect-video grid place-items-center">
              <a href={post.videoUrl} target="_blank" rel="noreferrer" className="text-white/90 flex flex-col items-center gap-2 p-6">
                <span className="text-4xl">▶</span>
                <span className="text-sm underline underline-offset-4">تماشای ویدیو در پخش‌کننده</span>
              </a>
            </div>
          )}

          {/* جعبه امتیاز ریویو (سبک زومگ) */}
          {post.reviewScore != null && (
            <section className="rounded-2xl border border-border bg-card p-5 flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <div className="flex items-center gap-4">
                <ScoreBadge score={post.reviewScore} className="!w-16 !h-16 !text-2xl" />
                <div className="flex flex-col">
                  <span className="font-extrabold">امتیاز تحریریه</span>
                  <span className="text-xs text-muted-foreground">از ۱۰۰ نمره</span>
                </div>
              </div>
              {post.reviewVerdict && (
                <p className="text-sm font-bold leading-7 border-r-2 border-digi pr-4 flex-1">
                  «{post.reviewVerdict}»
                </p>
              )}
            </section>
          )}

          {/* محتوا */}
          <div
            className="blog-content"
            dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content) }}
          />

          {/* نقاط قوت و ضعف */}
          {(post.pros?.length || post.cons?.length) && (
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {post.pros?.length ? (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
                  <h3 className="font-extrabold text-sm mb-3 flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" /> نقاط قوت
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {post.pros.map((x, i) => (
                      <li key={i} className="text-[13px] leading-6 flex items-start gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 mt-1.5 shrink-0 text-emerald-500" />
                        {x}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {post.cons?.length ? (
                <div className="rounded-xl border border-digi/25 bg-digi/5 p-4">
                  <h3 className="font-extrabold text-sm mb-3 flex items-center gap-2 text-digi">
                    <XCircle className="w-4 h-4" /> نقاط ضعف
                  </h3>
                  <ul className="flex flex-col gap-2">
                    {post.cons.map((x, i) => (
                      <li key={i} className="text-[13px] leading-6 flex items-start gap-2">
                        <XCircle className="w-3.5 h-3.5 mt-1.5 shrink-0 text-digi" />
                        {x}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>
          )}

          {/* برچسب‌ها */}
          {post.tags?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {post.tags.map((t) => (
                <span key={t} className="px-3 py-1.5 rounded-full bg-secondary text-[12px] font-medium">#{t}</span>
              ))}
            </div>
          )}

          {/* نظرات */}
          <CommentsSection slug={post.slug} comments={post.comments} onChanged={load} />
        </article>

        {/* ===== ستون کنار: مرتبط‌ها ===== */}
        <aside className="flex flex-col gap-5 lg:sticky lg:top-20 self-start">
          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="font-extrabold text-sm mb-4">مطالب مرتبط</h3>
            <div className="flex flex-col gap-4">
              {related.map((r) => (
                <button key={r.id} onClick={() => navigate({ type: "post", slug: r.slug })} className="flex gap-3 text-right group">
                  <div className="relative w-20 h-14 rounded-lg overflow-hidden shrink-0 bg-secondary">
                    {r.coverImage && (
                      <img src={r.coverImage} alt={r.title} loading="lazy" className="w-full h-full object-cover" />
                    )}
                    {r.reviewScore != null && (
                      <span className="absolute bottom-1 left-1 px-1 rounded bg-black/70 text-white text-[9px] font-bold">{fa(r.reviewScore)}</span>
                    )}
                  </div>
                  <div className="min-w-0">
                    <h4 className="text-[13px] font-bold leading-6 line-clamp-2 group-hover:text-digi transition-colors">{r.title}</h4>
                    <span className="text-[11px] text-muted-foreground">{fa(r.readingMinutes)} دقیقه</span>
                  </div>
                </button>
              ))}
              {related.length === 0 && <p className="text-xs text-muted-foreground">مطلب مرتبطی نیست.</p>}
            </div>
          </section>

          <Button variant="outline" className="w-full" onClick={() => navigate({ type: "blog" })}>
            <ArrowRight className="w-4 h-4" /> همه مطالب مجله
          </Button>
        </aside>
      </div>
    </div>
  );
}

/* ================================================================
   بخش نظرات
   ================================================================ */
function CommentsSection({
  slug,
  comments,
  onChanged,
}: {
  slug: string;
  comments: FullPost["comments"];
  onChanged: () => void;
}) {
  const user = useAuth((s) => s.user);
  const setAuthOpen = useApp((s) => s.setAuthOpen);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [likedIds, setLikedIds] = useState<string[]>([]);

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
      onChanged();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "ثبت نظر ناموفق بود");
    } finally {
      setSending(false);
    }
  };

  return (
    <section id="comments" className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-5">
      <h3 className="font-extrabold flex items-center gap-2">
        <MessageSquare className="w-4.5 h-4.5 text-digi" />
        نظرات ({fa(comments.length)})
      </h3>

      {/* فرم نظر */}
      {user ? (
        <div className="flex flex-col gap-3">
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
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">برای ثبت نظر ابتدا وارد حساب کاربری خود شوید.</p>
          <Button size="sm" variant="outline" onClick={() => setAuthOpen(true)}>ورود / ثبت‌نام</Button>
        </div>
      )}

      {/* فهرست نظرات */}
      <div className="flex flex-col gap-3">
        {comments.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center">اولین نفر باشید؛ نظر خود را بنویسید!</p>
        )}
        {comments.map((c) => (
          <div key={c.id} className="rounded-xl bg-secondary/50 p-4 flex gap-3">
            <div className="w-9 h-9 rounded-full bg-digi/10 text-digi grid place-items-center font-black shrink-0">
              {c.user?.name?.trim().charAt(0) || "ک"}
            </div>
            <div className="flex-1 min-w-0 flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[13px] font-bold">{c.user?.name || "کاربر دیجی‌استور"}</span>
                <span className="text-[11px] text-muted-foreground">{formatDate(c.createdAt)}</span>
              </div>
              <p className="text-[13px] leading-7 whitespace-pre-wrap">{c.body}</p>
              <button
                className={cn(
                  "self-start inline-flex items-center gap-1.5 text-[11px] mt-1 px-2 py-1 rounded-md transition-colors",
                  likedIds.includes(c.id) ? "bg-digi/10 text-digi" : "text-muted-foreground hover:bg-secondary"
                )}
                onClick={() => setLikedIds((ids) => (ids.includes(c.id) ? ids.filter((x) => x !== c.id) : [...ids, c.id]))}
                aria-label="پسندیدن نظر"
              >
                <ThumbsUp className={cn("w-3.5 h-3.5", likedIds.includes(c.id) && "fill-current")} />
                {fa(c.likes + (likedIds.includes(c.id) ? 1 : 0))}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
