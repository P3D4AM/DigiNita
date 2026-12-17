"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, ImagePlus, Link2, Loader2, Search, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { authFetch } from "@/lib/apiClient";
import type { MediaAssetItem } from "@/lib/types";

/* ================================================================
   دیالوگ انتخاب تصویر از کتابخانه تصاویر
   - جستجو + فیلتر پوشه
   - افزودن سریع با URL یا آپلود فایل
   - کلیک = انتخاب (به فرم برمی‌گردد)
   ================================================================ */

const FOLDERS = [
  { id: "all", label: "همه" },
  { id: "products", label: "محصولات" },
  { id: "categories", label: "دسته‌ها" },
  { id: "banners", label: "بنرها" },
  { id: "general", label: "عمومی" },
];

export function MediaPickerDialog({
  open,
  onOpenChange,
  onSelect,
  mode = "admin",
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSelect: (url: string) => void;
  /** admin = افزودن/آپلود مجاز | seller = فقط انتخاب از کتابخانه */
  mode?: "admin" | "seller";
}) {
  const [media, setMedia] = useState<MediaAssetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [folder, setFolder] = useState("all");
  const [adding, setAdding] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ search, folder: folder === "all" ? "" : folder });
      const endpoint = mode === "seller" ? "/api/seller-panel/media" : "/api/admin/media";
      // ⚠️ امنیت: احراز هویت فقط با JWT Bearer (هدر legacy حذف شد)
      const res = await authFetch(`${endpoint}?${params}`, { cache: "no-store" });
      if (res.ok) {
        const d = await res.json();
        setMedia(d.media || []);
      }
    } catch {
      /* silently */
    } finally {
      setLoading(false);
    }
  }, [search, folder, mode]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const addByUrl = async () => {
    if (!url.trim()) return;
    setBusy(true);
    try {
      const res = await authFetch("/api/admin/media", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add-url", url, title, folder: folder === "all" ? "general" : folder }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      toast.success(d.message);
      setUrl(""); setTitle("");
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
      const res = await authFetch("/api/admin/media", {
        method: "POST",
        body: fd,
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error);
      toast.success(d.message);
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-hidden flex flex-col">
        <DialogHeader className="text-right sm:text-right">
          <DialogTitle className="flex items-center gap-2 text-base">
            <ImagePlus className="w-4.5 h-4.5 text-digi" />
            کتابخانه تصاویر
          </DialogTitle>
        </DialogHeader>

        {/* نوار ابزار */}
        <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-border">
          <div className="relative flex-1 min-w-40">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جستجوی تصویر…"
              className="ps-9 h-9 text-xs"
            />
          </div>
          <div className="flex items-center gap-1 bg-secondary/50 rounded-full p-1">
            {FOLDERS.map((f) => (
              <button
                key={f.id}
                onClick={() => setFolder(f.id)}
                className={cn(
                  "rounded-full px-3 py-1.5 text-[11px] font-bold transition-colors",
                  folder === f.id ? "digi-gradient text-white" : "text-muted-foreground hover:text-foreground"
                )}
              >
                {f.label}
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-9 text-xs gap-1.5"
            onClick={() => setAdding(!adding)}
          >
            <Link2 className="w-3.5 h-3.5" />
            افزودن
          </Button>
        </div>

        {/* افزودن با URL / آپلود — فقط ادمین */}
        {adding && mode === "admin" && (
          <div className="rounded-xl border border-digi/25 bg-digi/5 p-3 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Input
                dir="ltr"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com/image.jpg"
                className="flex-1 min-w-52 h-9 text-xs text-left bg-background"
              />
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="عنوان (اختیاری)"
                className="w-40 h-9 text-xs bg-background"
              />
              <Button size="sm" className="h-9 digi-gradient text-white hover:opacity-90 text-xs" onClick={addByUrl} disabled={busy || !url.trim()}>
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : "افزودن URL"}
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadFile(f);
                  e.target.value = "";
                }}
              />
              <Button variant="outline" size="sm" className="h-9 text-xs gap-1.5" onClick={() => fileRef.current?.click()} disabled={busy}>
                <Upload className="w-3.5 h-3.5" />
                آپلود فایل از سیستم
              </Button>
              <span className="text-[10px] text-muted-foreground">JPG / PNG / WebP / GIF — حداکثر ۵ مگابایت</span>
            </div>
          </div>
        )}

        {/* گالری */}
        <div className="flex-1 overflow-y-auto min-h-[240px] admin-scroll py-3">
          {loading ? (
            <div className="grid place-items-center py-16">
              <Loader2 className="w-6 h-6 animate-spin text-digi" />
            </div>
          ) : media.length === 0 ? (
            <p className="text-center text-xs text-muted-foreground py-16">تصویری یافت نشد</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
              {media.map((m) => (
                <button
                  key={m.id}
                  onClick={() => { onSelect(m.url); onOpenChange(false); }}
                  className="group relative aspect-square rounded-xl border border-border bg-white dark:bg-secondary/40 overflow-hidden hover:border-digi hover:shadow-md transition-all"
                  title={m.title}
                >
                  <Image src={m.url} alt={m.title} fill className="object-contain p-1.5" unoptimized />
                  <span className="absolute inset-0 bg-digi/0 group-hover:bg-digi/10 transition-colors grid place-items-center">
                    <span className="w-8 h-8 rounded-full digi-gradient text-white grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity scale-75 group-hover:scale-100">
                      <Check className="w-4 h-4" />
                    </span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
