"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Check, Copy, FolderOpen, Image as ImageIcon, Images, Link2, Loader2, Search, Trash2, Upload,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { authFetch } from "@/lib/apiClient";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { KpiCard, ModuleHeader, EmptyState } from "@/components/admin/shared";
import { toast } from "sonner";
import type { MediaAssetItem } from "@/lib/types";

/* ================================================================
   کتابخانه تصاویر سایت و محصولات — گالری مرکزی
   افزودن با URL یا آپلود + حذف + کپی لینک + انتخاب راحت در فرم‌ها
   ================================================================ */

const FOLDERS = [
  { id: "all", label: "همه تصاویر" },
  { id: "products", label: "محصولات" },
  { id: "categories", label: "دسته‌بندی‌ها" },
  { id: "banners", label: "بنرها" },
  { id: "general", label: "عمومی" },
];

export function MediaModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refresh = useAdmin((s) => s.refresh);

  const [media, setMedia] = useState<MediaAssetItem[]>([]);
  const [stats, setStats] = useState<{ total: number; products: number; categories: number; banners: number; general: number; usedCount: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [folder, setFolder] = useState("all");
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ search, folder: folder === "all" ? "" : folder });
      const d = await adminFetch(user)(`/api/admin/media?${params}`);
      setMedia(d.media);
      setStats(d.stats);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, search, folder]);

  useEffect(() => {
    const t = setTimeout(load, search ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, tick, search]);

  const addByUrl = async () => {
    if (!url.trim()) return;
    setBusy(true);
    try {
      const d = await adminFetch(user)("/api/admin/media", {
        method: "POST",
        body: JSON.stringify({ action: "add-url", url, title, folder: folder === "all" ? "general" : folder }),
      });
      toast.success(d.message);
      setUrl(""); setTitle("");
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const uploadFile = async (file: File) => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("folder", folder === "all" ? "general" : folder);
      fd.append("title", file.name.replace(/\.[^.]+$/, ""));
      // ⚠️ امنیت: آپلود با JWT Bearer (هدر legacy حذف شد)
      const res = await authFetch("/api/admin/media", {
        method: "POST",
        body: fd,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      toast.success(d.message);
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (m: MediaAssetItem) => {
    if (!confirm(`تصویر «${m.title || m.url.slice(0, 40)}» از کتابخانه حذف شود؟`)) return;
    try {
      const d = await adminFetch(user)(`/api/admin/media?id=${m.id}`, { method: "DELETE" });
      toast.success(d.message);
      setSelected(null);
      refresh();
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  const copyUrl = async (m: MediaAssetItem) => {
    try {
      await navigator.clipboard.writeText(m.url);
      toast.success("لینک تصویر کپی شد");
    } catch {
      toast.error("کپی ناموفق بود");
    }
  };

  return (
    <div className="space-y-5">
      <ModuleHeader
        title="کتابخانه تصاویر"
        description="همه تصاویر سایت و محصولات در یک‌جا — افزودن، حذف و انتخاب آسان"
      />

      {/* KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard title="کل تصاویر" value={fa(stats?.total ?? 0)} icon={Images} tone="digi" />
        <KpiCard title="تصاویر محصولات" value={fa(stats?.products ?? 0)} icon={ImageIcon} tone="violet" />
        <KpiCard title="در استفاده" value={fa(stats?.usedCount ?? 0)} icon={Check} tone="green" />
        <KpiCard title="بنر و عمومی" value={fa((stats?.banners ?? 0) + (stats?.general ?? 0))} icon={FolderOpen} tone="amber" />
      </div>

      {/* نوار ابزار */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-44">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجو بر اساس نام یا لینک…" className="ps-9 h-10 text-sm bg-card" />
        </div>
        <div className="flex items-center gap-1 bg-secondary/50 rounded-full p-1">
          {FOLDERS.map((f) => (
            <button
              key={f.id}
              onClick={() => setFolder(f.id)}
              className={cn(
                "rounded-full px-3 py-2 text-[11px] font-bold transition-colors",
                folder === f.id ? "digi-gradient text-white" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
        <Button
          onClick={() => setAdding(!adding)}
          className="digi-gradient text-white hover:opacity-90 gap-1.5 h-10 text-xs"
        >
          <Plus />
          افزودن تصویر
        </Button>
      </div>

      {/* افزودن تصویر */}
      {adding && (
        <div className="rounded-xl border border-digi/25 bg-digi/5 p-4 space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <Input dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/image.jpg" className="flex-1 min-w-52 h-10 text-xs text-left bg-background" />
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="عنوان (اختیاری)" className="w-44 h-10 text-xs bg-background" />
            <Button onClick={addByUrl} disabled={busy || !url.trim()} className="h-10 digi-gradient text-white hover:opacity-90 text-xs gap-1.5">
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              افزودن با لینک
            </Button>
          </div>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadFile(f);
                e.target.value = "";
              }}
            />
            <Button variant="outline" onClick={() => fileRef.current?.click()} disabled={busy} className="h-10 text-xs gap-1.5">
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              آپلود از سیستم
            </Button>
            <span className="text-[10px] text-muted-foreground">JPG / PNG / WebP / GIF — حداکثر ۵ مگابایت (SVG پذیرفته نمی‌شود)</span>
          </div>
        </div>
      )}

      {/* گالری */}
      <div className="rounded-xl border border-border bg-card p-4">
        {loading ? (
          <div className="grid place-items-center py-20">
            <Loader2 className="w-7 h-7 animate-spin text-digi" />
          </div>
        ) : media.length === 0 ? (
          <EmptyState text="تصویری یافت نشد" />
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-3">
            {media.map((m) => (
              <div
                key={m.id}
                className={cn(
                  "group relative aspect-square rounded-xl border overflow-hidden bg-white dark:bg-secondary/40 transition-all cursor-pointer",
                  selected === m.id ? "border-digi ring-2 ring-digi/30" : "border-border hover:border-digi/50 hover:shadow-md"
                )}
                onClick={() => setSelected(selected === m.id ? null : m.id)}
                title={m.title}
              >
                <Image src={m.url} alt={m.title} fill className="object-contain p-2" unoptimized />

                {/* هاور اکشن‌ها */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-1.5 flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button
                    onClick={(e) => { e.stopPropagation(); copyUrl(m); }}
                    className="w-7 h-7 rounded-lg bg-white/90 text-foreground grid place-items-center hover:bg-white"
                    title="کپی لینک"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={(e) => { e.stopPropagation(); remove(m); }}
                    className="w-7 h-7 rounded-lg bg-digi text-white grid place-items-center hover:opacity-90"
                    title="حذف"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* نشان انتخاب */}
                {selected === m.id && (
                  <span className="absolute top-1.5 end-1.5 w-6 h-6 rounded-full digi-gradient text-white grid place-items-center shadow">
                    <Check className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* پنل تصویر انتخاب‌شده */}
      {selected && (() => {
        const m = media.find((x) => x.id === selected);
        if (!m) return null;
        return (
          <div className="rounded-xl border border-digi/25 bg-digi/5 p-4 flex items-center gap-4 flex-wrap">
            <span className="relative w-20 h-20 rounded-xl bg-white dark:bg-secondary overflow-hidden shrink-0 border border-border">
              <Image src={m.url} alt={m.title} fill className="object-contain p-1" unoptimized />
            </span>
            <div className="flex-1 min-w-48 space-y-1">
              <p className="text-sm font-bold">{m.title || "بدون عنوان"}</p>
              <p className="text-[10px] text-muted-foreground truncate font-mono" dir="ltr">{m.url}</p>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-[10px] bg-secondary rounded-full px-2 py-0.5 font-bold">{FOLDERS.find((f) => f.id === m.folder)?.label}</span>
                {m.size > 0 && <span className="text-[10px] text-muted-foreground">{fa(m.size)} کیلوبایت</span>}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" className="h-9 text-xs gap-1.5" onClick={() => copyUrl(m)}>
                <Copy className="w-3.5 h-3.5" />
                کپی لینک
              </Button>
              <Button size="sm" className="h-9 text-xs bg-digi hover:bg-digi-dark gap-1.5" onClick={() => remove(m)}>
                <Trash2 className="w-3.5 h-3.5" />
                حذف
              </Button>
            </div>
          </div>
        );
      })()}

      <p className="text-[11px] text-muted-foreground leading-5 bg-secondary/40 rounded-lg px-3 py-2.5">
        💡 در فرم ثبت/ویرایش محصول (ادمین و پنل فروشنده) دکمه «انتخاب از کتابخانه تصاویر» همین مجموعه را نشان می‌دهد.
        تصاویر درحال‌استفاده در محصولات قابل حذف نیستند.
      </p>
    </div>
  );
}

function Plus() {
  return (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}
