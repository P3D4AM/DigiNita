"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity, BadgeCheck, CheckCircle2, ExternalLink, FileText, Gauge, Globe, Loader2,
  Package, RefreshCw, Save, Search, Settings2, ShieldCheck, Sparkles, Target, TrendingUp, XCircle,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch } from "@/store/useAdmin";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { KpiCard, ModuleHeader, TableSkeleton, EmptyState } from "@/components/admin/shared";
import { SeoPanel } from "@/components/admin/SeoPanel";
import { analyzeSeo } from "@/lib/seo-analyzer";
import { toast } from "sonner";

/* ================================================================
   ماژول سئو — مشابه Yoast SEO وردپرس
   ۱) تحلیل محتوا: امتیاز زنده همه نوشته‌ها/محصولات/صفحات + ادیت سئو
   ۲) تنظیمات سراسری: متای خانه، og-image، وریفیکیشن سرچ‌کنسول
   ۳) وضعیت فنی: سلامت sitemap/robots/اسکیما + شمارش ایندکس‌پذیرها
   ================================================================ */

interface SeoItem {
  type: "post" | "product" | "page";
  id: string;
  title: string;
  slug: string;
  content: string;
  excerpt: string;
  seoTitle: string;
  seoDescription: string;
  focusKeyword: string;
  status: string;
}

interface SeoSettingsState {
  separator: string;
  homeTitle: string;
  homeDescription: string;
  ogImage: string;
  googleVerification: string;
  bingVerification: string;
  yandexVerification: string;
  titleTemplate: string;
}

interface TechState {
  categories: number;
  sellers: number;
  media: number;
  mediaNoAlt: number;
  postsNoKeyword: number;
  postsNoSeoDesc: number;
  productsNoMeta: number;
  productsNoKeyword: number;
}

const TYPE_LABEL: Record<SeoItem["type"], string> = {
  post: "نوشته مجله",
  product: "محصول",
  page: "صفحه",
};

/** امتیاز سریع برای بج کنار هر آیتم — بدون نمایش چک‌ها */
function quickScore(item: SeoItem): number {
  const r = analyzeSeo({
    title: item.seoTitle || item.title,
    description: item.seoDescription || item.excerpt,
    slug: item.slug,
    content: item.content,
    focusKeyword: item.focusKeyword,
    kind: item.type === "post" ? "post" : item.type === "product" ? "product" : "page",
  });
  return r.score;
}

function ScoreBadge({ score }: { score: number }) {
  return (
    <span
      className={cn(
        "text-[10px] font-bold rounded-full px-2 py-0.5 text-white shrink-0",
        score >= 75 ? "bg-emerald-500" : score >= 50 ? "bg-amber-500" : "bg-rose-500"
      )}
    >
      {fa(score)}
    </span>
  );
}

export function SeoModule() {
  const user = useAuth((s) => s.user);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savingItem, setSavingItem] = useState(false);

  const [posts, setPosts] = useState<SeoItem[]>([]);
  const [products, setProducts] = useState<SeoItem[]>([]);
  const [pages, setPages] = useState<SeoItem[]>([]);
  const [tech, setTech] = useState<TechState | null>(null);
  const [settings, setSettings] = useState<SeoSettingsState | null>(null);

  /* انتخاب محتوا در تب تحلیل */
  const [contentType, setContentType] = useState<"post" | "product" | "page">("post");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  /* نسخه ادیت‌شونده آیتم انتخابی */
  const [draft, setDraft] = useState<SeoItem | null>(null);

  /* تست‌های فنی زنده */
  const [liveChecks, setLiveChecks] = useState<{ name: string; ok: boolean; detail: string }[]>([]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)("/api/admin/seo");
      setPosts(d.posts || []);
      setProducts(d.products || []);
      setPages(d.pages || []);
      setTech(d.tech || null);
      setSettings(d.settings);
    } catch (e: any) {
      toast.error(e.message || "خطا در دریافت داده‌ها");
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  /* تست زنده فایل‌های سئو */
  const runLiveChecks = useCallback(async () => {
    const checks: { name: string; ok: boolean; detail: string }[] = [];
    try {
      const r = await fetch("/sitemap.xml");
      const xml = await r.text();
      const count = (xml.match(/<url>/g) || []).length;
      checks.push({ name: "sitemap.xml", ok: r.ok && count > 0, detail: r.ok ? `${fa(count)} آدرس` : `HTTP ${r.status}` });
    } catch {
      checks.push({ name: "sitemap.xml", ok: false, detail: "دسترسی نشد" });
    }
    try {
      const r = await fetch("/robots.txt");
      const txt = await r.text();
      checks.push({ name: "robots.txt", ok: r.ok && txt.includes("Sitemap:"), detail: r.ok ? "شامل مسیر sitemap" : "ناقص" });
    } catch {
      checks.push({ name: "robots.txt", ok: false, detail: "دسترسی نشد" });
    }
    try {
      const r = await fetch("/");
      const html = await r.text();
      checks.push({ name: "متادیتای صفحه اصلی", ok: /og:title/.test(html), detail: /og:title/.test(html) ? "OG tags فعال" : "OG tags یافت نشد" });
      checks.push({ name: "اسکیمای JSON-LD", ok: /application\/ld\+json/.test(html), detail: /application\/ld\+json/.test(html) ? "حاضر" : "یافت نشد" });
      checks.push({ name: "کانونیکال", ok: /rel="canonical"/.test(html), detail: /rel="canonical"/.test(html) ? "فعال" : "یافت نشد" });
    } catch {
      checks.push({ name: "صفحه اصلی", ok: false, detail: "دسترسی نشد" });
    }
    setLiveChecks(checks);
  }, []);

  const items = contentType === "post" ? posts : contentType === "product" ? products : pages;

  const filtered = useMemo(() => {
    if (!search.trim()) return items;
    return items.filter((i) => i.title.includes(search) || i.focusKeyword.includes(search));
  }, [items, search]);

  const selectItem = (item: SeoItem) => {
    setSelectedId(item.id);
    setDraft({ ...item });
  };

  const saveItem = async () => {
    if (!user || !draft) return;
    setSavingItem(true);
    try {
      const d = await adminFetch(user)("/api/admin/seo", {
        method: "PUT",
        body: JSON.stringify({
          type: draft.type,
          id: draft.id,
          focusKeyword: draft.focusKeyword,
          seoTitle: draft.seoTitle,
          seoDescription: draft.seoDescription,
        }),
      });
      toast.success(d.message || "ذخیره شد");
      /* به‌روزرسانی محلی */
      const patch = (arr: SeoItem[]) => arr.map((x) => (x.id === draft.id && x.type === draft.type ? { ...x, ...draft } : x));
      if (draft.type === "post") setPosts(patch);
      if (draft.type === "product") setProducts(patch);
      if (draft.type === "page") setPages(patch);
    } catch (e: any) {
      toast.error(e.message || "خطا در ذخیره");
    } finally {
      setSavingItem(false);
    }
  };

  const saveSettings = async () => {
    if (!user || !settings) return;
    setSavingSettings(true);
    try {
      const d = await adminFetch(user)("/api/admin/seo", {
        method: "POST",
        body: JSON.stringify(settings),
      });
      toast.success(d.message || "ذخیره شد");
    } catch (e: any) {
      toast.error(e.message || "خطا در ذخیره");
    } finally {
      setSavingSettings(false);
    }
  };

  /* امتیازهای سریع همه آیتم‌ها — فقط وقتی لیست آماده است */
  const scores = useMemo(() => {
    const map = new Map<string, number>();
    for (const it of items) map.set(it.id, quickScore(it));
    return map;
  }, [items]);

  const avgScore = items.length > 0
    ? Math.round([...scores.values()].reduce((a, b) => a + b, 0) / items.length)
    : 0;

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="سئو و بهینه‌سازی موتور جستجو"
        description="دستیار سئوی دیجی‌استور — تحلیل زنده محتوا، امتیاز Yoast-گونه، تنظیمات سراسری و سلامت فنی؛ مثل Yoast SEO برای وردپرس"
        action={(
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs" onClick={load} disabled={loading}>
              <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
              بروزرسانی
            </Button>
            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noopener"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border text-xs hover:bg-secondary"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              sitemap
            </a>
          </div>
        )}
      />

      <Tabs defaultValue="analyze" dir="rtl">
        <TabsList className="w-full justify-start overflow-x-auto no-scrollbar h-auto p-1 mb-1">
          <TabsTrigger value="analyze" className="text-xs gap-1.5 px-3"><Target className="w-3.5 h-3.5" /> تحلیل محتوا</TabsTrigger>
          <TabsTrigger value="settings" className="text-xs gap-1.5 px-3"><Settings2 className="w-3.5 h-3.5" /> تنظیمات سراسری</TabsTrigger>
          <TabsTrigger value="tech" className="text-xs gap-1.5 px-3"><ShieldCheck className="w-3.5 h-3.5" /> وضعیت فنی</TabsTrigger>
        </TabsList>

        {/* ================= تب ۱: تحلیل محتوا ================= */}
        <TabsContent value="analyze" className="pt-3">
          {loading ? (
            <div className="p-5"><TableSkeleton rows={6} cols={4} /></div>
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-[380px_1fr] gap-4">
              {/* ستون فهرست */}
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-1.5">
                  {(["post", "product", "page"] as const).map((t) => {
                    const count = t === "post" ? posts.length : t === "product" ? products.length : pages.length;
                    return (
                      <button
                        key={t}
                        onClick={() => { setContentType(t); setSelectedId(null); setDraft(null); }}
                        className={cn(
                          "rounded-xl border px-2 py-2.5 text-[11px] font-bold transition-colors flex flex-col items-center gap-1",
                          contentType === t ? "digi-gradient text-white border-transparent" : "border-border text-muted-foreground hover:text-foreground hover:bg-secondary/50"
                        )}
                      >
                        {t === "post" ? <FileText className="w-4 h-4" /> : t === "product" ? <Package className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
                        {TYPE_LABEL[t]}
                        <span className={cn("text-[10px] font-normal", contentType === t ? "text-white/80" : "text-muted-foreground")}>
                          {fa(count)} مورد
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="جستجو در عنوان یا کلیدواژه…"
                    className="h-9 text-xs pr-9"
                  />
                </div>

                <div className="rounded-xl border border-border bg-card overflow-hidden">
                  <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-border bg-secondary/40">
                    <span className="text-[11px] font-bold">
                      {TYPE_LABEL[contentType]}ها ({fa(filtered.length)})
                    </span>
                    <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
                      <TrendingUp className="w-3 h-3" />
                      میانگین: {fa(avgScore)}
                    </span>
                  </div>
                  <div className="max-h-[520px] overflow-y-auto custom-scroll divide-y divide-border/50">
                    {filtered.length === 0 ? (
                      <EmptyState text="موردی یافت نشد" />
                    ) : filtered.map((it) => (
                      <button
                        key={it.id}
                        onClick={() => selectItem(it)}
                        className={cn(
                          "w-full text-right px-3.5 py-3 hover:bg-secondary/50 transition-colors flex items-start gap-2.5",
                          selectedId === it.id && "bg-digi/5 border-e-2 border-digi"
                        )}
                      >
                        <ScoreBadge score={scores.get(it.id) ?? 0} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium truncate">{it.title}</span>
                          <span className="block text-[10px] text-muted-foreground mt-0.5 truncate">
                            {it.focusKeyword ? `🔑 ${it.focusKeyword}` : "کلیدواژه ندارد"}
                            {it.status === "draft" && " — پیش‌نویس"}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* ستون تحلیل */}
              <div>
                {draft ? (
                  <div className="space-y-4">
                    <div className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] bg-digi/10 text-digi rounded-full px-2 py-0.5 font-bold">{TYPE_LABEL[draft.type]}</span>
                          {draft.status === "draft" && <span className="text-[10px] bg-amber-500/10 text-amber-600 rounded-full px-2 py-0.5 font-bold">پیش‌نویس — noindex</span>}
                        </div>
                        <h3 className="text-sm font-bold mt-1.5 truncate">{draft.title}</h3>
                        <p className="text-[11px] text-muted-foreground font-mono mt-0.5" dir="ltr">
                          {draft.type === "product" ? `/product/${draft.id}` : draft.type === "post" ? `/post/${draft.slug}` : `/p/${draft.slug}`}
                        </p>
                      </div>
                      <Button onClick={saveItem} disabled={savingItem} className="digi-gradient text-white hover:opacity-90 gap-1.5 h-9 text-xs shrink-0">
                        {savingItem ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                        ذخیره سئو
                      </Button>
                    </div>

                    <SeoPanel
                      title={draft.seoTitle || draft.title}
                      description={draft.seoDescription || draft.excerpt}
                      slug={draft.type === "product" ? undefined : draft.slug}
                      content={draft.content}
                      focusKeyword={draft.focusKeyword}
                      onKeywordChange={(kw) => setDraft({ ...draft, focusKeyword: kw })}
                      onTitleChange={(t) => setDraft({ ...draft, seoTitle: t })}
                      onDescriptionChange={(d) => setDraft({ ...draft, seoDescription: d })}
                      kind={draft.type === "post" ? "post" : draft.type === "product" ? "product" : "page"}
                      siteUrl="digistore.ir"
                    />
                  </div>
                ) : (
                  <div className="h-full min-h-[360px] grid place-items-center rounded-xl border border-dashed border-border">
                    <div className="text-center space-y-2.5 px-6">
                      <div className="w-14 h-14 rounded-2xl bg-digi/10 grid place-items-center mx-auto">
                        <Target className="w-7 h-7 text-digi" />
                      </div>
                      <p className="text-sm font-bold">یک {TYPE_LABEL[contentType]} انتخاب کنید</p>
                      <p className="text-[11px] text-muted-foreground leading-5 max-w-xs">
                        امتیاز سئو و خوانایی به‌صورت زنده محاسبه می‌شود؛ کلیدواژه کانونی و متاهای هر محتوا را همین‌جا ویرایش و ذخیره کنید.
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </TabsContent>

        {/* ================= تب ۲: تنظیمات سراسری ================= */}
        <TabsContent value="settings" className="pt-3">
          {loading || !settings ? (
            <div className="p-5"><TableSkeleton rows={5} cols={3} /></div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                <h3 className="text-sm font-bold flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-digi" />
                  متادیتای صفحه اصلی
                </h3>
                <div className="space-y-1.5">
                  <Label className="text-xs">عنوان صفحه اصلی (Home Title)</Label>
                  <Input
                    value={settings.homeTitle}
                    onChange={(e) => setSettings({ ...settings, homeTitle: e.target.value })}
                    placeholder="دیجی‌استور | فروشگاه اینترنتی خرید آنلاین کالای اصل"
                    className="h-9 text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground">خالی = استفاده از پیش‌فرض</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">توضیحات صفحه اصلی</Label>
                  <Textarea
                    rows={3}
                    value={settings.homeDescription}
                    onChange={(e) => setSettings({ ...settings, homeDescription: e.target.value })}
                    placeholder="فروشگاه اینترنتی دیجی‌استور، خرید آنلاین کالای اصل با ارسال سریع…"
                    className="text-[13px]"
                  />
                  <p className="text-[10px] text-muted-foreground">{fa(settings.homeDescription.length)} کاراکتر — پیشنهاد: ۷۰ تا ۱۶۰</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">الگوی عنوان صفحات</Label>
                  <Input
                    dir="ltr"
                    value={settings.titleTemplate}
                    onChange={(e) => setSettings({ ...settings, titleTemplate: e.target.value })}
                    placeholder="%s | دیجی‌استور"
                    className="h-9 text-sm text-left"
                  />
                  <p className="text-[10px] text-muted-foreground" dir="rtl">%s جای عنوان هر صفحه قرار می‌گیرد</p>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">تصویر پیش‌فرض اشتراک‌گذاری (OG Image)</Label>
                  <Input
                    dir="ltr"
                    value={settings.ogImage}
                    onChange={(e) => setSettings({ ...settings, ogImage: e.target.value })}
                    placeholder="/og-image.jpg"
                    className="h-9 text-sm text-left"
                  />
                  <p className="text-[10px] text-muted-foreground">در شبکه‌های اجتماعی (تلگرام/واتساپ/توییتر) نمایش داده می‌شود — ۱۲۰۰×۶۳۰</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-card p-5 space-y-4">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <BadgeCheck className="w-4 h-4 text-digi" />
                    تأیید مالکیت موتورهای جستجو
                  </h3>
                  {[
                    { key: "googleVerification" as const, label: "Google Search Console", hint: "google-site-verification" },
                    { key: "bingVerification" as const, label: "Bing Webmaster", hint: "msvalidate.01" },
                    { key: "yandexVerification" as const, label: "Yandex Webmaster", hint: "yandex-verification" },
                  ].map((v) => (
                    <div className="space-y-1.5" key={v.key}>
                      <Label className="text-xs">{v.label}</Label>
                      <Input
                        dir="ltr"
                        value={settings[v.key]}
                        onChange={(e) => setSettings({ ...settings, [v.key]: e.target.value })}
                        placeholder={v.hint}
                        className="h-9 text-sm text-left"
                      />
                      <p className="text-[10px] text-muted-foreground">مقدار content تگ متا را از پنل موتور جستجو کپی کنید</p>
                    </div>
                  ))}
                </div>

                <div className="rounded-xl border border-digi/25 bg-digi/5 p-4 space-y-2">
                  <p className="text-xs font-bold flex items-center gap-1.5">
                    <Activity className="w-4 h-4 text-digi" />
                    این تنظیمات کجا اعمال می‌شوند؟
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-5">
                    پس از ذخیره، متاهای تأیید در همه صفحات سایت تزریق می‌شوند و صفحه اصلی از عنوان/توضیح/تصویر این بخش
                    استفاده می‌کند. برای گوگل سرچ کنسول: منابع ← sitemap.xml را ثبت کنید.
                  </p>
                </div>

                <Button onClick={saveSettings} disabled={savingSettings} className="w-full digi-gradient text-white hover:opacity-90 gap-1.5">
                  {savingSettings ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  ذخیره تنظیمات سراسری
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        {/* ================= تب ۳: وضعیت فنی ================= */}
        <TabsContent value="tech" className="pt-3">
          {loading ? (
            <div className="p-5"><TableSkeleton rows={4} cols={4} /></div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <KpiCard title="محصولات بدون متا" value={fa(tech?.productsNoMeta ?? 0)} icon={Package} tone={(tech?.productsNoMeta ?? 0) > 0 ? "amber" : "green"} />
                <KpiCard title="نوشته بدون کلیدواژه" value={fa(tech?.postsNoKeyword ?? 0)} icon={FileText} tone={(tech?.postsNoKeyword ?? 0) > 0 ? "amber" : "green"} />
                <KpiCard title="تصاویر بدون alt" value={fa(tech?.mediaNoAlt ?? 0)} icon={Gauge} tone={(tech?.mediaNoAlt ?? 0) > 0 ? "amber" : "green"} />
                <KpiCard title="آدرس‌های قابل ایندکس" value={fa((posts.length || 0) + (products.length || 0) + (tech?.categories ?? 0) + (tech?.sellers ?? 0) + (pages.length || 0) + 10)} icon={Globe} tone="digi" />
              </div>

              <div className="rounded-xl border border-border bg-card p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-bold flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-digi" />
                    تست زنده فایل‌های سئو
                  </h3>
                  <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={runLiveChecks}>
                    <RefreshCw className="w-3.5 h-3.5" />
                    اجرای تست
                  </Button>
                </div>
                {liveChecks.length === 0 ? (
                  <p className="text-[11px] text-muted-foreground">برای بررسی سلامت sitemap، robots.txt و متادیتاهای صفحه اصلی، «اجرای تست» را بزنید.</p>
                ) : (
                  <div className="divide-y divide-border/50">
                    {liveChecks.map((c) => (
                      <div key={c.name} className="flex items-center justify-between py-2.5">
                        <span className="flex items-center gap-2 text-xs font-medium">
                            {c.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-500" /> : <XCircle className="w-4 h-4 text-rose-500" />}
                            {c.name}
                        </span>
                        <span className={cn("text-[11px]", c.ok ? "text-emerald-600" : "text-rose-600")}>{c.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border bg-card p-5">
                <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
                  <BadgeCheck className="w-4 h-4 text-digi" />
                  قابلیت‌های فعال سئوی دیجی‌استور
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    "نقشه سایت داینامیک (sitemap.xml) با همه محصولات/مقالات/دسته‌ها",
                    "robots.txt هوشمند — صفحات خصوصی noindex",
                    "اسکیمای JSON-LD: Product / BlogPosting / BreadcrumbList / Store",
                    "کنونیکال و OG/Twitter cards در همه صفحات",
                    "متادیتای SSR برای مقالات و صفحات (seoTitle/seoDescription)",
                    "بردکرامب ساختاریافته با ریچ‌اسنیپت گوگل",
                    "فیلترهای faceted با canonical امن (بدون محتوای تکراری)",
                    "تحلیل سئو و خوانایی Yoast-گونه با کلیدواژه کانونی",
                  ].map((f) => (
                    <div key={f} className="flex items-start gap-2 text-[11px] text-muted-foreground leading-5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      {f}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border bg-secondary/40 p-4 flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold">ابزارهای پیشنهادی گوگل:</span>
                {[
                  { label: "Rich Results Test", href: "https://search.google.com/test/rich-results" },
                  { label: "PageSpeed Insights", href: "https://pagespeed.web.dev/" },
                  { label: "Search Console", href: "https://search.google.com/search-console" },
                ].map((t) => (
                  <a
                    key={t.href}
                    href={t.href}
                    target="_blank"
                    rel="noopener"
                    className="inline-flex items-center gap-1 text-[11px] rounded-full border border-border bg-card px-3 py-1.5 hover:border-digi hover:text-digi transition-colors"
                  >
                    {t.label}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
