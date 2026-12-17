"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Clock, Eye, Flame, Gamepad2, Loader2, MessageSquare, Newspaper, PlayCircle, Search, Star, TrendingUp } from "lucide-react";
import { useApp } from "@/store/useApp";
import { fa } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

/* ================================================================
   مجله دیجی‌استور — بلاگ ترکیبی به سبک زومیت (اخبار/تحلیل)
   و زومگ (ریویو بازی و گجت با امتیاز)
   ================================================================ */

export interface BlogCategoryLite {
  id: string; title: string; slug: string; icon: string; color: string; kind: string; postCount?: number;
}
export interface PostLite {
  id: string; title: string; slug: string; subtitle: string; excerpt: string; coverImage: string;
  authorName: string; tags: string[]; kind: string; videoUrl?: string | null;
  reviewScore?: number | null; reviewVerdict?: string | null;
  views: number; readingMinutes: number; isFeatured: boolean; pinned: boolean;
  publishedAt: string; commentCount: number;
  category: BlogCategoryLite | null;
}

const KIND_META: Record<string, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  news: { label: "خبر", icon: Newspaper },
  review: { label: "ریویو", icon: Star },
  video: { label: "ویدیو", icon: PlayCircle },
  guide: { label: "راهنما", icon: Flame },
};

export function scoreTone(score: number | null | undefined): string {
  if (score == null) return "";
  if (score >= 80) return "bg-emerald-500 text-white";
  if (score >= 60) return "bg-amber-500 text-white";
  return "bg-digi text-white";
}

/* ---------- کارت امتیاز ریویو (سبک زومگ) ---------- */
export function ScoreBadge({ score, className }: { score: number | null | undefined; className?: string }) {
  if (score == null) return null;
  return (
    <span
      className={cn(
        "inline-flex flex-col items-center justify-center rounded-xl w-12 h-12 font-black text-lg leading-none shadow-lg",
        scoreTone(score), className
      )}
      title={`امتیاز ${fa(score)} از ۱۰۰`}
    >
      {fa(score)}
      <span className="text-[8px] font-bold opacity-80">از ۱۰۰</span>
    </span>
  );
}

/* ---------- متادیتای یک خطی ---------- */
function PostMeta({ post, light }: { post: PostLite; light?: boolean }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]", light ? "text-white/80" : "text-muted-foreground")}>
      <span className="font-medium">{post.authorName}</span>
      <span>·</span>
      <span>{fa(post.readingMinutes)} دقیقه مطالعه</span>
      <span>·</span>
      <span className="inline-flex items-center gap-1"><Eye className="w-3 h-3" />{fa(post.views)}</span>
      {post.commentCount > 0 && (
        <>
          <span>·</span>
          <span className="inline-flex items-center gap-1"><MessageSquare className="w-3 h-3" />{fa(post.commentCount)}</span>
        </>
      )}
    </div>
  );
}

/* ---------- کارت استاندارد خبری ---------- */
export function PostCard({ post, compact }: { post: PostLite; compact?: boolean }) {
  const navigate = useApp((s) => s.navigate);
  const KindIcon = KIND_META[post.kind]?.icon || Newspaper;
  return (
    <article
      onClick={() => navigate({ type: "post", slug: post.slug })}
      className="group cursor-pointer rounded-xl border border-border bg-card overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all"
    >
      <div className={cn("relative overflow-hidden", compact ? "aspect-[16/9]" : "aspect-[16/9]")}>
        {post.coverImage ? (
          <img
            src={post.coverImage}
            alt={post.title}
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
          />
        ) : (
          <div className="w-full h-full bg-secondary grid place-items-center"><Newspaper className="w-8 h-8 text-muted-foreground" /></div>
        )}
        {post.category && (
          <span
            className="absolute top-2.5 right-2.5 px-2 py-1 rounded-md text-[11px] font-bold text-white shadow"
            style={{ background: post.category.color }}
          >
            {post.category.icon} {post.category.title}
          </span>
        )}
        {post.kind === "video" && (
          <span className="absolute inset-0 grid place-items-center">
            <PlayCircle className="w-12 h-12 text-white/90 drop-shadow-lg group-hover:scale-110 transition-transform" />
          </span>
        )}
        {post.kind === "review" && post.reviewScore != null && (
          <span className="absolute bottom-2.5 left-2.5">
            <ScoreBadge score={post.reviewScore} />
          </span>
        )}
      </div>
      <div className="p-4 flex flex-col gap-2">
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <KindIcon className="w-3.5 h-3.5" />
          <span>{KIND_META[post.kind]?.label || "خبر"}</span>
          {post.pinned && <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">سنجاق‌شده</Badge>}
        </div>
        <h3 className="font-bold leading-7 line-clamp-2 group-hover:text-digi transition-colors">{post.title}</h3>
        {!compact && post.excerpt && <p className="text-[13px] text-muted-foreground leading-6 line-clamp-2">{post.excerpt}</p>}
        <PostMeta post={post} />
      </div>
    </article>
  );
}

/* ---------- کارت افقی کوچک (پربازدیدها) ---------- */
function MiniPostRow({ post, rank }: { post: PostLite; rank: number }) {
  const navigate = useApp((s) => s.navigate);
  return (
    <button
      onClick={() => navigate({ type: "post", slug: post.slug })}
      className="w-full flex items-start gap-3 text-right group"
    >
      <span className={cn(
        "shrink-0 w-8 h-8 rounded-lg grid place-items-center font-black text-sm",
        rank <= 3 ? "bg-digi text-white" : "bg-secondary text-muted-foreground"
      )}>
        {fa(rank)}
      </span>
      <div className="flex-1 min-w-0">
        <h4 className="text-[13px] font-bold leading-6 line-clamp-2 group-hover:text-digi transition-colors">{post.title}</h4>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-1">
          <span className="inline-flex items-center gap-1"><Eye className="w-3 h-3" />{fa(post.views)}</span>
          {post.reviewScore != null && <ScoreBadge score={post.reviewScore} className="!w-7 !h-7 !text-xs !rounded-md" />}
        </div>
      </div>
    </button>
  );
}

/* ================================================================
   BlogView — نمای اصلی بلاگ
   ================================================================ */
export function BlogView() {
  const navigate = useApp((s) => s.navigate);
  const [posts, setPosts] = useState<PostLite[]>([]);
  const [popular, setPopular] = useState<PostLite[]>([]);
  const [categories, setCategories] = useState<BlogCategoryLite[]>([]);
  const [activeCat, setActiveCat] = useState("");
  const [search, setSearch] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const perPage = 9;

  const load = useCallback(async (cat: string, q: string, p: number) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(p), perPage: String(perPage) });
      if (cat) params.set("category", cat);
      if (q) params.set("q", q);
      const res = await fetch(`/api/posts?${params}`);
      const d = await res.json();
      setPosts(d.posts || []);
      setTotal(d.total || 0);
      setCategories(d.categories || []);
    } catch {
      setPosts([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(activeCat, search, page);
  }, [activeCat, search, page, load]);

  useEffect(() => {
    fetch("/api/posts?sort=popular&perPage=5")
      .then((r) => r.json())
      .then((d) => setPopular(d.posts || []))
      .catch(() => {});
  }, []);

  /* هیرو = ۳ نوشته شاخص؛ اگر شاخص‌ها کم بود از جدیدها پر می‌شود */
  const heroPosts = useMemo(() => {
    const featured = posts.filter((p) => p.isFeatured).slice(0, 3);
    if (featured.length >= 3) return featured;
    return [...featured, ...posts.filter((p) => !featured.includes(p))].slice(0, 3);
  }, [posts]);
  const hero = heroPosts[0];
  const heroSide = heroPosts.slice(1, 3);
  const gridPosts = useMemo(() => posts.filter((p) => !heroPosts.includes(p)), [posts, heroPosts]);
  const maxPage = Math.max(1, Math.ceil(total / perPage));

  const allTags = useMemo(() => {
    const count: Record<string, number> = {};
    posts.forEach((p) => p.tags?.forEach((t) => (count[t] = (count[t] || 0) + 1)));
    return Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([t]) => t);
  }, [posts]);

  return (
    <div className="flex flex-col gap-6">
      {/* ===== سرتیتل بلاگ ===== */}
      <header className="rounded-2xl border border-border bg-card p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black flex items-center gap-2">
            <Newspaper className="w-7 h-7 text-digi" />
            مجله دیجی‌استور
          </h1>
          <p className="text-sm text-muted-foreground mt-2 leading-6">
            اخبار فناوری، تحلیل و راهنمای خرید به سبک زومیت + بررسی بازی‌ها و گجت‌ها با امتیاز به سبک زومگ — همه در یک جا.
          </p>
        </div>
        <form
          className="flex gap-2 w-full sm:w-72"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchInput.trim());
            setPage(1);
          }}
        >
          <div className="relative flex-1">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="جستجو در مجله…"
              className="pr-9"
              aria-label="جستجو در مجله"
            />
          </div>
          <Button type="submit" size="icon" aria-label="جستجو">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </form>
      </header>

      {/* ===== هیرو ===== */}
      {!loading && !search && !activeCat && hero && (
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-4" aria-label="مطالب شاخص">
          <button
            onClick={() => navigate({ type: "post", slug: hero.slug })}
            className="lg:row-span-2 group relative rounded-2xl overflow-hidden min-h-[300px] lg:min-h-[420px] text-right shadow-md"
            aria-label={hero.title}
          >
            {hero.coverImage && (
              <img src={hero.coverImage} alt={hero.title} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 flex flex-col gap-2.5">
              <div className="flex items-center gap-2">
                {hero.category && (
                  <span className="px-2 py-1 rounded-md text-[11px] font-bold text-white" style={{ background: hero.category.color }}>
                    {hero.category.icon} {hero.category.title}
                  </span>
                )}
                {hero.reviewScore != null && <ScoreBadge score={hero.reviewScore} />}
              </div>
              <h2 className="text-white text-xl sm:text-2xl font-black leading-9 line-clamp-2">{hero.title}</h2>
              <p className="text-white/80 text-[13px] leading-6 line-clamp-2 hidden sm:block">{hero.subtitle || hero.excerpt}</p>
              <PostMeta post={hero} light />
            </div>
          </button>

          <div className="flex flex-col gap-4">
            {heroSide.map((p) => (
              <button
                key={p.id}
                onClick={() => navigate({ type: "post", slug: p.slug })}
                className="relative flex-1 group rounded-2xl overflow-hidden min-h-[150px] text-right shadow-md"
                aria-label={p.title}
              >
                {p.coverImage && (
                  <img src={p.coverImage} alt={p.title} className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 flex flex-col gap-1.5">
                  {p.category && (
                    <span className="self-start px-2 py-0.5 rounded-md text-[10px] font-bold text-white" style={{ background: p.category.color }}>
                      {p.category.title}
                    </span>
                  )}
                  <h3 className="text-white font-bold text-sm sm:text-base leading-7 line-clamp-2">{p.title}</h3>
                  <PostMeta post={p} light />
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ===== فیلتر دسته‌بندی ===== */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="دسته‌بندی مجله">
        <button
          role="tab"
          aria-selected={!activeCat}
          onClick={() => { setActiveCat(""); setPage(1); }}
          className={cn(
            "shrink-0 px-4 py-2 rounded-full text-[13px] font-bold border transition-colors",
            !activeCat ? "bg-digi text-white border-digi" : "bg-card border-border hover:border-digi/50"
          )}
        >
          همه مطالب
        </button>
        {categories.map((c) => (
          <button
            key={c.id}
            role="tab"
            aria-selected={activeCat === c.slug}
            onClick={() => { setActiveCat(c.slug); setPage(1); }}
            className={cn(
              "shrink-0 px-4 py-2 rounded-full text-[13px] font-bold border transition-colors flex items-center gap-1.5",
              activeCat === c.slug ? "bg-digi text-white border-digi" : "bg-card border-border hover:border-digi/50"
            )}
          >
            <span>{c.icon}</span>
            {c.title}
            {c.postCount != null && <span className={cn("text-[10px]", activeCat === c.slug ? "text-white/80" : "text-muted-foreground")}>{fa(c.postCount)}</span>}
          </button>
        ))}
      </div>

      {/* ===== بدنه: گرید + ستون کنار ===== */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
        <div className="flex flex-col gap-4">
          {loading ? (
            <div className="py-20 grid place-items-center text-muted-foreground gap-2">
              <Loader2 className="w-8 h-8 animate-spin" />
              <span className="text-sm">در حال بارگذاری مطالب…</span>
            </div>
          ) : posts.length === 0 ? (
            <div className="py-20 grid place-items-center text-muted-foreground gap-2 rounded-xl border border-dashed border-border">
              <Search className="w-8 h-8" />
              <span className="text-sm">نوشته‌ای پیدا نشد؛ عبارت دیگری را جستجو کنید.</span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {gridPosts.map((p) => (
                  <PostCard key={p.id} post={p} />
                ))}
              </div>
              {maxPage > 1 && (
                <div className="flex items-center justify-center gap-2 pt-2">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    صفحه قبل
                  </Button>
                  <span className="text-sm text-muted-foreground px-2">
                    صفحه {fa(page)} از {fa(maxPage)}
                  </span>
                  <Button variant="outline" size="sm" disabled={page >= maxPage} onClick={() => setPage((p) => p + 1)}>
                    صفحه بعد
                  </Button>
                </div>
              )}
            </>
          )}
        </div>

        {/* ===== ستون کناری ===== */}
        <aside className="flex flex-col gap-5">
          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="font-extrabold text-sm mb-4 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-digi" /> پربازدیدهای مجله
            </h3>
            <div className="flex flex-col gap-4">
              {popular.map((p, i) => (
                <MiniPostRow key={p.id} post={p} rank={i + 1} />
              ))}
              {popular.length === 0 && <p className="text-xs text-muted-foreground">فعلاً آماری نیست.</p>}
            </div>
          </section>

          <section className="rounded-xl border border-border bg-card p-4">
            <h3 className="font-extrabold text-sm mb-4 flex items-center gap-2">
              <Gamepad2 className="w-4 h-4 text-digi" /> برچسب‌های داغ
            </h3>
            <div className="flex flex-wrap gap-2">
              {allTags.map((t) => (
                <button
                  key={t}
                  onClick={() => { setSearch(t); setPage(1); }}
                  className="px-2.5 py-1 rounded-full bg-secondary text-[12px] font-medium hover:bg-digi hover:text-white transition-colors"
                >
                  #{t}
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-digi/30 bg-digi/5 p-4 flex flex-col gap-2">
            <h3 className="font-extrabold text-sm flex items-center gap-2">
              <Clock className="w-4 h-4 text-digi" /> نکته مطالعه
            </h3>
            <p className="text-[13px] leading-6 text-muted-foreground">
              زمان تخمینی مطالعه هر نوشته زیر عنوان آن آمده؛ مطالب «ریویو» هم امتیاز یک تا صد دارند — دقیقاً مثل سبک بررسی بازی‌ها.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
