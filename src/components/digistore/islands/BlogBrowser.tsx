"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Search } from "lucide-react";
import { fa } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScoreBadge, type BlogCategoryLite, type PostLite } from "@/components/digistore/BlogView";

/* ================================================================
   مرورگر مجله (Phase 5.2) — کارت‌های اولیه سمت سرور؛
   این جزیره فقط فیلتر دسته/نوع/جستجو/صفحه‌بندی تعاملی دارد.
   لینک‌ها <a> واقعی‌اند تا خزنده‌ها مسیرهای مجله را دنبال کنند.
   ================================================================ */

interface BlogBrowserProps {
  initial: {
    posts: PostLite[];
    total: number;
    page: number;
    pages: number;
    categories: BlogCategoryLite[];
  };
}

export function BlogBrowser({ initial }: BlogBrowserProps) {
  const [posts, setPosts] = useState<PostLite[]>(initial.posts);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(initial.page);
  const [pages, setPages] = useState(initial.pages);
  const [categories] = useState<BlogCategoryLite[]>(initial.categories);
  const [category, setCategory] = useState("");
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const dirty = page !== initial.page || category !== "" || search !== "";

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (category) sp.set("category", category);
      if (search) sp.set("q", search);
      sp.set("page", String(page));
      sp.set("perPage", "12");
      const r = await fetch(`/api/posts?${sp.toString()}`);
      const d = await r.json();
      setPosts(d.posts || []);
      setTotal(d.total || 0);
      setPages(d.pages || 1);
    } catch {
      /* بی‌اثر */
    } finally {
      setLoading(false);
    }
  }, [category, search, page]);

  /* فقط وقتی از حالت اولیه سروری فاصله گرفتیم درخواست می‌زنیم */
  useEffect(() => {
    if (dirty) load();
  }, [dirty, load]);

  return (
    <div className="flex flex-col gap-6">
      {/* فیلتر دسته‌ها — لینک واقعی */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        <a
          href="/blog"
          onClick={(e) => { e.preventDefault(); setCategory(""); setPage(1); }}
          className={cn(
            "shrink-0 px-4 py-2 rounded-full text-xs font-bold border transition-colors",
            !category ? "bg-digi text-white border-digi" : "border-border text-foreground/70 hover:border-digi/40"
          )}
        >
          همه مطالب
        </a>
        {categories.map((c) => (
          <a
            key={c.id}
            href={`/blog?category=${encodeURIComponent(c.slug)}`}
            onClick={(e) => { e.preventDefault(); setCategory(c.slug); setPage(1); }}
            className={cn(
              "shrink-0 px-4 py-2 rounded-full text-xs font-bold border transition-colors",
              category === c.slug ? "text-white" : "border-border text-foreground/70 hover:border-digi/40"
            )}
            style={category === c.slug ? { background: c.color, borderColor: c.color } : undefined}
          >
            {c.icon} {c.title}
          </a>
        ))}
      </div>

      {/* جستجو */}
      <div className="relative">
        <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { setSearch(q); setPage(1); } }}
          placeholder="جستجو در مجله…"
          className="pr-10 h-11 rounded-xl bg-card"
        />
      </div>

      <p className="text-xs text-muted-foreground -mt-2">{fa(total)} مطلب</p>

      {loading ? (
        <div className="py-20 grid place-items-center text-muted-foreground">
          <Loader2 className="w-8 h-8 animate-spin" />
        </div>
      ) : posts.length ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {posts.map((p) => (
            <PostCardLink key={p.id} post={p} />
          ))}
        </div>
      ) : (
        <div className="bg-card rounded-xl py-16 text-center">
          <p className="text-sm font-bold text-foreground mb-1">مطلبی یافت نشد</p>
          <p className="text-xs text-muted-foreground">عبارت دیگری جستجو کنید یا فیلتر را بردارید</p>
        </div>
      )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            <ArrowLeft className="w-4 h-4" /> قبلی
          </Button>
          <span className="text-xs text-muted-foreground tnum">
            صفحه {fa(page)} از {fa(pages)}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
            بعدی <ArrowLeft className="w-4 h-4 rotate-180" />
          </Button>
        </div>
      )}
    </div>
  );
}

/** کارت پست با لینک واقعی — مشابه PostCard اما خزشی و بدون وابستگی SPA */
export function PostCardLink({ post, compact }: { post: PostLite; compact?: boolean }) {
  return (
    <article className="group rounded-xl border border-border bg-card overflow-hidden hover:shadow-lg hover:-translate-y-0.5 transition-all">
      <Link href={`/post/${encodeURIComponent(post.slug)}`} className="block">
        <div className="relative overflow-hidden aspect-[16/9]">
          {post.coverImage ? (
            <img
              src={post.coverImage}
              alt={post.title}
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
            />
          ) : (
            <div className="w-full h-full bg-secondary" />
          )}
          {post.category && (
            <span
              className="absolute top-2.5 right-2.5 px-2 py-1 rounded-md text-[11px] font-bold text-white shadow"
              style={{ background: post.category.color }}
            >
              {post.category.icon} {post.category.title}
            </span>
          )}
          {post.kind === "review" && post.reviewScore != null && (
            <span className="absolute bottom-2.5 left-2.5">
              <ScoreBadge score={post.reviewScore} />
            </span>
          )}
        </div>
      </Link>
      <div className="p-4 flex flex-col gap-2">
        <Link href={`/post/${encodeURIComponent(post.slug)}`} className="font-bold text-sm leading-6 line-clamp-2 group-hover:text-digi transition-colors">
          {post.title}
        </Link>
        {post.excerpt && <p className="text-xs text-muted-foreground leading-5 line-clamp-2">{post.excerpt}</p>}
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground mt-auto pt-1">
          <span className="font-medium">{post.authorName}</span>
          <span>·</span>
          <span>{fa(post.readingMinutes)} دقیقه</span>
          <span>·</span>
          <span>{fa(post.views)} بازدید</span>
        </div>
      </div>
    </article>
  );
}
