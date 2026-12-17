"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Check, ImagePlus, Loader2, PackagePlus, Pencil, Plus, Search, Trash2, Video, X } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { sellerFetch, useSellerPanel } from "@/store/useSellerPanel";
import { fa, finalPrice as calcFinal, formatPrice } from "@/lib/persian";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { MediaPickerDialog } from "@/components/admin/MediaPicker";
import { RichEditor } from "@/components/admin/RichEditor";
import { parseVideoUrl } from "@/lib/video";
import {
  EmptyState, ModuleHeader, Money, Pagination, StockBadge, TableSkeleton, Td, Th,
} from "@/components/admin/shared";
import { toast } from "sonner";

/* ================================================================
   کالاهای من — فروشنده کالاهای خودش را مدیریت می‌کند
   ================================================================ */

interface SellerProduct {
  id: string; title: string; titleEn: string | null; brand: string; description: string;
  price: number; discount: number; stock: number; sold: number; rating: number;
  images: string[]; colors: { name: string; hex: string }[];
  isAmazing: boolean; freeShipping: boolean; categoryId: string;
  preparationDays: number; videoUrl?: string | null; createdAt: string;
}

const COLORS = [
  { name: "مشکی", hex: "#1f2937" }, { name: "سفید", hex: "#f8fafc" }, { name: "آبی", hex: "#2563eb" },
  { name: "قرمز", hex: "#dc2626" }, { name: "سبز", hex: "#16a34a" }, { name: "بنفش", hex: "#7c3aed" },
  { name: "طوسی", hex: "#9ca3af" }, { name: "طلایی", hex: "#d97706" },
];

const emptyForm = {
  title: "", titleEn: "", brand: "", description: "",
  price: "", discount: "0", stock: "5",
  images: [] as string[],
  colors: [] as { name: string; hex: string }[],
  isAmazing: false, freeShipping: false, categoryId: "",
  preparationDays: "1", videoUrl: "",
};

export function SellerProducts() {
  const user = useAuth((s) => s.user);
  const tick = useSellerPanel((s) => s.tick);
  const refresh = useSellerPanel((s) => s.refresh);

  const [products, setProducts] = useState<SellerProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [stock, setStock] = useState("all");
  const [sort, setSort] = useState("newest");

  const [editing, setEditing] = useState<SellerProduct | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [deleting, setDeleting] = useState<SellerProduct | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => { setDebounced(search); setPage(1); }, 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const params = new URLSearchParams({
      search: debounced, stock: stock === "all" ? "" : stock, sort, page: String(page),
    });
    try {
      const d = await sellerFetch(user)(`/api/seller-panel/products?${params}`);
      setProducts(d.products);
      setTotal(d.total);
      setPages(d.pages);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, debounced, stock, sort, page]);

  useEffect(() => { load(); }, [load, tick]);

  useEffect(() => {
    fetch("/api/categories").then((r) => r.json()).then(setCategories).catch(() => {});
  }, []);

  const flatCategories = useMemo(() => categories.filter((c) => c.parentId), [categories]);

  const openCreate = () => { setForm(emptyForm); setCreating(true); };
  const openEdit = (p: SellerProduct) => {
    setForm({
      title: p.title, titleEn: p.titleEn || "", brand: p.brand, description: p.description,
      price: String(p.price), discount: String(p.discount), stock: String(p.stock),
      images: p.images, colors: p.colors, isAmazing: p.isAmazing, freeShipping: p.freeShipping,
      categoryId: p.categoryId, preparationDays: String(p.preparationDays),
      videoUrl: p.videoUrl || "",
    });
    setEditing(p);
  };

  async function save() {
    if (!user) return;
    if (!form.title.trim()) return toast.error("عنوان کالا را وارد کنید");
    if (!form.brand.trim()) return toast.error("برند کالا را وارد کنید");
    if (!Number(form.price)) return toast.error("قیمت را وارد کنید");
    if (form.images.length === 0) return toast.error("حداقل یک تصویر از کتابخانه انتخاب کنید");
    if (!form.categoryId) return toast.error("دسته‌بندی را انتخاب کنید");
    setSaving(true);
    try {
      const d = await sellerFetch(user)("/api/seller-panel/products", {
        method: "POST",
        body: JSON.stringify({
          action: "save",
          id: editing?.id,
          title: form.title, titleEn: form.titleEn, brand: form.brand, description: form.description,
          price: Number(form.price.replace(/\D/g, "")), discount: Number(form.discount.replace(/\D/g, "") || 0),
          stock: Number(form.stock.replace(/\D/g, "") || 0), images: form.images, colors: form.colors,
          isAmazing: form.isAmazing, freeShipping: form.freeShipping, categoryId: form.categoryId,
          preparationDays: Number(form.preparationDays.replace(/\D/g, "") || 0),
          videoUrl: form.videoUrl.trim(),
        }),
      });
      toast.success(d.message);
      setCreating(false); setEditing(null);
      refresh(); load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!deleting || !user) return;
    try {
      const d = await sellerFetch(user)(`/api/seller-panel/products?id=${deleting.id}`, { method: "DELETE" });
      toast.success(d.message);
      setDeleting(null);
      refresh(); load();
    } catch (e: any) {
      toast.error(e.message);
      setDeleting(null);
    }
  }

  const dialogOpen = creating || !!editing;

  return (
    <div className="space-y-4">
      <ModuleHeader
        title="کالاهای من"
        description={`${fa(total)} کالا در فروشگاه شما — افزودن، ویرایش و حذف`}
        action={(
          <Button onClick={openCreate} className="digi-gradient text-white hover:opacity-90 gap-1.5 h-9 text-xs">
            <PackagePlus className="w-4 h-4" />
            کالای جدید
          </Button>
        )}
      />

      {/* فیلترها */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="جستجو در کالاهای من…" className="ps-9 h-10 text-sm bg-card" />
        </div>
        <Select value={stock} onValueChange={(v) => { setStock(v); setPage(1); }}>
          <SelectTrigger className="w-32 h-10 text-xs bg-card"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه</SelectItem>
            <SelectItem value="in">موجود</SelectItem>
            <SelectItem value="out">ناموجود</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger className="w-36 h-10 text-xs bg-card"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">جدیدترین</SelectItem>
            <SelectItem value="bestselling">پرفروش‌ترین</SelectItem>
            <SelectItem value="viewed">پربازدیدترین</SelectItem>
            <SelectItem value="cheapest">ارزان‌ترین</SelectItem>
            <SelectItem value="expensive">گران‌ترین</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* جدول */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-5"><TableSkeleton rows={6} cols={6} /></div>
        ) : products.length === 0 ? (
          <EmptyState text="کالایی یافت نشد — اولین کالای خود را ثبت کنید" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead className="bg-secondary/50 border-b border-border">
                <tr>
                  <Th className="ps-5">کالا</Th>
                  <Th>قیمت</Th>
                  <Th>موجودی</Th>
                  <Th>فروش</Th>
                  <Th>آماده‌سازی</Th>
                  <Th className="pe-5">اقدام</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-secondary/30">
                    <Td className="ps-5">
                      <div className="flex items-center gap-2.5">
                        <span className="relative w-11 h-11 rounded-lg bg-secondary overflow-hidden shrink-0">
                          {p.images[0] && (
                            <Image src={p.images[0]} alt={p.title} fill className="object-contain p-1" unoptimized />
                          )}
                        </span>
                        <span className="min-w-0">
                          <span className="block text-xs font-bold line-clamp-1 max-w-56">{p.title}</span>
                          <span className="block text-[10px] text-muted-foreground">{p.brand}</span>
                        </span>
                      </div>
                    </Td>
                    <Td>
                      <Money value={calcFinal(p.price, p.discount)} className="text-xs" />
                      {p.discount > 0 && (
                        <span className="block text-[10px] text-muted-foreground line-through">{formatPrice(p.price)}</span>
                      )}
                    </Td>
                    <Td><StockBadge stock={p.stock} /></Td>
                    <Td className="text-xs tabular-nums">{fa(p.sold)}</Td>
                    <Td className="text-xs">{fa(p.preparationDays)} روز</Td>
                    <Td className="pe-5">
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(p)} className="p-1.5 rounded-lg hover:bg-secondary text-muted-foreground hover:text-digi" title="ویرایش">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => setDeleting(p)} className="p-1.5 rounded-lg hover:bg-digi/10 text-muted-foreground hover:text-digi" title="حذف">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 && <Pagination page={page} pages={pages} onChange={setPage} />}
      </div>

      {/* ===== دیالوگ ثبت/ویرایش کالا ===== */}
      <Dialog open={dialogOpen} onOpenChange={(v) => { if (!v) { setCreating(false); setEditing(null); } }}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader className="text-right sm:text-right">
            <DialogTitle className="text-base">
              {editing ? `ویرایش «${editing.title.slice(0, 30)}»` : "ثبت کالای جدید"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3.5">
            <div className="space-y-1.5">
              <Label className="text-xs">عنوان کالا *</Label>
              <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="h-10 text-sm" placeholder="مثلاً هندزفری بی‌سیم شیائومی" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">برند *</Label>
                <Input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="h-10 text-sm" placeholder="شیائومی" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">عنوان انگلیسی</Label>
                <Input dir="ltr" value={form.titleEn} onChange={(e) => setForm({ ...form, titleEn: e.target.value })} className="h-10 text-sm text-left" placeholder="Xiaomi Buds 5" />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">قیمت (تومان) *</Label>
                <Input dir="ltr" inputMode="numeric" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value.replace(/\D/g, "") })} className="h-10 text-sm text-left" placeholder="2500000" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">تخفیف (٪)</Label>
                <Input dir="ltr" inputMode="numeric" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value.replace(/\D/g, "") })} className="h-10 text-sm text-left" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">موجودی</Label>
                <Input dir="ltr" inputMode="numeric" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value.replace(/\D/g, "") })} className="h-10 text-sm text-left" />
              </div>
            </div>

            {/* تصاویر از کتابخانه */}
            <div className="space-y-1.5">
              <Label className="text-xs">تصاویر کالا * (از کتابخانه تصاویر)</Label>
              {form.images.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  {form.images.map((img, i) => (
                    <span key={i} className="relative w-14 h-14 rounded-lg border border-border overflow-hidden group">
                      <Image src={img} alt={`تصویر ${i + 1}`} fill className="object-contain p-0.5 bg-white" unoptimized />
                      <button
                        onClick={() => setForm({ ...form, images: form.images.filter((_, j) => j !== i) })}
                        className="absolute top-0.5 end-0.5 w-5 h-5 rounded-full digi-gradient text-white grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity"
                        aria-label="حذف تصویر"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setPickerOpen(true)}
                className="w-full h-10 gap-1.5 text-xs border-dashed border-digi/40 text-digi hover:bg-digi/5"
              >
                <ImagePlus className="w-4 h-4" />
                انتخاب از کتابخانه تصاویر
              </Button>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">رنگ‌ها</Label>
              <div className="flex items-center gap-1.5 flex-wrap">
                {COLORS.map((c) => {
                  const sel = form.colors.some((x) => x.name === c.name);
                  return (
                    <button
                      key={c.name}
                      onClick={() => setForm({
                        ...form,
                        colors: sel ? form.colors.filter((x) => x.name !== c.name) : [...form.colors, c],
                      })}
                      className={cnBtn(sel)}
                    >
                      <span className="w-3.5 h-3.5 rounded-full border border-black/10" style={{ backgroundColor: c.hex }} />
                      {c.name}
                      {sel && <Check className="w-3 h-3" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">دسته‌بندی *</Label>
                <Select value={form.categoryId} onValueChange={(v) => setForm({ ...form, categoryId: v })} dir="rtl">
                  <SelectTrigger className="h-10 text-xs"><SelectValue placeholder="انتخاب کنید" /></SelectTrigger>
                  <SelectContent>
                    {flatCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">زمان آماده‌سازی (روز کاری)</Label>
                <Input dir="ltr" inputMode="numeric" value={form.preparationDays} onChange={(e) => setForm({ ...form, preparationDays: e.target.value.replace(/\D/g, "") })} className="h-10 text-sm text-left" />
              </div>
            </div>

            {/* ویدیوی کالا */}
            <div className="space-y-1.5">
              <Label className="text-xs">ویدیوی کالا (اختیاری)</Label>
              <Input
                dir="ltr"
                value={form.videoUrl}
                onChange={(e) => setForm({ ...form, videoUrl: e.target.value })}
                className="h-10 text-sm text-left"
                placeholder="لینک مستقیم mp4 یا یوتیوب یا آپارات"
              />
              {form.videoUrl.trim() !== "" && (
                parseVideoUrl(form.videoUrl) ? (
                  <p className="text-[10.5px] text-emerald-600 flex items-center gap-1">
                    <Video className="w-3.5 h-3.5" />
                    ویدیوی «{parseVideoUrl(form.videoUrl)!.label}» شناسایی شد — در صفحه کالا به‌صورت پلیر نمایش داده می‌شود
                  </p>
                ) : (
                  <p className="text-[10.5px] text-digi">لینک معتبر نیست — فقط لینک مستقیم ویدیو، یوتیوب یا آپارات پشتیبانی می‌شود</p>
                )
              )}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">توضیحات کالا — ویرایشگر پیشرفته</Label>
              <RichEditor
                value={form.description}
                onChange={(html) => setForm({ ...form, description: html })}
                sellerUserId={user?.id}
                minHeight={200}
                placeholder="توضیح کامل کالا؛ متن، تصویر، لیست، جدول و…"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2.5">
                <span className="text-xs font-bold">پیشنهاد شگفت‌انگیز</span>
                <Switch checked={form.isAmazing} onCheckedChange={(v) => setForm({ ...form, isAmazing: v })} />
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2.5">
                <span className="text-xs font-bold">ارسال رایگان</span>
                <Switch checked={form.freeShipping} onCheckedChange={(v) => setForm({ ...form, freeShipping: v })} />
              </div>
            </div>

            <Button onClick={save} disabled={saving} className="w-full digi-gradient text-white hover:opacity-90 gap-1.5">
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              {editing ? "ذخیره تغییرات" : "ثبت و انتشار کالا"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* انتخاب تصویر از کتابخانه */}
      <MediaPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        mode="seller"
        onSelect={(url) => {
          if (!form.images.includes(url)) {
            setForm({ ...form, images: [...form.images, url].slice(0, 8) });
          }
        }}
      />

      {/* حذف */}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف کالا</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف «{deleting?.title.slice(0, 40)}» مطمئن هستید؟ نظرات و پرسش‌های این کالا نیز حذف می‌شوند.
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

function cnBtn(sel: boolean) {
  return `flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
    sel ? "border-digi bg-digi/10 text-digi font-bold" : "border-border hover:border-digi/40"
  }`;
}
