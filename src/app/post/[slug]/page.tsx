import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock, Eye, XCircle } from "lucide-react";
import { db } from "@/lib/db";
import { serverSiteUrl } from "@/lib/serverUrl";
import { sanitizeHtml } from "@/lib/sanitize";
import { getPostPageData } from "@/lib/ssr/loaders";
import { StorefrontShell } from "@/components/digistore/shell/StorefrontShell";
import { ServerBreadcrumbs, JsonLd, breadcrumbJsonLd } from "@/components/digistore/shell/ServerBreadcrumbs";
import { PostProgress, PostShare, PostCommentForm, CommentLikeButton, CommentsHeader } from "@/components/digistore/islands/PostIslands";
import { ScoreBadge } from "@/components/digistore/BlogView";
import { SystemTemplate } from "@/components/digistore/shell/SystemTemplate";
import { fa, formatDate } from "@/lib/persian";

/* ================================================================
   صفحه نوشته مجله — Server Component (Phase 5.1/5.2/5.3)
   محتوای کامل مقاله + نظرات سمت سرور؛ جزایر کلاینت فقط
   نوار پیشرفت مطالعه، اشتراک‌گذاری و فرم نظر هستند.
   ================================================================ */

const BRAND = "دیجی‌استور";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const data = await getPostPageData(slug);
  if (!data) return { title: "صفحه پیدا نشد", robots: { index: false, follow: false } };

  const { post } = data;
  const SITE = await serverSiteUrl();
  const url = `/post/${encodeURIComponent(slug)}`;
  /* اولویت با فیلدهای سئوی دستی نویسنده (پنل Yoast-گونه) — سپس excerpt/subtitle */
  const title = post.seoTitle || post.title;
  const desc = post.seoDescription || post.excerpt || post.subtitle || `خواندن «${post.title}» در مجله دیجی‌استور`;

  return {
    metadataBase: new URL(SITE),
    title,
    description: desc,
    keywords: [...(post.tags || []), post.category?.title || "", "مجله دیجی‌استور"].filter(Boolean) as string[],
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      type: "article",
      locale: "fa_IR",
      siteName: BRAND,
      title,
      description: desc,
      url,
      publishedTime: post.publishedAt,
      images: post.coverImage ? [{ url: post.coverImage, alt: post.title }] : undefined,
    },
    twitter: { card: "summary_large_image", title, description: desc },
  };
}

export default async function PostPage({ params }: PageProps) {
  const { slug } = await params;
  const data = await getPostPageData(slug);
  if (!data) notFound();

  const { post, related } = data;
  const SITE = await serverSiteUrl();
  const url = `/post/${encodeURIComponent(slug)}`;

  /* افزایش بازدید — بیرون از کش */
  db.post.update({ where: { id: post.id }, data: { views: { increment: 1 } } }).catch(() => {});

  const crumbs = [
    { label: "خانه", href: "/" },
    { label: "مجله دیجی‌استور", href: "/blog" },
    ...(post.category ? [{ label: post.category.title, href: `/blog?category=${encodeURIComponent(post.category.slug)}` }] : []),
    { label: post.title },
  ];

  return (
    <StorefrontShell>
      <JsonLd
        data={[
          {
            "@type": "BlogPosting",
            headline: post.title,
            description: post.excerpt || post.subtitle,
            image: post.coverImage ? [post.coverImage] : undefined,
            datePublished: post.publishedAt,
            dateModified: post.publishedAt,
            author: { "@type": "Person", name: post.authorName || BRAND },
            publisher: { "@type": "Organization", name: BRAND },
            mainEntityOfPage: `${SITE}${url}`,
            inLanguage: "fa-IR",
            ...(post.reviewScore != null
              ? { reviewRating: { "@type": "Rating", ratingValue: post.reviewScore, bestRating: 100, worstRating: 0 } }
              : {}),
          },
          breadcrumbJsonLd(SITE, crumbs),
        ]}
      />
      <PostProgress postId={post.id} />
      <ServerBreadcrumbs crumbs={crumbs} />

      {(() => {
        /* ---------- هسته‌های صفحه مقاله — هم در چیدمان پیش‌فرض و هم در قالب صفحه‌ساز ---------- */
        const contentNode = (
          <article className="min-w-0 flex flex-col gap-5">
            <header className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                {post.category && (
                  <span className="px-2.5 py-1 rounded-md text-[12px] font-bold text-white" style={{ background: post.category.color || undefined }}>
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
                <PostShare title={post.title} />
              </div>
            </header>

            {post.coverImage && (
              <figure className="rounded-2xl overflow-hidden">
                <img src={post.coverImage} alt={post.title} className="w-full aspect-[16/8] object-cover" />
              </figure>
            )}

            {post.kind === "video" && post.videoUrl && (
              <div className="rounded-2xl overflow-hidden border border-border bg-black aspect-video grid place-items-center">
                <a href={post.videoUrl} target="_blank" rel="noreferrer" className="text-white/90 flex flex-col items-center gap-2 p-6">
                  <span className="text-4xl">▶</span>
                  <span className="text-sm underline underline-offset-4">تماشای ویدیو در پخش‌کننده</span>
                </a>
              </div>
            )}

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
                  <p className="text-sm font-bold leading-7 border-r-2 border-digi pr-4 flex-1">«{post.reviewVerdict}»</p>
                )}
              </section>
            )}

            {/* محتوای مقاله — سروری */}
            <div className="blog-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(post.content || "") }} />

            {(post.pros?.length || post.cons?.length) ? (
              <section className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {post.pros?.length ? (
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
                    <h2 className="font-extrabold text-sm mb-3 flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4" /> نقاط قوت
                    </h2>
                    <ul className="flex flex-col gap-2">
                      {post.pros.map((x: string, i: number) => (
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
                    <h2 className="font-extrabold text-sm mb-3 flex items-center gap-2 text-digi">
                      <XCircle className="w-4 h-4" /> نقاط ضعف
                    </h2>
                    <ul className="flex flex-col gap-2">
                      {post.cons.map((x: string, i: number) => (
                        <li key={i} className="text-[13px] leading-6 flex items-start gap-2">
                          <XCircle className="w-3.5 h-3.5 mt-1.5 shrink-0 text-digi" />
                          {x}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </section>
            ) : null}

            {post.tags?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {post.tags.map((t: string) => (
                  <span key={t} className="px-3 py-1.5 rounded-full bg-secondary text-[12px] font-medium">#{t}</span>
                ))}
              </div>
            )}
          </article>
        );

        const commentsNode = (
          <section id="comments" className="rounded-2xl border border-border bg-card p-5 flex flex-col gap-5">
            <CommentsHeader count={post.comments.length} />
            <PostCommentForm slug={post.slug} />
            <div className="flex flex-col gap-3">
              {post.comments.length === 0 && (
                <p className="text-sm text-muted-foreground py-4 text-center">اولین نفر باشید؛ نظر خود را بنویسید!</p>
              )}
              {post.comments.map((c: any) => (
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
                    <CommentLikeButton comment={c} />
                  </div>
                </div>
              ))}
            </div>
          </section>
        );

        const relatedNode = (
          <aside className="flex flex-col gap-5 lg:sticky lg:top-20 self-start">
            <section className="rounded-xl border border-border bg-card p-4">
              <h2 className="font-extrabold text-sm mb-4">مطالب مرتبط</h2>
              <div className="flex flex-col gap-4">
                {related.map((r: any) => (
                  <Link key={r.id} href={`/post/${encodeURIComponent(r.slug)}`} className="flex gap-3 text-right group">
                    <div className="relative w-20 h-14 rounded-lg overflow-hidden shrink-0 bg-secondary">
                      {r.coverImage && (
                        <img src={r.coverImage} alt={r.title} loading="lazy" className="w-full h-full object-cover" />
                      )}
                      {r.reviewScore != null && (
                        <span className="absolute bottom-1 left-1 px-1 rounded bg-black/70 text-white text-[9px] font-bold">{fa(r.reviewScore)}</span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[13px] font-bold leading-6 line-clamp-2 group-hover:text-digi transition-colors">{r.title}</h3>
                      <span className="text-[11px] text-muted-foreground">{fa(r.readingMinutes)} دقیقه</span>
                    </div>
                  </Link>
                ))}
                {related.length === 0 && <p className="text-xs text-muted-foreground">مطلب مرتبطی نیست.</p>}
              </div>
            </section>

            <Link href="/blog" className="w-full inline-flex items-center justify-center gap-2 h-10 rounded-md border border-border text-sm hover:bg-secondary transition-colors">
              <ArrowRight className="w-4 h-4" /> همه مطالب مجله
            </Link>
          </aside>
        );

        return (
          <SystemTemplate
            slug="sys-post"
            dynamic={{
              post: {
                content: contentNode,
                comments: commentsNode,
                related: relatedNode,
              },
            }}
            fallback={
              <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-8">
                <div className="min-w-0 flex flex-col gap-5">
                  {contentNode}
                  {commentsNode}
                </div>
                {relatedNode}
              </div>
            }
          />
        );
      })()}
    </StorefrontShell>
  );
}
