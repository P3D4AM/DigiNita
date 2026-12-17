"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  ChevronDown, ChevronLeft, Folder, FolderOpen, ImagePlus, Loader2, Pencil, Plus, Trash2, X,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { EmptyState, ModuleHeader, TableSkeleton } from "@/components/admin/shared";
import { MediaPickerDialog } from "@/components/admin/MediaPicker";
import { isRemoteImage } from "@/lib/img";
import { toast } from "sonner";

interface CatNode {
  id: string; title: string; slug: string; icon: string | null; color: string | null;
  image: string | null; parentId: string | null; productCount: number;
}
interface CatTree extends CatNode {
  children: CatNode[];
}

export function CategoriesModule() {
  const user = useAuth((s) => s.user);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [tree, setTree] = useState<CatTree[]>([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<CatNode | null>(null);
  const [creating, setCreating] = useState<{ parentId: string | null } | null>(null);
  const [deleting, setDeleting] = useState<CatNode | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const d = await adminFetch(user)("/api/admin/categories");
      setTree(d.tree);
      setExpanded(new Set(d.tree.map((t: CatTree) => t.id)));
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { load(); }, [load, tick]);

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleDelete() {
    if (!deleting || !user) return;
    try {
      await adminFetch(user)(`/api/admin/categories?id=${deleting.id}`, { method: "DELETE" });
      toast.success("دسته‌بندی حذف شد");
      setDeleting(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
      setDeleting(null);
    }
  }

  return (
    <div>
      <ModuleHeader
        title="مدیریت دسته‌بندی‌ها"
        description="ساختار دسته‌بندی محصولات فروشگاه"
        action={
          <Button onClick={() => setCreating({ parentId: null })} className="gap-1.5">
            <Plus className="w-4 h-4" /> دسته اصلی جدید
          </Button>
        }
      />

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-5">
          <TableSkeleton rows={5} cols={3} />
        </div>
      ) : tree.length === 0 ? (
        <div className="rounded-xl border border-border bg-card">
          <EmptyState text="دسته‌بندی‌ای وجود ندارد" />
        </div>
      ) : (
        <div className="rounded-xl border border-border bg-card overflow-hidden divide-y divide-border">
          {tree.map((parent) => (
            <div key={parent.id}>
              {/* parent row */}
              <div className="flex items-center gap-2.5 px-4 sm:px-5 py-3.5 hover:bg-secondary/30 transition-colors">
                <button
                  onClick={() => toggle(parent.id)}
                  className="p-1 rounded hover:bg-secondary shrink-0"
                  aria-label={expanded.has(parent.id) ? "بستن" : "باز کردن"}
                >
                  {expanded.has(parent.id)
                    ? <ChevronDown className="w-4 h-4" />
                    : <ChevronLeft className="w-4 h-4" />}
                </button>
                {expanded.has(parent.id)
                  ? <FolderOpen className="w-4.5 h-4.5 text-digi shrink-0" />
                  : <Folder className="w-4.5 h-4.5 text-digi shrink-0" />}
                <span className="font-bold text-sm flex-1 min-w-0 truncate">
                  {parent.icon && <span className="me-1">{parent.icon}</span>}
                  {parent.title}
                </span>
                <span className="hidden sm:inline-block text-[11px] text-muted-foreground font-mono" dir="ltr">{parent.slug}</span>
                <span className="text-[11px] px-2 py-0.5 rounded-md bg-secondary font-bold whitespace-nowrap">
                  {fa(parent.children.reduce((s, c) => s + c.productCount, 0))} محصول
                </span>
                <Button variant="ghost" size="icon" className="w-8 h-8 shrink-0"
                  onClick={() => setCreating({ parentId: parent.id })} aria-label="افزودن زیردسته">
                  <Plus className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="w-8 h-8 shrink-0"
                  onClick={() => setEditing(parent)} aria-label="ویرایش">
                  <Pencil className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="icon" className="w-8 h-8 shrink-0 text-digi"
                  onClick={() => setDeleting(parent)} aria-label="حذف">
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>

              {/* children */}
              {expanded.has(parent.id) && (
                <div className="bg-secondary/20 border-t border-border/50">
                  {parent.children.length === 0 ? (
                    <p className="px-14 py-3 text-xs text-muted-foreground">زیردسته‌ای ندارد</p>
                  ) : (
                    <ul className="divide-y divide-border/50">
                      {parent.children.map((child) => (
                        <li key={child.id} className="flex items-center gap-2.5 ps-12 pe-4 sm:pe-5 py-3 hover:bg-secondary/40 transition-colors">
                          <span className="w-1.5 h-1.5 rounded-full bg-digi/60 shrink-0" />
                          <span className="text-sm flex-1 min-w-0 truncate">
                            {child.icon && <span className="me-1">{child.icon}</span>}
                            {child.title}
                          </span>
                          <span className="hidden md:inline-block text-[11px] text-muted-foreground font-mono" dir="ltr">{child.slug}</span>
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-secondary font-bold whitespace-nowrap">
                            {fa(child.productCount)} محصول
                          </span>
                          <Button variant="ghost" size="icon" className="w-7 h-7 shrink-0"
                            onClick={() => setEditing(child)} aria-label="ویرایش">
                            <Pencil className="w-3.5 h-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="w-7 h-7 shrink-0 text-digi"
                            onClick={() => setDeleting(child)} aria-label="حذف">
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* form dialog */}
      <CategoryFormDialog
        open={!!creating || !!editing}
        editing={editing}
        creatingParent={creating?.parentId ?? null}
        tree={tree}
        saving={saving}
        setSaving={setSaving}
        onClose={() => { setCreating(null); setEditing(null); }}
        onSaved={() => { setCreating(null); setEditing(null); refreshAll(); load(); }}
      />

      {/* delete confirm */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف دسته‌بندی</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف «{deleting?.title}» مطمئن هستید؟ دسته‌های دارای زیردسته یا محصول قابل حذف نیستند.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 justify-start">
            <AlertDialogAction onClick={handleDelete} className="bg-digi hover:bg-digi-dark">حذف شود</AlertDialogAction>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ================= Category Form ================= */
function CategoryFormDialog({
  open, editing, creatingParent, tree, onClose, onSaved, saving, setSaving,
}: {
  open: boolean;
  editing: CatNode | null;
  creatingParent: string | null;
  tree: CatTree[];
  onClose: () => void;
  onSaved: () => void;
  saving: boolean;
  setSaving: (v: boolean) => void;
}) {
  const user = useAuth((s) => s.user);
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [icon, setIcon] = useState("");
  const [image, setImage] = useState("");
  const [mediaOpen, setMediaOpen] = useState(false);
  const [parentId, setParentId] = useState<string>("none");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setError("");
    if (editing) {
      setTitle(editing.title);
      setSlug(editing.slug);
      setIcon(editing.icon || "");
      setImage(editing.image || "");
      setParentId(editing.parentId || "none");
    } else {
      setTitle(""); setSlug(""); setIcon(""); setImage("");
      setParentId(creatingParent || "none");
    }
  }, [open, editing, creatingParent]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!title.trim()) return setError("عنوان الزامی است");
    setSaving(true);
    try {
      await adminFetch(user)("/api/admin/categories", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({
          ...(editing ? { id: editing.id } : {}),
          title, slug: slug || undefined, icon, image: image || null,
          parentId: parentId === "none" ? null : parentId,
        }),
      });
      toast.success(editing ? "دسته‌بندی بروزرسانی شد" : "دسته‌بندی ایجاد شد");
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "ویرایش دسته‌بندی" : "دسته‌بندی جدید"}</DialogTitle>
          <DialogDescription>
            {editing ? "اطلاعات دسته را بروزرسانی کنید" : "دسته جدیدی به فروشگاه اضافه کنید"}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          {error && <p className="text-sm text-digi bg-digi/10 border border-digi/20 rounded-lg px-3 py-2">{error}</p>}
          <div className="space-y-1.5">
            <Label>عنوان *</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً لپ‌تاپ و اولترابوک" />
          </div>
          <div className="space-y-1.5">
            <Label>نامک / slug (اختیاری)</Label>
            <Input dir="ltr" value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="laptop-ultrabook" />
          </div>
          <div className="space-y-1.5">
            <Label>تصویر دسته (برای مگامنو — اختیاری)</Label>
            <div className="flex items-center gap-2.5">
              <div className="w-16 h-16 rounded-xl border border-dashed border-border bg-secondary/40 grid place-items-center overflow-hidden shrink-0">
                {image ? (
                  <Image src={image} alt="پیش‌نمایش دسته" width={64} height={64} unoptimized={isRemoteImage(image)} className="w-full h-full object-cover" sizes="64px" />
                ) : (
                  <ImagePlus className="w-5 h-5 text-muted-foreground" />
                )}
              </div>
              <div className="flex-1 space-y-1.5">
                <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1.5 w-full" onClick={() => setMediaOpen(true)}>
                  <ImagePlus className="w-3.5 h-3.5" />
                  انتخاب تصویر از کتابخانه
                </Button>
                {image && (
                  <Button type="button" variant="ghost" size="sm" className="h-7 text-[11px] gap-1 w-full text-muted-foreground" onClick={() => setImage("")}>
                    <X className="w-3 h-3" /> حذف تصویر
                  </Button>
                )}
              </div>
            </div>
            <p className="text-[10px] text-muted-foreground leading-4">
              در مگامنوی هدر و منوی موبایل نمایش داده می‌شود — با پیش‌بارگذاری هوشمند بدون تأخیر.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <Label>آیکون (اموجی)</Label>
              <Input value={icon} onChange={(e) => setIcon(e.target.value)} placeholder="💻" disabled={!!image} />
            </div>
            <div className="space-y-1.5">
              <Label>دسته والد</Label>
              <Select value={parentId} onValueChange={setParentId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">— دسته اصلی —</SelectItem>
                  {tree
                    .filter((t) => t.id !== editing?.id)
                    .map((t) => (
                      <SelectItem key={t.id} value={t.id}>{t.title}</SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-2 border-t border-border">
            <Button type="submit" disabled={saving} className="gap-1.5">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {editing ? "ذخیره تغییرات" : "ایجاد دسته"}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>انصراف</Button>
          </div>
        </form>
      </DialogContent>
      <MediaPickerDialog
        open={mediaOpen}
        onOpenChange={setMediaOpen}
        onSelect={(url) => { setImage(url); setMediaOpen(false); }}
      />
    </Dialog>
  );
}
