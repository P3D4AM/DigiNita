"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  ArrowDown, ArrowUp, BarChart3, Check, FileText, ImagePlus, Loader2, PackagePlus, Pencil, Plus,
  Search, Sparkles, Trash2, Video, X,
} from "lucide-react";
import { useAuth } from "@/store/useApp";
import { useApp } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, finalPrice as calcFinal, formatPrice } from "@/lib/persian";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import {
  EmptyState, ModuleHeader, Money, Pagination, StockBadge, TableSkeleton, Td, Th,
} from "@/components/admin/shared";
import { MediaPickerDialog } from "@/components/admin/MediaPicker";
import { RichEditor } from "@/components/admin/RichEditor";
import { SeoPanel } from "@/components/admin/SeoPanel";
import { VideoPlayer } from "@/components/digistore/VideoPlayer";
import { parseVideoUrl } from "@/lib/video";
import { toast } from "sonner";

/* ---------- types ---------- */
interface AdminProduct {
  id: string; title: string; titleEn: string | null; brand: string; description: string;
  price: number; discount: number; stock: number; sold: number; rating: number;
  reviewCount: number; viewed: number;
  images: string[]; colors: { name: string; hex: string }[];
  specs: { key: string; value: string }[];
  isAmazing: boolean; freeShipping: boolean; categoryId: string;
  sellerId: string | null; sellerName: string | null; preparationDays: number;
  keyFeatures: string[]; warranty: string | null; returnPolicy: string | null;
  metaTitle: string | null; metaDescription: string | null; focusKeyword: string | null; videoUrl: string | null;
  category: { title: string } | null; createdAt: string;
}

const emptyForm = {
  title: "", titleEn: "", brand: "", description: "",
  price: "", discount: "0", stock: "10",
  images: [{ url: "" }],
  colors: [] as { name: string; hex: string }[],
  specs: [] as { key: string; value: string }[],
  isAmazing: false, freeShipping: false, categoryId: "",
  sellerId: "", preparationDays: "0",
  keyFeatures: [] as string[],
  warranty: "", returnPolicy: "",
  metaTitle: "", metaDescription: "", focusKeyword: "", videoUrl: "",
  rating: "0", reviewCount: "0", sold: "0", viewed: "0",
};

/* قالب‌های آماده مشخصات فنی — با یک کلیک گروه مشخصات متداول دسته اضافه می‌شود */
const SPEC_TEMPLATES: { icon: string; label: string; specs: string[] }[] = [
  { icon: "📱", label: "گوشی موبایل", specs: ["حافظه داخلی", "رم", "اندازه صفحه", "دوربین اصلی", "ظرفیت باتری", "پردازنده", "شبک‌های ارتباطی"] },
  { icon: "💻", label: "لپ‌تاپ", specs: ["پردازنده", "رم", "حافظه داخلی", "کارت گرافیک", "اندازه صفحه", "سیستم عامل", "وزن"] },
  { icon: "🎧", label: "هدفون و صوتی", specs: ["نوع اتصال", "نوع هدفون", "نویز کنسلینگ", "زمان پخش موسیقی", "مقاومت در برابر آب", "دارای میکروفون"] },
  { icon: "⌚", label: "ساعت و مچ‌بند هوشمند", specs: ["نوع نمایشگر", "نوع اتصال", "ظرفیت باتری", "سنسورها", "مقاومت در برابر آب", "سازگاری با"] },
  { icon: "🔌", label: "لوازم جانبی", specs: ["نوع کالا", "قابلیت‌ها", "ابعاد", "جنس بدنه", "توان"] },
  { icon: "🎮", label: "گیمینگ", specs: ["پلتفرم", "نوع اتصال", "حساسیت", "نرخ به‌روزرسانی", "همخوانی"] },
];

const WARRANTY_SUGGESTIONS = ["۱۸ ماه گارانتی شرکتی", "۱۲ ماه گارانتی شرکتی", "۶ ماه گارانتی فروشنده", "تضمین اصالت و سلامت فیزیکی کالا"];

/* ================= Module ================= */
export function ProductsModule() {
  const user = useAuth((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const refreshAll = useAdmin((s) => s.refresh);
  const tick = useAdmin((s) => s.tick);

  const [products, setProducts] = useState<AdminProduct[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [category, setCategory] = useState("all");
  const [stock, setStock] = useState("all");
  const [sort, setSort] = useState("newest");

  const [editing, setEditing] = useState<AdminProduct | null>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<AdminProduct | null>(null);
  const [saving, setSaving] = useState(false);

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
      search: debounced, category: category === "all" ? "" : category,
      stock: stock === "all" ? "" : stock, sort, page: String(page), perPage: "10",
    });
    try {
      const d = await adminFetch(user)(`/api/admin/products?${params}`);
      setProducts(d.products);
      setTotal(d.total);
      setPages(d.pages);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, debounced, category, stock, sort, page]);

  useEffect(() => { load(); }, [load, tick]);

  useEffect(() => {
    fetch("/api/categories").then((r) => r.json()).then(setCategories).catch(() => {});
  }, []);

  const flatCategories = useMemo(
    () => categories.filter((c) => c.parentId),
    [categories]
  );

  async function handleDelete() {
    if (!deleting || !user) return;
    try {
      await adminFetch(user)(`/api/admin/products?id=${deleting.id}`, { method: "DELETE" });
      toast.success("محصول حذف شد");
      setDeleting(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    }
  }

  async function toggleAmazing(p: AdminProduct, value: boolean) {
    if (!user) return;
    setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, isAmazing: value } : x)));
    try {
      await adminFetch(user)("/api/admin/products", {
        method: "PATCH",
        body: JSON.stringify({ id: p.id, isAmazing: value }),
      });
      toast.success(value ? "به پیشنهادهای شگفت‌انگیز اضافه شد" : "از پیشنهادهای شگفت‌انگیز حذف شد");
    } catch (e: any) {
      setProducts((list) => list.map((x) => (x.id === p.id ? { ...x, isAmazing: !value } : x)));
      toast.error(e.message);
    }
  }

  return (
    <div>
      <ModuleHeader
        title="مدیریت محصولات"
        description={`${fa(total)} محصول در فروشگاه — ویرایش کامل با جزئیات: محتوای غنی، ویژگی‌های کلیدی، گارانتی، سئو و آمار`}
        action={
          <Button onClick={() => setCreating(true)} className="gap-1.5">
            <Plus className="w-4 h-4" /> افزودن محصول
          </Button>
        }
      />

      {/* toolbar */}
      <div className="rounded-xl border border-border bg-card p-3.5 mb-4 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجوی عنوان یا برند..."
            className="ps-9 bg-background"
          />
        </div>
        <Select value={category} onValueChange={(v) => { setCategory(v); setPage(1); }}>
          <SelectTrigger className="w-44 bg-background"><SelectValue placeholder="دسته‌بندی" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه دسته‌ها</SelectItem>
            {flatCategories.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={stock} onValueChange={(v) => { setStock(v); setPage(1); }}>
          <SelectTrigger className="w-36 bg-background"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">همه موجودی‌ها</SelectItem>
            <SelectItem value="in">موجود</SelectItem>
            <SelectItem value="low">کم‌موجود</SelectItem>
            <SelectItem value="out">ناموجود</SelectItem>
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={setSort}>
          <SelectTrigger className="w-40 bg-background"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="newest">جدیدترین</SelectItem>
            <SelectItem value="bestselling">پرفروش‌ترین</SelectItem>
            <SelectItem value="viewed">پربازدیدترین</SelectItem>
            <SelectItem value="price-asc">ارزان‌ترین</SelectItem>
            <SelectItem value="price-desc">گران‌ترین</SelectItem>
            <SelectItem value="stock">کمترین موجودی</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* table */}
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        {loading ? (
          <div className="p-5"><TableSkeleton rows={6} cols={6} /></div>
        ) : products.length === 0 ? (
          <EmptyState text="محصولی یافت نشد" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px]">
              <thead className="bg-secondary/50">
                <tr>
                  <Th className="ps-5">محصول</Th>
                  <Th>دسته</Th>
                  <Th>قیمت</Th>
                  <Th>موجودی</Th>
                  <Th>فروش</Th>
                  <Th>شگفت‌انگیز</Th>
                  <Th className="pe-5">عملیات</Th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => (
                  <tr key={p.id} className="border-t border-border hover:bg-secondary/30 transition-colors">
                    <Td className="ps-5">
                      <button className="flex items-center gap-3 text-right" onClick={() => navigate({ type: "product", productId: p.id })}>
                        {p.images[0] && (
                          <span className="relative w-11 h-11 rounded-lg overflow-hidden bg-secondary shrink-0">
                            <Image src={p.images[0]} alt={p.title} fill sizes="44px" className="object-cover" unoptimized />
                          </span>
                        )}
                        <span className="min-w-0">
                          <span className="block line-clamp-1 text-xs font-bold max-w-64">{p.title}</span>
                          <span className="block text-[11px] text-muted-foreground">{p.brand}</span>
                        </span>
                      </button>
                    </Td>
                    <Td className="text-xs text-muted-foreground whitespace-nowrap">{p.category?.title || "—"}</Td>
                    <Td>
                      {p.discount > 0 ? (
                        <div className="leading-tight">
                          <span className="block text-[11px] text-muted-foreground line-through">{formatPrice(p.price)}</span>
                          <span className="text-digi font-bold text-xs">{formatPrice(calcFinal(p.price, p.discount))}</span>
                          <span className="text-[10px] text-digi"> ({fa(p.discount)}٪-)</span>
                        </div>
                      ) : (
                        <span className="text-xs font-medium">{formatPrice(p.price)}</span>
                      )}
                    </Td>
                    <Td><StockBadge stock={p.stock} /></Td>
                    <Td className="font-bold tabular-nums text-xs">{fa(p.sold)}</Td>
                    <Td>
                      <Switch checked={p.isAmazing} onCheckedChange={(v) => toggleAmazing(p, v)} aria-label="پیشنهاد شگفت‌انگیز" />
                    </Td>
                    <Td className="pe-5">
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon" className="w-8 h-8" onClick={() => setEditing(p)} aria-label="ویرایش">
                          <Pencil className="w-4 h-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="w-8 h-8 text-digi hover:text-digi" onClick={() => setDeleting(p)} aria-label="حذف">
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-5 pb-4">
          <Pagination page={page} pages={pages} onChange={setPage} total={total} />
        </div>
      </div>

      {/* dialogs */}
      <ProductFormDialog
        open={creating}
        onClose={() => setCreating(false)}
        categories={categories}
        onSaved={() => { setCreating(false); refreshAll(); load(); }}
        saving={saving}
        setSaving={setSaving}
      />
      {editing && (
        <ProductFormDialog
          open={!!editing}
          onClose={() => setEditing(null)}
          product={editing}
          categories={categories}
          onSaved={() => { setEditing(null); refreshAll(); load(); }}
          saving={saving}
          setSaving={setSaving}
        />
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف محصول</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف «{deleting?.title}» مطمئن هستید؟ این عمل قابل بازگشت نیست و نظرات این محصول نیز حذف خواهند شد.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row gap-2 justify-start">
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-digi hover:bg-digi-dark"
            >
              حذف شود
            </AlertDialogAction>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ================= Product Form Dialog (tabbed, full-detail) ================= */
function ProductFormDialog({
  open, onClose, product, categories, onSaved, saving, setSaving,
}: {
  open: boolean;
  onClose: () => void;
  product?: AdminProduct | null;
  categories: Category[];
  onSaved: () => void;
  saving: boolean;
  setSaving: (v: boolean) => void;
}) {
  const user = useAuth((s) => s.user);
  const [form, setForm] = useState({ ...emptyForm });
  const [error, setError] = useState("");
  const [sellers, setSellers] = useState<{ id: string; name: string; logo: string }[]>([]);
  const [mediaPicker, setMediaPicker] = useState(false);

  useEffect(() => {
    if (!open) return;
    fetch("/api/sellers")
      .then((r) => r.json())
      .then((d) => setSellers(d.sellers || []))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setError("");
    if (product) {
      setForm({
        title: product.title, titleEn: product.titleEn || "", brand: product.brand,
        description: product.description, price: String(product.price),
        discount: String(product.discount), stock: String(product.stock),
        images: product.images.length ? product.images.map((url) => ({ url })) : [{ url: "" }],
        colors: [...product.colors], specs: [...product.specs],
        isAmazing: product.isAmazing, freeShipping: product.freeShipping,
        categoryId: product.categoryId,
        sellerId: product.sellerId || "",
        preparationDays: String(product.preparationDays || 0),
        keyFeatures: [...(product.keyFeatures || [])],
        warranty: product.warranty || "",
        returnPolicy: product.returnPolicy || "",
        metaTitle: product.metaTitle || "",
        metaDescription: product.metaDescription || "",
        focusKeyword: product.focusKeyword || "",
        videoUrl: product.videoUrl || "",
        rating: String(product.rating ?? 0),
        reviewCount: String(product.reviewCount ?? 0),
        sold: String(product.sold ?? 0),
        viewed: String(product.viewed ?? 0),
      });
    } else {
      setForm({ ...emptyForm });
    }
  }, [open, product]);

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setError("");

    const images = form.images.map((i) => i.url.trim()).filter(Boolean);
    if (!form.title.trim()) return setError("عنوان الزامی است");
    if (!form.brand.trim()) return setError("برند الزامی است");
    if (!form.price || Number(form.price) < 1000) return setError("قیمت معتبر وارد کنید");
    if (!images.length) return setError("حداقل یک تصویر وارد کنید");
    if (!form.categoryId) return setError("دسته‌بندی را انتخاب کنید");

    const payload = {
      title: form.title, titleEn: form.titleEn, brand: form.brand, description: form.description,
      price: Number(form.price), discount: Number(form.discount) || 0, stock: Number(form.stock) || 0,
      images, colors: form.colors.filter((c) => c.name.trim() && c.hex.trim()),
      specs: form.specs.filter((s) => s.key.trim() && s.value.trim()),
      isAmazing: form.isAmazing, freeShipping: form.freeShipping, categoryId: form.categoryId,
      sellerId: form.sellerId || null,
      preparationDays: Number(form.preparationDays) || 0,
      keyFeatures: form.keyFeatures.map((k) => k.trim()).filter(Boolean),
      warranty: form.warranty, returnPolicy: form.returnPolicy,
      metaTitle: form.metaTitle, metaDescription: form.metaDescription, focusKeyword: form.focusKeyword,
      videoUrl: form.videoUrl.trim(),
      rating: Number(form.rating) || 0, reviewCount: Number(form.reviewCount) || 0,
      sold: Number(form.sold) || 0, viewed: Number(form.viewed) || 0,
    };

    setSaving(true);
    try {
      await adminFetch(user)("/api/admin/products", {
        method: product ? "PATCH" : "POST",
        body: JSON.stringify(product ? { ...payload, id: product.id } : payload),
      });
      toast.success(product ? "محصول بروزرسانی شد" : "محصول جدید ایجاد شد");
      onSaved();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  const childCats = categories.filter((c) => c.parentId);

  /* جابجایی ترتیب تصاویر */
  const moveImage = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= form.images.length) return;
    const images = [...form.images];
    [images[idx], images[target]] = [images[target], images[idx]];
    set("images", images);
  };

  const applySpecTemplate = (template: (typeof SPEC_TEMPLATES)[number]) => {
    const existing = new Set(form.specs.map((s) => s.key.trim()));
    const additions = template.specs.filter((k) => !existing.has(k)).map((k) => ({ key: k, value: "" }));
    set("specs", [...form.specs, ...additions]);
    toast.success(`قالب «${template.label}» اضافه شد — ${fa(additions.length)} مشخصه`);
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent dir="rtl" className="max-w-4xl max-h-[92vh] overflow-y-auto custom-scroll">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PackagePlus className="w-5 h-5 text-digi" />
            {product ? "ویرایش کامل محصول" : "افزودن محصول جدید"}
          </DialogTitle>
          <DialogDescription>
            {product ? "همه جزئیات محصول قابل ویرایش است — محتوا، تصاویر، مشخصات، سئو و آمار" : "مشخصات کامل محصول را در تب‌های زیر وارد کنید"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          {error && (
            <p className="text-sm text-digi bg-digi/10 border border-digi/20 rounded-lg px-3 py-2">{error}</p>
          )}

          <Tabs defaultValue="info" dir="rtl">
            <TabsList className="w-full justify-start overflow-x-auto no-scrollbar h-auto p-1 mb-1">
              <TabsTrigger value="info" className="text-xs gap-1.5 px-3"><PackagePlus className="w-3.5 h-3.5" /> اطلاعات اصلی</TabsTrigger>
              <TabsTrigger value="content" className="text-xs gap-1.5 px-3"><FileText className="w-3.5 h-3.5" /> توضیحات و محتوا</TabsTrigger>
              <TabsTrigger value="media" className="text-xs gap-1.5 px-3"><ImagePlus className="w-3.5 h-3.5" /> تصاویر، ویدیو و رنگ‌ها</TabsTrigger>
              <TabsTrigger value="specs" className="text-xs gap-1.5 px-3"><Sparkles className="w-3.5 h-3.5" /> مشخصات فنی</TabsTrigger>
              <TabsTrigger value="seo" className="text-xs gap-1.5 px-3"><Search className="w-3.5 h-3.5" /> سئو</TabsTrigger>
              <TabsTrigger value="stats" className="text-xs gap-1.5 px-3"><BarChart3 className="w-3.5 h-3.5" /> آمار</TabsTrigger>
            </TabsList>

            {/* ============ تب اطلاعات اصلی ============ */}
            <TabsContent value="info" className="space-y-4 pt-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label>عنوان فارسی *</Label>
                  <Input value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="مثلاً گوشی سامسونگ گلکسی S24" />
                </div>
                <div className="space-y-1.5">
                  <Label>عنوان انگلیسی</Label>
                  <Input dir="ltr" value={form.titleEn} onChange={(e) => set("titleEn", e.target.value)} placeholder="Samsung Galaxy S24" />
                </div>
                <div className="space-y-1.5">
                  <Label>برند *</Label>
                  <Input value={form.brand} onChange={(e) => set("brand", e.target.value)} placeholder="سامسونگ" />
                </div>
                <div className="space-y-1.5">
                  <Label>دسته‌بندی *</Label>
                  <Select value={form.categoryId} onValueChange={(v) => set("categoryId", v)}>
                    <SelectTrigger><SelectValue placeholder="انتخاب کنید" /></SelectTrigger>
                    <SelectContent>
                      {childCats.map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* فروشنده دیگر */}
                <div className="space-y-1.5">
                  <Label>فروشنده</Label>
                  <Select value={form.sellerId} onValueChange={(v) => set("sellerId", v === "none" ? "" : v)}>
                    <SelectTrigger><SelectValue placeholder="دیجی‌استور (فروشگاه رسمی)" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">دیجی‌استور (فروشگاه رسمی)</SelectItem>
                      {sellers.filter((s) => s.id).map((s) => (
                        <SelectItem key={s.id} value={s.id}>{s.logo} {s.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {/* زمان آماده‌سازی */}
                <div className="space-y-1.5">
                  <Label>زمان آماده‌سازی (روز کاری)</Label>
                  <Input
                    dir="ltr"
                    inputMode="numeric"
                    value={form.preparationDays}
                    onChange={(e) => set("preparationDays", e.target.value.replace(/\D/g, "").slice(0, 2))}
                    placeholder="0"
                    className="text-left"
                  />
                  <p className="text-[10px] text-muted-foreground leading-4">
                    صفر یعنی آماده‌سازی فوری از انبار — در تخمین زمان تحویل به کاربر اضافه می‌شود
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label>قیمت (تومان) *</Label>
                  <Input dir="ltr" type="number" min={1000} step={1000} value={form.price} onChange={(e) => set("price", e.target.value)} />
                  {Number(form.price) > 0 && (
                    <p className="text-[11px] text-muted-foreground">
                      قیمت با حروف: <Money value={Number(form.price)} />
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label>تخفیف (٪)</Label>
                    <Input dir="ltr" type="number" min={0} max={90} value={form.discount} onChange={(e) => set("discount", e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>موجودی</Label>
                    <Input dir="ltr" type="number" min={0} value={form.stock} onChange={(e) => set("stock", e.target.value)} />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-digi/20 bg-digi/5 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-1.5 text-sm font-bold text-digi">
                  قیمت نهایی پس از تخفیف:
                  <span className="tabular-nums">{formatPrice(calcFinal(Number(form.price) || 0, Number(form.discount) || 0))} تومان</span>
                </div>
                {Number(form.discount) > 0 && (
                  <span className="text-[11px] text-muted-foreground">
                    سود مشتری: {formatPrice(Number(form.price) - calcFinal(Number(form.price), Number(form.discount)))} تومان
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-6">
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Switch checked={form.isAmazing} onCheckedChange={(v) => set("isAmazing", v)} />
                  پیشنهاد شگفت‌انگیز
                </label>
                <label className="flex items-center gap-2 text-sm cursor-pointer">
                  <Switch checked={form.freeShipping} onCheckedChange={(v) => set("freeShipping", v)} />
                  ارسال رایگان
                </label>
              </div>
            </TabsContent>

            {/* ============ تب توضیحات و محتوا ============ */}
            <TabsContent value="content" className="space-y-5 pt-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label>توضیحات / نقد و بررسی (ویرایشگر پیشرفته)</Label>
                  <span className="text-[11px] text-muted-foreground">هدینگ، لیست، جدول، تصویر، رنگ و لینک — مثل مقاله بلاگ</span>
                </div>
                <RichEditor
                  value={form.description}
                  onChange={(html) => set("description", html)}
                  placeholder="معرفی کامل محصول، ویژگی‌ها، تجربه کاربری… از H2 برای تیترها استفاده کنید"
                  minHeight={300}
                />
              </div>

              {/* ویژگی‌های کلیدی */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>ویژگی‌های کلیدی</Label>
                    <p className="text-[10.5px] text-muted-foreground mt-0.5">چند نکته کوتاه که زیر عنوان محصول در سایت نمایش داده می‌شوند</p>
                  </div>
                  <Button type="button" variant="outline" size="sm" className="h-7 gap-1"
                    onClick={() => set("keyFeatures", [...form.keyFeatures, ""])}>
                    <Plus className="w-3.5 h-3.5" /> ویژگی
                  </Button>
                </div>
                {form.keyFeatures.length === 0 && (
                  <p className="text-xs text-muted-foreground">مثال: «باتری ۵۰۰۰ میلی‌آمپر با شارژ سریع ۶۷ وات»</p>
                )}
                <div className="space-y-2">
                  {form.keyFeatures.map((f, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <span className="w-6 h-6 rounded-md bg-digi/10 text-digi grid place-items-center text-[11px] font-bold shrink-0">{fa(idx + 1)}</span>
                      <Input
                        value={f}
                        onChange={(e) => {
                          const kf = [...form.keyFeatures];
                          kf[idx] = e.target.value;
                          set("keyFeatures", kf);
                        }}
                        placeholder="یک ویژگی مهم و کوتاه"
                        className="text-[13px]"
                      />
                      <Button type="button" variant="ghost" size="icon" className="w-8 h-8 shrink-0 text-digi"
                        onClick={() => set("keyFeatures", form.keyFeatures.filter((_, i) => i !== idx))} aria-label="حذف ویژگی">
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>

              {/* گارانتی و مرجوعی */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1.5">
                  <Label>گارانتی</Label>
                  <Input
                    value={form.warranty}
                    onChange={(e) => set("warranty", e.target.value)}
                    placeholder="مثلاً ۱۸ ماه گارانتی شرکتی"
                    list="warranty-suggestions"
                  />
                  <datalist id="warranty-suggestions">
                    {WARRANTY_SUGGESTIONS.map((w) => <option key={w} value={w} />)}
                  </datalist>
                  <p className="text-[10px] text-muted-foreground leading-4">در باکس «فروشنده و گارانتی» صفحه محصول نمایش داده می‌شود</p>
                </div>
                <div className="space-y-1.5">
                  <Label>شرایط مرجوعی و ارسال (اختیاری)</Label>
                  <Textarea
                    rows={3}
                    value={form.returnPolicy}
                    onChange={(e) => set("returnPolicy", e.target.value)}
                    placeholder="مثلاً: امکان مرجوعی تا ۷ روز، ارسال تهران زیر ۲۴ ساعت…"
                    className="text-[13px]"
                  />
                  <p className="text-[10px] text-muted-foreground leading-4">خالی بماند = متن پیش‌فرض ضمانت اصالت و مرجوعی ۷ روزه</p>
                </div>
              </div>
            </TabsContent>

            {/* ============ تب تصاویر و رنگ‌ها ============ */}
            <TabsContent value="media" className="space-y-5 pt-3">
              {/* images */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>تصاویر محصول (حداقل ۱ مورد) *</Label>
                    <p className="text-[10.5px] text-muted-foreground mt-0.5">تصویر اول = تصویر اصلی؛ با فلش‌ها ترتیب را عوض کنید</p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button type="button" variant="outline" size="sm" className="h-7 gap-1 text-digi border-digi/30 hover:bg-digi/5"
                      onClick={() => setMediaPicker(true)}>
                      <ImagePlus className="w-3.5 h-3.5" /> از کتابخانه
                    </Button>
                    <Button type="button" variant="outline" size="sm" className="h-7 gap-1"
                      onClick={() => set("images", [...form.images, { url: "" }])}>
                      <Plus className="w-3.5 h-3.5" /> تصویر
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  {form.images.map((img, idx) => (
                    <div key={idx} className="flex items-center gap-1.5">
                      <span className="w-11 h-11 rounded-lg overflow-hidden bg-secondary border border-border shrink-0 relative">
                        {img.url ? (
                          <Image src={img.url} alt={`تصویر ${idx + 1}`} fill sizes="44px" className="object-cover" unoptimized />
                        ) : (
                          <span className="w-full h-full grid place-items-center text-[10px] text-muted-foreground">{fa(idx + 1)}</span>
                        )}
                        {idx === 0 && img.url && (
                          <span className="absolute bottom-0 inset-x-0 bg-digi text-white text-[8px] text-center py-0.5 font-bold">اصلی</span>
                        )}
                      </span>
                      <Input
                        dir="ltr"
                        value={img.url}
                        onChange={(e) => {
                          const images = [...form.images];
                          images[idx] = { url: e.target.value };
                          set("images", images);
                        }}
                        placeholder="https://..."
                        className="text-xs"
                      />
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Button type="button" variant="ghost" size="icon" className="w-7 h-7" disabled={idx === 0}
                          onClick={() => moveImage(idx, -1)} aria-label="بالا">
                          <ArrowUp className="w-3.5 h-3.5" />
                        </Button>
                        <Button type="button" variant="ghost" size="icon" className="w-7 h-7" disabled={idx === form.images.length - 1}
                          onClick={() => moveImage(idx, 1)} aria-label="پایین">
                          <ArrowDown className="w-3.5 h-3.5" />
                        </Button>
                        {form.images.length > 1 && (
                          <Button type="button" variant="ghost" size="icon" className="w-7 h-7 text-digi"
                            onClick={() => set("images", form.images.filter((_, i) => i !== idx))} aria-label="حذف تصویر">
                            <X className="w-4 h-4" />
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* ویدیو */}
              <div className="space-y-2">
                <div>
                  <Label>ویدیوی محصول (اختیاری)</Label>
                  <p className="text-[10.5px] text-muted-foreground mt-0.5">لینک مستقیم فایل (mp4/webm) یا یوتیوب یا آپارات — در گالری صفحه کالا با دکمه پخش نمایش داده می‌شود</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-11 h-11 rounded-lg overflow-hidden bg-black/5 border border-border shrink-0 grid place-items-center">
                    <Video className="w-5 h-5 text-muted-foreground" />
                  </span>
                  <Input
                    dir="ltr"
                    value={form.videoUrl}
                    onChange={(e) => set("videoUrl", e.target.value)}
                    placeholder="https://www.youtube.com/watch?v=… / https://…/video.mp4 / aparat.com/v/…"
                    className="text-xs"
                  />
                  {form.videoUrl && (
                    <Button type="button" variant="ghost" size="icon" className="w-7 h-7 text-digi shrink-0"
                      onClick={() => set("videoUrl", "")} aria-label="حذف ویدیو">
                      <X className="w-4 h-4" />
                    </Button>
                  )}
                </div>
                {(() => {
                  const v = parseVideoUrl(form.videoUrl);
                  if (!form.videoUrl.trim()) return null;
                  if (!v) {
                    return (
                      <p className="text-[10.5px] text-digi">لینک معتبر نیست — فقط لینک مستقیم ویدیو، یوتیوب یا آپارات پشتیبانی می‌شود</p>
                    );
                  }
                  return (
                    <div className="space-y-1.5">
                      <div className="w-full max-w-xs aspect-video rounded-lg overflow-hidden border border-border bg-black">
                        <VideoPlayer src={v.src} kind={v.kind} poster={form.images[0]?.url} className="w-full h-full object-contain" />
                      </div>
                      <p className="text-[10.5px] text-emerald-600 flex items-center gap-1">
                        <Video className="w-3.5 h-3.5" /> ویدیوی «{v.label}» — پیش‌نمایش بالا، در صفحه کالا با دکمه پخش نمایش داده می‌شود
                      </p>
                    </div>
                  );
                })()}
              </div>

              {/* colors */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>رنگ‌ها</Label>
                  <Button type="button" variant="outline" size="sm" className="h-7 gap-1"
                    onClick={() => set("colors", [...form.colors, { name: "", hex: "#000000" }])}>
                    <Plus className="w-3.5 h-3.5" /> رنگ
                  </Button>
                </div>
                {form.colors.length === 0 && <p className="text-xs text-muted-foreground">رنگی اضافه نشده است (اختیاری)</p>}
                <div className="space-y-2">
                  {form.colors.map((c, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="color"
                        value={c.hex}
                        onChange={(e) => {
                          const colors = [...form.colors];
                          colors[idx] = { ...c, hex: e.target.value };
                          set("colors", colors);
                        }}
                        className="w-10 h-10 rounded-md border border-border cursor-pointer bg-background shrink-0"
                        aria-label="انتخاب رنگ"
                      />
                      <Input
                        value={c.name}
                        onChange={(e) => {
                          const colors = [...form.colors];
                          colors[idx] = { ...c, name: e.target.value };
                          set("colors", colors);
                        }}
                        placeholder="نام رنگ، مثلاً مشکی"
                        className="text-xs"
                      />
                      <Button type="button" variant="ghost" size="icon" className="w-8 h-8 shrink-0 text-digi"
                        onClick={() => set("colors", form.colors.filter((_, i) => i !== idx))} aria-label="حذف رنگ">
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>

            {/* ============ تب مشخصات فنی ============ */}
            <TabsContent value="specs" className="space-y-4 pt-3">
              {/* قالب‌های آماده */}
              <div>
                <Label className="text-[13px]">قالب‌های آماده — با یک کلیک مشخصات متداول هر دسته اضافه می‌شود</Label>
                <div className="flex flex-wrap gap-2 mt-2">
                  {SPEC_TEMPLATES.map((t) => (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => applySpecTemplate(t)}
                      className="flex items-center gap-1.5 rounded-full border border-border bg-secondary/40 hover:border-digi/40 hover:bg-digi/5 px-3.5 py-1.5 text-xs font-medium transition-colors"
                    >
                      <span>{t.icon}</span> {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>مشخصات فنی (جدول مشخصات صفحه محصول)</Label>
                  <Button type="button" variant="outline" size="sm" className="h-7 gap-1"
                    onClick={() => set("specs", [...form.specs, { key: "", value: "" }])}>
                    <Plus className="w-3.5 h-3.5" /> مشخصه
                  </Button>
                </div>
                {form.specs.length === 0 && <p className="text-xs text-muted-foreground">مشخصه‌ای اضافه نشده است (اختیاری)</p>}
                <div className="space-y-2">
                  {form.specs.map((s, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <Input
                        value={s.key}
                        onChange={(e) => {
                          const specs = [...form.specs];
                          specs[idx] = { ...s, key: e.target.value };
                          set("specs", specs);
                        }}
                        placeholder="عنوان، مثلاً حافظه داخلی"
                        className="text-xs"
                      />
                      <Input
                        value={s.value}
                        onChange={(e) => {
                          const specs = [...form.specs];
                          specs[idx] = { ...s, value: e.target.value };
                          set("specs", specs);
                        }}
                        placeholder="مقدار، مثلاً ۲۵۶ گیگابایت"
                        className="text-xs"
                      />
                      <Button type="button" variant="ghost" size="icon" className="w-8 h-8 shrink-0 text-digi"
                        onClick={() => set("specs", form.specs.filter((_, i) => i !== idx))} aria-label="حذف مشخصه">
                        <X className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>
                {form.specs.length > 0 && (
                  <p className="text-[11px] text-muted-foreground">{fa(form.specs.length)} مشخصه ثبت شده — ردیف‌های ناقص هنگام ذخیره حذف می‌شوند</p>
                )}
              </div>
            </TabsContent>

            {/* ============ تب سئو — پنل Yoast-گونه ============ */}
            <TabsContent value="seo" className="space-y-4 pt-3">
              <p className="text-[11px] text-muted-foreground leading-5 rounded-lg bg-secondary/40 border border-border px-3 py-2.5">
                کلیدواژه کانونی را وارد کنید تا تحلیل زنده سئو و خوانایی انجام شود — خالی بماند = متن خودکار هوشمند از روی نام محصول و قیمت ساخته می‌شود.
              </p>
              <SeoPanel
                title={form.metaTitle || form.title}
                description={form.metaDescription || `خرید ${form.title || "محصول"} از ${form.brand || "برند"} با بهترین قیمت — موجود در انبار دیجی‌استور با ارسال سریع و ضمانت اصالت کالا`}
                content={form.description}
                focusKeyword={form.focusKeyword}
                onKeywordChange={(kw) => set("focusKeyword", kw)}
                onTitleChange={(t) => set("metaTitle", t)}
                onDescriptionChange={(d) => set("metaDescription", d)}
                kind="product"
                compact
              />
            </TabsContent>

            {/* ============ تب آمار ============ */}
            <TabsContent value="stats" className="space-y-4 pt-3">
              <p className="text-xs text-muted-foreground leading-5 rounded-lg bg-secondary/40 border border-border px-3 py-2.5">
                این اعداد در کارت و صفحه محصول نمایش داده می‌شوند. امتیاز به‌صورت خودکار از میانگین دیدگاه‌ها هم محاسبه می‌شود؛
                مقدار دستی فقط وقتی معنا دارد که بخواهید نمایش اولیه را تنظیم کنید.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
                <div className="space-y-1.5">
                  <Label>امتیاز (۰ تا ۵)</Label>
                  <Input dir="ltr" type="number" min={0} max={5} step={0.1} value={form.rating}
                    onChange={(e) => set("rating", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>تعداد دیدگاه</Label>
                  <Input dir="ltr" type="number" min={0} value={form.reviewCount}
                    onChange={(e) => set("reviewCount", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>تعداد فروش</Label>
                  <Input dir="ltr" type="number" min={0} value={form.sold}
                    onChange={(e) => set("sold", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label>تعداد بازدید</Label>
                  <Input dir="ltr" type="number" min={0} value={form.viewed}
                    onChange={(e) => set("viewed", e.target.value)} />
                </div>
              </div>
            </TabsContent>
          </Tabs>

          {/* sticky footer */}
          <div className="flex items-center gap-2 pt-3 border-t border-border sticky bottom-0 bg-card pb-1">
            <Button type="submit" disabled={saving} className="gap-1.5">
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              {product ? "ذخیره تغییرات" : "ایجاد محصول"}
            </Button>
            <Button type="button" variant="outline" onClick={onClose}>انصراف</Button>
            {product && (
              <span className="ms-auto text-[11px] text-muted-foreground flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-500" />
                قیمت نهایی: {formatPrice(calcFinal(Number(form.price) || 0, Number(form.discount) || 0))} تومان
              </span>
            )}
          </div>
        </form>

        {/* انتخاب تصویر از کتابخانه */}
        <MediaPickerDialog
          open={mediaPicker}
          onOpenChange={setMediaPicker}
          mode="admin"
          onSelect={(url) => {
            if (!form.images.some((i) => i.url === url)) {
              set("images", [...form.images, { url }]);
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
