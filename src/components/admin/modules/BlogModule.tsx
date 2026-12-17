"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2, ChevronDown, Eye, EyeOff, FileText, Gamepad2, Image as ImageIcon, Loader2, MessageSquare,
  Newspaper, Pencil, Pin, Plus, Save, Search, Settings2, Star, Trash2, XCircle,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, formatDate } from "@/lib/persian";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { KpiCard, ModuleHeader, EmptyState, TableSkeleton } from "@/components/admin/shared";
import { MediaPickerDialog } from "@/components/admin/MediaPicker";
import { RichEditor } from "@/components/admin/RichEditor";
import { SeoPanel } from "@/components/admin/SeoPanel";

/* ================================================================
   مدیریت بلاگ (زومیت + زومگ) — نوشته‌ها، دسته‌ها، نظرات، تنظیمات
   ================================================================ */

interface Cat { id: string; title: string; slug: string; icon: string; color: string; kind: string; sortOrder: number; active: boolean; postCount: number }
interface Post {
  id: string; title: string; slug: string; subtitle: string; excerpt: string; coverImage: string;
  content: string; authorName: string; tags: string[]; status: string; kind: string; videoUrl: string | null;
  reviewScore: number | null; reviewVerdict: string | null; pros: string[] | null; cons: string[] | null;
  views: number; readingMinutes: number; isFeatured: boolean; pinned: boolean; publishedAt: string;
  categoryId: string; category: { id: string; title: string; color: string } | null; commentCount: number;
  focusKeyword?: string | null; seoTitle?: string | null; seoDescription?: string | null;
}
interface Cmt { id: string; body: string; likes: number; approved: boolean; createdAt: string; user: { id: string; name: string }; post: { title: string; slug: string } }

const KIND_OPTIONS = [
  { id: "news", label: "خبر" },
  { id: "review", label: "ریویو (با امتیاز — سبک زومگ)" },
  { id: "video", label: "ویدیو" },
  { id: "guide", label: "راهنما" },
];

const emptyPost = {
  id: "", title: "", slug: "", subtitle: "", excerpt: "", coverImage: "", content: "",
  categoryId: "", authorName: "", tags: "", kind: "news", videoUrl: "",
  reviewScore: 75, reviewVerdict: "", pros: "", cons: "", readingMinutes: 5,
  status: "published", isFeatured: false, pinned: false,
  focusKeyword: "", seoTitle: "", seoDescription: "",
};

export function BlogModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refresh = useAdmin((s) => s.refresh);
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState<Post[]>([]);
  const [cats, setCats] = useState<Cat[]>([]);
  const [comments, setComments] = useState<Cmt[]>([]);
  const [stats, setStats] = useState({ total: 0, published: 0, drafts: 0, featured: 0, totalViews: 0, totalComments: 0, pendingComments: 0 });
  const [settings, setSettings] = useState({ blogTitle: "مجله دیجی‌استور", postsPerPage: 12, showOnHome: true });
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");

  /* دیالوگ ویرایشگر */
  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState({ ...emptyPost });
  const [saving, setSaving] = useState(false);
  const [mediaOpen, setMediaOpen] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)("/api/admin/blog");
      setPosts(d.posts || []);
      setCats(d.categories || []);
      setComments(d.comments || []);
      setStats(d.stats || stats);
      setSettings(d.settings || { blogTitle: "مجله دیجی‌استور", postsPerPage: 12, showOnHome: true });
    } catch {
      /* offline */
    } finally {
      setLoading(false);
    }
  }, [user?.id, tick]);

  useEffect(() => { load(); }, [load]);

  const doAction = async (body: Record<string, unknown>) => {
    try {
      const r = await adminFetch(user)("/api/admin/blog", {
        method: "POST",
        body: JSON.stringify(body),
      });
      toast.success(r.message || "انجام شد");
      refresh();
      await load();
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "خطا");
      return false;
    }
  };

  const openEditor = (p?: Post) => {
    if (p) {
      setForm({
        id: p.id, title: p.title, slug: p.slug, subtitle: p.subtitle, excerpt: p.excerpt,
        coverImage: p.coverImage, content: p.content, categoryId: p.categoryId, authorName: p.authorName,
        tags: (p.tags || []).join("، "), kind: p.kind, videoUrl: p.videoUrl || "",
        reviewScore: p.reviewScore ?? 75, reviewVerdict: p.reviewVerdict || "",
        pros: (p.pros || []).join("\n"), cons: (p.cons || []).join("\n"),
        readingMinutes: p.readingMinutes, status: p.status, isFeatured: p.isFeatured, pinned: p.pinned,
        focusKeyword: p.focusKeyword || "", seoTitle: p.seoTitle || "", seoDescription: p.seoDescription || "",
      });
    } else {
      setForm({ ...emptyPost, categoryId: cats[0]?.id || "" });
    }
    setEditorOpen(true);
  };

  const savePost = async () => {
    if (!form.title.trim()) return toast.error("عنوان الزامی است");
    if (!form.categoryId) return toast.error("دسته‌بندی را انتخاب کنید");
    setSaving(true);
    const ok = await doAction({
      action: "post-save",
      post: {
        ...form,
        tags: form.tags.split(/[,،]/).map((t) => t.trim()).filter(Boolean),
        pros: form.pros.split("\n").map((t) => t.trim()).filter(Boolean),
        cons: form.cons.split("\n").map((t) => t.trim()).filter(Boolean),
        reviewScore: form.kind === "review" ? form.reviewScore : null,
      },
    });
    setSaving(false);
    if (ok) setEditorOpen(false);
  };

  const filtered = posts.filter((p) => {
    if (statusFilter === "published" && p.status !== "published") return false;
    if (statusFilter === "draft" && p.status !== "draft") return false;
    if (search && !`${p.title} ${p.slug} ${p.authorName}`.includes(search)) return false;
    return true;
  });

  return (
    <div>
      <ModuleHeader
        title="بلاگ و محتوا"
        description="مجله فروشگاه به سبک زومیت (خبر و تحلیل) و زومگ (ریویو با امتیاز) — نوشته‌ها، دسته‌ها، نظرات و تنظیمات"
        action={
          <Button onClick={() => openEditor()} disabled={cats.length === 0}>
            <Plus className="w-4 h-4" /> نوشته جدید
          </Button>
        }
      />

      {cats.length === 0 && !loading && (
        <div className="rounded-xl border border-digi/30 bg-digi/5 p-4 mb-4 text-[13px] leading-6">
          هنوز دسته‌بندی‌ای ندارید. اول از تب «دسته‌ها» چند دسته بسازید (مثل: اخبار فناوری، موبایل، گیمینگ)، بعد نوشته اضافه کنید.
        </div>
      )}

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
        <KpiCard title="کل نوشته‌ها" value={fa(stats.total)} icon={FileText} tone="digi" hint={`${fa(stats.published)} منتشرشده · ${fa(stats.drafts)} پیش‌نویس`} />
        <KpiCard title="مجموع بازدید" value={fa(stats.totalViews)} icon={Eye} tone="green" hint="از انتشار بلاگ تا امروز" />
        <KpiCard title="نظرات" value={fa(stats.totalComments)} icon={MessageSquare} tone="amber" hint={`${fa(stats.pendingComments)} در انتظار تأیید`} />
        <KpiCard title="شاخص‌ها" value={fa(stats.featured)} icon={Star} tone="violet" hint="نوشته‌های صفحه نخست مجله" />
      </div>

      <Tabs defaultValue="posts" dir="rtl">
        <TabsList className="mb-4">
          <TabsTrigger value="posts"><Newspaper className="w-4 h-4 ml-1.5" /> نوشته‌ها</TabsTrigger>
          <TabsTrigger value="cats"><Gamepad2 className="w-4 h-4 ml-1.5" /> دسته‌ها</TabsTrigger>
          <TabsTrigger value="comments">
            <MessageSquare className="w-4 h-4 ml-1.5" /> نظرات
            {stats.pendingComments > 0 && <Badge className="mr-1 h-4 px-1 text-[9px] bg-digi">{fa(stats.pendingComments)}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="settings"><Settings2 className="w-4 h-4 ml-1.5" /> تنظیمات</TabsTrigger>
        </TabsList>

        {/* ================= نوشته‌ها ================= */}
        <TabsContent value="posts">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجو در عنوان یا نویسنده…" className="pr-9" />
            </div>
            {["all", "published", "draft"].map((f) => (
              <Button key={f} size="sm" variant={statusFilter === f ? "default" : "outline"} onClick={() => setStatusFilter(f)}>
                {f === "all" ? "همه" : f === "published" ? "منتشرشده" : "پیش‌نویس"}
              </Button>
            ))}
          </div>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState text="نوشته‌ای نیست — اولین نوشته را بسازید!" />
          ) : (
            <div className="rounded-xl border border-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-secondary/50 text-xs text-muted-foreground">
                  <tr>
                    <th className="text-right py-3 px-3 font-medium">نوشته</th>
                    <th className="text-right py-3 px-3 font-medium hidden md:table-cell">دسته</th>
                    <th className="text-right py-3 px-3 font-medium hidden lg:table-cell">نوع</th>
                    <th className="text-right py-3 px-3 font-medium">بازدید</th>
                    <th className="text-right py-3 px-3 font-medium hidden md:table-cell">نظرات</th>
                    <th className="text-right py-3 px-3 font-medium">وضعیت</th>
                    <th className="text-left py-3 px-3 font-medium">عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((p) => (
                    <tr key={p.id} className="border-t border-border hover:bg-secondary/30">
                      <td className="py-2.5 px-3 max-w-[280px]">
                        <div className="flex items-center gap-2.5">
                          <div className="w-11 h-11 rounded-lg overflow-hidden bg-secondary shrink-0">
                            {p.coverImage ? (
                              <img src={p.coverImage} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <div className="w-full h-full grid place-items-center"><ImageIcon className="w-4 h-4 text-muted-foreground" /></div>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold truncate">{p.pinned && <Pin className="w-3 h-3 inline ml-1 text-digi" />}{p.title}</div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {p.authorName} · {formatDate(p.publishedAt)}
                              {p.reviewScore != null && <span className="mr-1.5 text-emerald-600 dark:text-emerald-400 font-bold">امتیاز {fa(p.reviewScore)}</span>}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 hidden md:table-cell">
                        {p.category && <span className="px-2 py-0.5 rounded-md text-[11px] font-bold text-white" style={{ background: p.category.color }}>{p.category.title}</span>}
                      </td>
                      <td className="py-2.5 px-3 hidden lg:table-cell text-[12px]">{KIND_OPTIONS.find((k) => k.id === p.kind)?.label.split(" ")[0] || p.kind}</td>
                      <td className="py-2.5 px-3 tabular-nums text-[12px]">{fa(p.views)}</td>
                      <td className="py-2.5 px-3 tabular-nums text-[12px] hidden md:table-cell">{fa(p.commentCount)}</td>
                      <td className="py-2.5 px-3">
                        <Badge variant="secondary" className={cn("text-[11px]", p.status === "published" ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/10 text-amber-600 dark:text-amber-400")}>
                          {p.status === "published" ? "منتشرشده" : "پیش‌نویس"}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center justify-end gap-1">
                          <Button variant="ghost" size="icon" className="h-8 w-8" title={p.isFeatured ? "حذف از شاخص‌ها" : "شاخص کردن"} onClick={() => doAction({ action: "post-feature", id: p.id })}>
                            <Star className={cn("w-4 h-4", p.isFeatured ? "fill-amber-400 text-amber-400" : "text-muted-foreground")} />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" title={p.status === "published" ? "تبدیل به پیش‌نویس" : "انتشار"} onClick={() => doAction({ action: "post-toggle", id: p.id })}>
                            {p.status === "published" ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4 text-emerald-500" />}
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="ویرایش" onClick={() => openEditor(p)}>
                            <Pencil className="w-4 h-4" />
                          </Button>
                          <Button
                            variant="ghost" size="icon" className="h-8 w-8 hover:text-digi" title="حذف"
                            onClick={() => {
                              if (confirm(`«${p.title}» حذف شود؟ نظراتش هم حذف می‌شوند.`)) doAction({ action: "post-delete", id: p.id });
                            }}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        {/* ================= دسته‌ها ================= */}
        <TabsContent value="cats">
          <CategoriesTab cats={cats} onSave={(c) => doAction({ action: "cat-save", category: c })} onDelete={(id) => doAction({ action: "cat-delete", id })} />
        </TabsContent>

        {/* ================= نظرات ================= */}
        <TabsContent value="comments">
          {comments.length === 0 ? (
            <EmptyState text="نظری برای نوشته‌ها ثبت نشده است." />
          ) : (
            <div className="flex flex-col gap-2.5">
              {comments.map((c) => (
                <div key={c.id} className={cn("rounded-xl border p-4 flex flex-col gap-2", c.approved ? "border-border bg-card" : "border-amber-500/40 bg-amber-500/5")}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 text-[12px]">
                      <span className="font-bold">{c.user?.name || "کاربر"}</span>
                      <span className="text-muted-foreground">روی «{c.post?.title}»</span>
                      <span className="text-muted-foreground">· {formatDate(c.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" className="h-7 w-7" title={c.approved ? "پنهان کردن" : "تأیید"} onClick={() => doAction({ action: "comment-approve", id: c.id, approved: !c.approved })}>
                        {c.approved ? <EyeOff className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />}
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 hover:text-digi" title="حذف" onClick={() => doAction({ action: "comment-delete", id: c.id })}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                  <p className="text-[13px] leading-6">{c.body}</p>
                  {!c.approved && <Badge className="w-fit text-[10px] bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30">در انتظار تأیید</Badge>}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ================= تنظیمات ================= */}
        <TabsContent value="settings">
          <div className="rounded-xl border border-border bg-card p-5 flex flex-col gap-5 max-w-xl">
            <div>
              <Label>عنوان مجله (هدر صفحه بلاگ)</Label>
              <Input value={settings.blogTitle} onChange={(e) => setSettings({ ...settings, blogTitle: e.target.value })} className="mt-1.5" />
            </div>
            <div>
              <Label>تعداد نوشته در هر صفحه</Label>
              <Input
                type="number" min={4} max={24}
                value={settings.postsPerPage}
                onChange={(e) => setSettings({ ...settings, postsPerPage: parseInt(e.target.value, 10) || 12 })}
                className="mt-1.5"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg bg-secondary/50 p-3">
              <div>
                <div className="text-sm font-bold">نمایش تیزر بلاگ در صفحه اصلی</div>
                <div className="text-[11px] text-muted-foreground mt-0.5">بخش «آخرین مطالب مجله» زیر جدیدترین کالاها</div>
              </div>
              <Switch checked={settings.showOnHome} onCheckedChange={(v) => setSettings({ ...settings, showOnHome: v })} />
            </div>
            <Button className="w-fit" onClick={() => doAction({ action: "settings-save", settings })}>
              <Save className="w-4 h-4" /> ذخیره تنظیمات
            </Button>
          </div>
        </TabsContent>
      </Tabs>

      {/* ================= دیالوگ ویرایشگر نوشته ================= */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto custom-scroll">
          <DialogHeader>
            <DialogTitle>{form.id ? "ویرایش نوشته" : "نوشته جدید"}</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2">
                <Label>عنوان *</Label>
                <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثلاً: بررسی گوشی X Pro؛ غول‌آخر میان‌رده‌ها" className="mt-1.5" />
              </div>
              <div>
                <Label>اسلاگ (آدرس — انگلیسی)</Label>
                <Input dir="ltr" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="x-pro-review" className="mt-1.5 text-left" />
              </div>
              <div>
                <Label>نویسنده</Label>
                <Input value={form.authorName} onChange={(e) => setForm({ ...form, authorName: e.target.value })} placeholder="تحریریه دیجی‌استور" className="mt-1.5" />
              </div>
              <div className="sm:col-span-2">
                <Label>روتیتر / زیرعنوان</Label>
                <Input value={form.subtitle} onChange={(e) => setForm({ ...form, subtitle: e.target.value })} className="mt-1.5" />
              </div>
              <div className="sm:col-span-2">
                <Label>خلاصه (کارت‌ها و سئو)</Label>
                <Textarea rows={2} value={form.excerpt} onChange={(e) => setForm({ ...form, excerpt: e.target.value })} className="mt-1.5" />
              </div>
            </div>

            {/* کاور */}
            <div>
              <Label>تصویر کاور</Label>
              <div className="flex items-center gap-3 mt-1.5">
                <div className="w-28 h-16 rounded-lg overflow-hidden bg-secondary border border-border shrink-0">
                  {form.coverImage ? (
                    <img src={form.coverImage} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full grid place-items-center"><ImageIcon className="w-4 h-4 text-muted-foreground" /></div>
                  )}
                </div>
                <Button variant="outline" size="sm" onClick={() => setMediaOpen(true)}>
                  <ImageIcon className="w-4 h-4" /> انتخاب از کتابخانه
                </Button>
                {form.coverImage && (
                  <Button variant="ghost" size="sm" className="text-digi" onClick={() => setForm({ ...form, coverImage: "" })}>
                    <XCircle className="w-4 h-4" /> حذف
                  </Button>
                )}
              </div>
            </div>

            {/* دسته + نوع */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>دسته‌بندی *</Label>
                <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
                  <SelectTrigger className="mt-1.5"><SelectValue placeholder="انتخاب…" /></SelectTrigger>
                  <SelectContent>
                    {cats.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.icon} {c.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>نوع محتوا</Label>
                <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v })}>
                  <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {KIND_OPTIONS.map((k) => (
                      <SelectItem key={k.id} value={k.id}>{k.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label>برچسب‌ها (با ویرگول جدا کنید)</Label>
                <Input value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="موبایل، سامسونگ، بررسی" className="mt-1.5" />
              </div>
              {form.kind === "video" && (
                <div className="sm:col-span-2">
                  <Label>لینک ویدیو (آپارات یا…)</Label>
                  <Input dir="ltr" value={form.videoUrl} onChange={(e) => setForm({ ...form, videoUrl: e.target.value })} placeholder="https://www.aparat.com/v/xxxxx" className="mt-1.5 text-left" />
                </div>
              )}
            </div>

            {/* ریویو */}
            {form.kind === "review" && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 flex flex-col gap-4">
                <div className="text-sm font-extrabold flex items-center gap-2">
                  <Star className="w-4 h-4 text-emerald-500" /> جعبه امتیاز ریویو (سبک زومگ)
                </div>
                <div>
                  <div className="flex items-center justify-between text-sm mb-2">
                    <Label className="!text-current">امتیاز نهایی از ۱۰۰</Label>
                    <span className="font-black text-lg">{fa(form.reviewScore)}</span>
                  </div>
                  <Slider
                    dir="ltr"
                    min={0} max={100} step={1}
                    value={[form.reviewScore]}
                    onValueChange={([v]) => setForm({ ...form, reviewScore: v })}
                  />
                </div>
                <div>
                  <Label>حکم نهایی (یک جمله)</Label>
                  <Input value={form.reviewVerdict} onChange={(e) => setForm({ ...form, reviewVerdict: e.target.value })} placeholder="مثلاً: بهترین خرید میان‌رده؛ فقط دوربینش عادی است." className="mt-1.5" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label>نقاط قوت (هر خط یک مورد)</Label>
                    <Textarea dir="rtl" rows={4} value={form.pros} onChange={(e) => setForm({ ...form, pros: e.target.value })} className="mt-1.5" />
                  </div>
                  <div>
                    <Label>نقاط ضعف (هر خط یک مورد)</Label>
                    <Textarea dir="rtl" rows={4} value={form.cons} onChange={(e) => setForm({ ...form, cons: e.target.value })} className="mt-1.5" />
                  </div>
                </div>
              </div>
            )}

            {/* محتوا — ویرایشگر پیشرفته */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <Label>محتوای نوشته</Label>
                <span className="text-[11px] text-muted-foreground">ویرایشگر پیشرفته — هدینگ، لیست، جدول، تصویر، رنگ و لینک</span>
              </div>
              <RichEditor
                value={form.content}
                onChange={(html) => setForm({ ...form, content: html })}
                placeholder="متن مقاله را از اینجا شروع کنید… برای تیتر از دکمه H2 استفاده کنید"
                minHeight={340}
              />
            </div>

            {/* ===== سئو و خوانایی — پنل Yoast-گونه زیر ادیتور ===== */}
            <details className="group rounded-xl border border-digi/25 bg-digi/[0.03] overflow-hidden" open>
              <summary className="flex items-center justify-between cursor-pointer select-none px-4 py-3 hover:bg-digi/5 transition-colors">
                <span className="text-sm font-bold flex items-center gap-2">
                  <Search className="w-4 h-4 text-digi" />
                  سئو و خوانایی
                  <span className="text-[10px] font-normal text-muted-foreground">— مثل Yoast SEO وردپرس؛ حین نوشتن زنده تحلیل می‌کند</span>
                </span>
                <ChevronDown className="w-4 h-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="p-4 pt-0">
                <SeoPanel
                  title={form.seoTitle || form.title}
                  description={form.seoDescription || form.excerpt || form.subtitle}
                  slug={form.slug || undefined}
                  content={form.content}
                  focusKeyword={form.focusKeyword}
                  onKeywordChange={(kw) => setForm({ ...form, focusKeyword: kw })}
                  onTitleChange={(t) => setForm({ ...form, seoTitle: t === form.title ? "" : t })}
                  onDescriptionChange={(d) => setForm({ ...form, seoDescription: d })}
                  kind="post"
                  compact
                />
              </div>
            </details>

            {/* تنظیمات انتشار */}
            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-lg bg-secondary/50 p-3">
                <div className="text-[13px] font-bold">نمایش فوری</div>
                <Switch checked={form.status === "published"} onCheckedChange={(v) => setForm({ ...form, status: v ? "published" : "draft" })} />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-secondary/50 p-3">
                <div className="text-[13px] font-bold">نمایش در هیرو مجله</div>
                <Switch checked={form.isFeatured} onCheckedChange={(v) => setForm({ ...form, isFeatured: v })} />
              </div>
              <div className="flex items-center justify-between rounded-lg bg-secondary/50 p-3">
                <div className="text-[13px] font-bold">سنجاق در بالای فهرست</div>
                <Switch checked={form.pinned} onCheckedChange={(v) => setForm({ ...form, pinned: v })} />
              </div>
              <div>
                <Label className="text-[13px]">زمان مطالعه (دقیقه)</Label>
                <Input type="number" min={1} max={60} value={form.readingMinutes} onChange={(e) => setForm({ ...form, readingMinutes: parseInt(e.target.value, 10) || 5 })} className="mt-1.5" />
              </div>
            </div>

            <div className="flex items-center gap-2 justify-end sticky bottom-0 bg-background/80 backdrop-blur py-2">
              <Button variant="outline" onClick={() => setEditorOpen(false)}>انصراف</Button>
              <Button onClick={savePost} disabled={saving}>
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                {form.id ? "ذخیره تغییرات" : "انتشار نوشته"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* انتخاب کاور از کتابخانه */}
      <MediaPickerDialog
        open={mediaOpen}
        onOpenChange={setMediaOpen}
        mode="admin"
        onSelect={(url) => setForm((f) => ({ ...f, coverImage: url }))}
      />
    </div>
  );
}

/* ================================================================
   تب دسته‌بندی‌ها
   ================================================================ */
function CategoriesTab({
  cats, onSave, onDelete,
}: {
  cats: Cat[];
  onSave: (c: Partial<Cat> & { title: string }) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [form, setForm] = useState({ id: "", title: "", slug: "", icon: "📰", color: "#ef4056", kind: "news", sortOrder: 0, active: true });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!form.title.trim()) return toast.error("عنوان دسته الزامی است");
    setSaving(true);
    const ok = await onSave(form);
    setSaving(false);
    if (ok) setForm({ id: "", title: "", slug: "", icon: "📰", color: "#ef4056", kind: "news", sortOrder: 0, active: true });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4">
      <div className="flex flex-col gap-2.5">
        {cats.map((c) => (
          <div key={c.id} className="rounded-xl border border-border bg-card p-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-lg grid place-items-center text-lg" style={{ background: `${c.color}22`, color: c.color }}>{c.icon}</span>
              <div>
                <div className="font-bold text-sm">{c.title} {!c.active && <Badge variant="secondary" className="text-[9px] mr-1">غیرفعال</Badge>}</div>
                <div className="text-[11px] text-muted-foreground">
                  {c.kind === "gaming" ? "گیمینگ" : c.kind === "review" ? "ریویو" : "خبری"} · {fa(c.postCount)} نوشته · slug: <span dir="ltr">{c.slug}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="h-8 w-8" title="ویرایش" onClick={() => setForm({ ...c })}>
                <Pencil className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost" size="icon" className="h-8 w-8 hover:text-digi" title="حذف"
                onClick={() => {
                  if (confirm(`دسته «${c.title}» حذف شود؟ نوشته‌هایش به اولین دسته دیگر منتقل می‌شوند.`)) onDelete(c.id);
                }}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>
        ))}
        {cats.length === 0 && <EmptyState text="دسته‌ای ساخته نشده — از فرم کناری اولین دسته را بسازید." />}
      </div>

      <div className="rounded-xl border border-border bg-card p-4 flex flex-col gap-3 h-fit lg:sticky lg:top-4">
        <h4 className="font-extrabold text-sm">{form.id ? "ویرایش دسته" : "دسته جدید"}</h4>
        <div>
          <Label>عنوان *</Label>
          <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="مثلاً: گیمینگ" className="mt-1.5" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>اسلاگ</Label>
            <Input dir="ltr" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} placeholder="gaming" className="mt-1.5 text-left" />
          </div>
          <div>
            <Label>آیکن (ایموجی)</Label>
            <Input value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })} className="mt-1.5" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>رنگ برچسب</Label>
            <Input dir="ltr" type="color" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} className="mt-1.5 h-10 p-1 text-left" />
          </div>
          <div>
            <Label>ترتیب</Label>
            <Input type="number" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: parseInt(e.target.value, 10) || 0 })} className="mt-1.5" />
          </div>
        </div>
        <div>
          <Label>جنس دسته</Label>
          <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v })}>
            <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="news">خبری (زومیت)</SelectItem>
              <SelectItem value="gaming">گیمینگ (زومگ)</SelectItem>
              <SelectItem value="review">ریویو</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center justify-between rounded-lg bg-secondary/50 p-3">
          <span className="text-[13px] font-bold">فعال</span>
          <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
        </div>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={submit} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {form.id ? "ذخیره" : "افزودن دسته"}
          </Button>
          {form.id && (
            <Button variant="outline" onClick={() => setForm({ id: "", title: "", slug: "", icon: "📰", color: "#ef4056", kind: "news", sortOrder: 0, active: true })}>
              انصراف
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
