"use client";

/* ================================================================
   RichEditor — ویرایشگر متن پیشرفته (WYSIWYG) بر پایه TipTap
   - تولبار کامل فارسی و RTL: هدینگ، بولد/کج/زیرخط، رنگ و هایلایت،
     لیست، تراز، نقل‌قول، بلوک کد، لینک، تصویر (کتابخانه + URL)، جدول
   - حالت HTML برای کاربران حرفه‌ای + شمارش کلمات
   - خروجی HTML — سازگار با محتوای بلاگ و توضیحات محصول
   ================================================================ */

import { useEffect, useRef, useState } from "react";
import { useEditor, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import TextAlign from "@tiptap/extension-text-align";
import TiptapImage from "@tiptap/extension-image";
import TiptapLink from "@tiptap/extension-link";
import Table from "@tiptap/extension-table";
import TableRow from "@tiptap/extension-table-row";
import TableCell from "@tiptap/extension-table-cell";
import TableHeader from "@tiptap/extension-table-header";
import TextStyle from "@tiptap/extension-text-style";
import Color from "@tiptap/extension-color";
import Highlight from "@tiptap/extension-highlight";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Placeholder from "@tiptap/extension-placeholder";
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Baseline, Bold, Code2, Highlighter, Image as ImageIcon,
  Italic, Link2, Link2Off, List, ListOrdered, Loader2, Minus, Palette, Quote, Redo2, Strikethrough,
  Subscript as SubIcon, Superscript as SupIcon, Table as TableIcon, Trash2, Type, Underline as UnderlineIcon,
  Undo2, RemoveFormatting, ArrowDownWideNarrow, Rows3, Columns3, Plus, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MediaPickerDialog } from "@/components/admin/MediaPicker";
import { cn } from "@/lib/utils";
import { fa } from "@/lib/persian";

const TEXT_COLORS = ["#1f2937", "#ef4056", "#ea580c", "#d97706", "#16a34a", "#0891b2", "#2563eb", "#7c3aed", "#db2777", "#78716c"];
const HIGHLIGHT_COLORS = ["#fef08a", "#fde68a", "#bbf7d0", "#a7f3d0", "#bfdbfe", "#ddd6fe", "#fbcfe8", "#fecaca"];

/* ---------- دکمه تولبار ---------- */
function TBtn({
  onClick, active, disabled, title, children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()} /* حفظ انتخاب متن هنگام کلیک تولبار */
      onClick={onClick}
      className={cn(
        "h-8 min-w-8 px-1.5 rounded-md inline-flex items-center justify-center gap-1 text-muted-foreground transition-colors",
        "hover:bg-secondary hover:text-foreground",
        active && "bg-digi/10 text-digi hover:bg-digi/15 hover:text-digi",
        disabled && "opacity-40 pointer-events-none"
      )}
    >
      {children}
    </button>
  );
}

function ToolbarSep() {
  return <span className="w-px h-5 bg-border mx-0.5 shrink-0" />;
}

/* ================================================================ */
export function RichEditor({
  value,
  onChange,
  placeholder = "از اینجا شروع به نوشتن کنید…",
  minHeight = 280,
  sellerUserId,
  className,
}: {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  minHeight?: number;
  /** حالت فروشنده (پنل فروشندگان) — کتابخانه عمومی فروشنده */
  sellerUserId?: string;
  className?: string;
}) {
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const [htmlMode, setHtmlMode] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const [imgOpen, setImgOpen] = useState(false);
  const [imgUrl, setImgUrl] = useState("");
  const [imgAlt, setImgAlt] = useState("");
  const [mediaOpen, setMediaOpen] = useState(false);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit,
      Underline,
      TextStyle,
      Color,
      Highlight.configure({ multicolor: true }),
      Subscript,
      Superscript,
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      TiptapImage.configure({ inline: false, allowBase64: true }),
      TiptapLink.configure({ openOnClick: false, autolink: true, defaultProtocol: "https" }),
      Placeholder.configure({ placeholder }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
    ],
    content: value || "",
    editorProps: {
      attributes: {
        dir: "rtl",
        class: "rich-editor-content ProseMirror",
        spellcheck: "false",
      },
    },
    onUpdate: ({ editor: ed }) => onChangeRef.current(ed.getHTML()),
  });

  /* همگام‌سازی مقدار خارجی (مثل ویرایش پست دیگر) — بدون پرش مکان‌نما */
  useEffect(() => {
    if (!editor || htmlMode) return;
    if ((value ?? "") !== editor.getHTML()) {
      editor.commands.setContent(value || "", false);
    }
  }, [value, editor, htmlMode]);

  if (!editor) {
    return (
      <div className={cn("rich-editor rounded-xl border border-border bg-card overflow-hidden", className)}>
        <div className="h-12 border-b border-border bg-secondary/30" />
        <div className="grid place-items-center text-muted-foreground text-xs gap-2" style={{ minHeight }}>
          <Loader2 className="w-5 h-5 animate-spin" />
          در حال بارگذاری ویرایشگر…
        </div>
      </div>
    );
  }

  /* ---------- عملیات‌ها ---------- */
  const openLinkDialog = () => {
    setLinkUrl(editor.getAttributes("link").href || "");
    setLinkOpen(true);
  };

  const applyLink = () => {
    let url = linkUrl.trim();
    if (!url) {
      editor.chain().focus().unsetLink().run();
    } else {
      if (!/^(https?:\/\/|mailto:|tel:|#|\/)/i.test(url)) url = `https://${url}`;
      editor.chain().focus().setLink({ href: url, target: "_blank" }).run();
    }
    setLinkOpen(false);
  };

  const insertImageByUrl = () => {
    const url = imgUrl.trim();
    if (!url) return;
    editor.chain().focus().setImage({ src: url, alt: imgAlt.trim() || undefined }).run();
    setImgOpen(false);
    setImgUrl("");
    setImgAlt("");
  };

  const text = editor.getText();
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const chars = text.replace(/\n/g, "").length;

  return (
    <div className={cn("rich-editor rounded-xl border border-border bg-card overflow-hidden focus-within:border-digi/50 transition-colors", className)}>
      {/* ================= تولبار ================= */}
      {!htmlMode && (
        <div className="flex flex-wrap items-center gap-0.5 p-1.5 border-b border-border bg-secondary/20 sticky top-0 z-10" dir="rtl">
          <TBtn title="بازگردانی (Ctrl+Z)" onClick={() => editor.chain().focus().undo().run()} disabled={!editor.can().undo()}>
            <Undo2 className="w-4 h-4" />
          </TBtn>
          <TBtn title="تکرار (Ctrl+Y)" onClick={() => editor.chain().focus().redo().run()} disabled={!editor.can().redo()}>
            <Redo2 className="w-4 h-4" />
          </TBtn>
          <ToolbarSep />

          <TBtn title="متن معمولی" active={editor.isActive("paragraph")} onClick={() => editor.chain().focus().setParagraph().run()}>
            <Type className="w-4 h-4" />
          </TBtn>
          <TBtn title="تیتر اصلی (H2)" active={editor.isActive("heading", { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
            <span className="text-[13px] font-black leading-none">H2</span>
          </TBtn>
          <TBtn title="تیتر فرعی (H3)" active={editor.isActive("heading", { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
            <span className="text-[12px] font-black leading-none">H3</span>
          </TBtn>
          <ToolbarSep />

          <TBtn title="درشت (Ctrl+B)" active={editor.isActive("bold")} onClick={() => editor.chain().focus().toggleBold().run()} disabled={!editor.can().chain().focus().toggleBold().run()}>
            <Bold className="w-4 h-4" />
          </TBtn>
          <TBtn title="کج (Ctrl+I)" active={editor.isActive("italic")} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <Italic className="w-4 h-4" />
          </TBtn>
          <TBtn title="زیرخط (Ctrl+U)" active={editor.isActive("underline")} onClick={() => editor.chain().focus().toggleUnderline().run()}>
            <UnderlineIcon className="w-4 h-4" />
          </TBtn>
          <TBtn title="خط‌خورده" active={editor.isActive("strike")} onClick={() => editor.chain().focus().toggleStrike().run()}>
            <Strikethrough className="w-4 h-4" />
          </TBtn>
          <TBtn title="بالانویس" active={editor.isActive("superscript")} onClick={() => editor.chain().focus().toggleSuperscript().run()}>
            <SupIcon className="w-4 h-4" />
          </TBtn>
          <TBtn title="زیرنویس" active={editor.isActive("subscript")} onClick={() => editor.chain().focus().toggleSubscript().run()}>
            <SubIcon className="w-4 h-4" />
          </TBtn>
          <ToolbarSep />

          {/* رنگ متن */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="رنگ متن"
                onMouseDown={(e) => e.preventDefault()}
                className="h-8 min-w-8 px-1.5 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              >
                <Palette className="w-4 h-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-3" dir="rtl" align="start">
              <p className="text-xs font-bold mb-2">رنگ متن</p>
              <div className="grid grid-cols-5 gap-1.5">
                {TEXT_COLORS.map((c) => (
                  <button
                    key={c} type="button" title={c}
                    className="w-7 h-7 rounded-md border border-border hover:scale-110 transition-transform"
                    style={{ background: c }}
                    onClick={() => editor.chain().focus().setColor(c).run()}
                  />
                ))}
              </div>
              <Button variant="outline" size="sm" className="w-full mt-2.5 h-7 text-[11px]" onClick={() => editor.chain().focus().unsetColor().run()}>
                <X className="w-3 h-3 ml-1" /> پاک کردن رنگ
              </Button>
            </PopoverContent>
          </Popover>

          {/* هایلایت */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="هایلایت (زیرخط رنگی)"
                onMouseDown={(e) => e.preventDefault()}
                className="h-8 min-w-8 px-1.5 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              >
                <Highlighter className="w-4 h-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-3" dir="rtl" align="start">
              <p className="text-xs font-bold mb-2">رنگ هایلایت</p>
              <div className="grid grid-cols-4 gap-1.5">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c} type="button" title={c}
                    className="w-7 h-7 rounded-md border border-border hover:scale-110 transition-transform"
                    style={{ background: c }}
                    onClick={() => editor.chain().focus().toggleHighlight({ color: c }).run()}
                  />
                ))}
              </div>
              <Button variant="outline" size="sm" className="w-full mt-2.5 h-7 text-[11px]" onClick={() => editor.chain().focus().unsetHighlight().run()}>
                <X className="w-3 h-3 ml-1" /> حذف هایلایت
              </Button>
            </PopoverContent>
          </Popover>
          <ToolbarSep />

          <TBtn title="لیست نقطه‌ای" active={editor.isActive("bulletList")} onClick={() => editor.chain().focus().toggleBulletList().run()}>
            <List className="w-4 h-4" />
          </TBtn>
          <TBtn title="لیست شماره‌دار" active={editor.isActive("orderedList")} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
            <ListOrdered className="w-4 h-4" />
          </TBtn>
          <TBtn title="نقل‌قول" active={editor.isActive("blockquote")} onClick={() => editor.chain().focus().toggleBlockquote().run()}>
            <Quote className="w-4 h-4" />
          </TBtn>
          <TBtn title="بلوک کد" active={editor.isActive("codeBlock")} onClick={() => editor.chain().focus().toggleCodeBlock().run()}>
            <Code2 className="w-4 h-4" />
          </TBtn>
          <ToolbarSep />

          <TBtn title="راست‌چین" active={editor.isActive({ textAlign: "right" })} onClick={() => editor.chain().focus().setTextAlign("right").run()}>
            <AlignRight className="w-4 h-4" />
          </TBtn>
          <TBtn title="وسط‌چین" active={editor.isActive({ textAlign: "center" })} onClick={() => editor.chain().focus().setTextAlign("center").run()}>
            <AlignCenter className="w-4 h-4" />
          </TBtn>
          <TBtn title="چپ‌چین" active={editor.isActive({ textAlign: "left" })} onClick={() => editor.chain().focus().setTextAlign("left").run()}>
            <AlignLeft className="w-4 h-4" />
          </TBtn>
          <TBtn title="تراز دوطرفه" active={editor.isActive({ textAlign: "justify" })} onClick={() => editor.chain().focus().setTextAlign("justify").run()}>
            <AlignJustify className="w-4 h-4" />
          </TBtn>
          <ToolbarSep />

          <TBtn title="درج لینک" active={editor.isActive("link")} onClick={openLinkDialog}>
            <Link2 className="w-4 h-4" />
          </TBtn>
          {editor.isActive("link") && (
            <TBtn title="حذف لینک" onClick={() => editor.chain().focus().unsetLink().run()}>
              <Link2Off className="w-4 h-4" />
            </TBtn>
          )}
          <TBtn title="درج تصویر از کتابخانه" onClick={() => setMediaOpen(true)}>
            <ImageIcon className="w-4 h-4" />
          </TBtn>
          <TBtn title="درج تصویر با آدرس" onClick={() => setImgOpen(true)}>
            <Plus className="w-4 h-4" />
          </TBtn>
          <ToolbarSep />

          {/* جدول */}
          <Popover>
            <PopoverTrigger asChild>
              <button
                type="button"
                title="جدول"
                onMouseDown={(e) => e.preventDefault()}
                className={cn(
                  "h-8 min-w-8 px-1.5 rounded-md inline-flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors",
                  editor.isActive("table") && "bg-digi/10 text-digi"
                )}
              >
                <TableIcon className="w-4 h-4" />
              </button>
            </PopoverTrigger>
            <PopoverContent className="w-56 p-2" dir="rtl" align="start">
              <p className="text-xs font-bold px-1.5 mb-1.5">جدول</p>
              <div className="flex flex-col">
                <MenuRow icon={<TableIcon className="w-3.5 h-3.5" />} label="درج جدول ۳×۳" onClick={() => editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()} />
                <MenuRow icon={<Rows3 className="w-3.5 h-3.5" />} label="افزودن سطر بالا" onClick={() => editor.chain().focus().addRowBefore().run()} disabled={!editor.isActive("table")} />
                <MenuRow icon={<Rows3 className="w-3.5 h-3.5" />} label="افزودن سطر پایین" onClick={() => editor.chain().focus().addRowAfter().run()} disabled={!editor.isActive("table")} />
                <MenuRow icon={<Columns3 className="w-3.5 h-3.5" />} label="افزودن ستون قبل" onClick={() => editor.chain().focus().addColumnBefore().run()} disabled={!editor.isActive("table")} />
                <MenuRow icon={<Columns3 className="w-3.5 h-3.5" />} label="افزودن ستون بعد" onClick={() => editor.chain().focus().addColumnAfter().run()} disabled={!editor.isActive("table")} />
                <MenuRow icon={<Trash2 className="w-3.5 h-3.5" />} label="حذف سطر" onClick={() => editor.chain().focus().deleteRow().run()} disabled={!editor.isActive("table")} />
                <MenuRow icon={<Trash2 className="w-3.5 h-3.5" />} label="حذف ستون" onClick={() => editor.chain().focus().deleteColumn().run()} disabled={!editor.isActive("table")} />
                <MenuRow icon={<Trash2 className="w-3.5 h-3.5" />} label="حذف کل جدول" danger onClick={() => editor.chain().focus().deleteTable().run()} disabled={!editor.isActive("table")} />
              </div>
            </PopoverContent>
          </Popover>

          <TBtn title="خط جداکننده" onClick={() => editor.chain().focus().setHorizontalRule().run()}>
            <Minus className="w-4 h-4" />
          </TBtn>
          <ToolbarSep />

          <TBtn title="پاک کردن قالب‌بندی" onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>
            <RemoveFormatting className="w-4 h-4" />
          </TBtn>
        </div>
      )}

      {/* ================= ناحیه محتوا ================= */}
      {htmlMode ? (
        <textarea
          dir="ltr"
          spellCheck={false}
          value={value}
          onChange={(e) => onChangeRef.current(e.target.value)}
          className="w-full bg-background px-4 py-3 font-mono text-[12.5px] leading-7 text-foreground outline-none resize-y"
          style={{ minHeight }}
        />
      ) : (
        <div className="rich-editor-body bg-background" style={{ ["--rich-min-h" as string]: `${minHeight}px` }}>
          <EditorContent editor={editor} />
        </div>
      )}

      {/* ================= نوار وضعیت ================= */}
      <div className="flex items-center justify-between gap-3 px-3 py-1.5 border-t border-border bg-secondary/20 text-[10.5px] text-muted-foreground">
        <span className="tabular-nums">
          {fa(words)} کلمه · {fa(chars)} کاراکتر
        </span>
        <button
          type="button"
          onClick={() => setHtmlMode((v) => !v)}
          className={cn(
            "inline-flex items-center gap-1 px-2 py-0.5 rounded-md transition-colors hover:text-foreground",
            htmlMode && "text-digi font-bold"
          )}
        >
          <Code2 className="w-3 h-3" />
          {htmlMode ? "بازگشت به ویرایشگر بصری" : "ویرایش کد HTML"}
        </button>
      </div>

      {/* ================= دیالوگ لینک ================= */}
      <Dialog open={linkOpen} onOpenChange={setLinkOpen}>
        <DialogContent dir="rtl" className="max-w-sm">
          <DialogHeader>
            <DialogTitle>درج لینک</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>آدرس (URL)</Label>
              <Input
                dir="ltr"
                autoFocus
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyLink()}
                placeholder="https://example.com"
                className="text-left"
              />
            </div>
            <p className="text-[11px] text-muted-foreground leading-5">
              اگر متنی انتخاب کرده باشید لینک روی همان متن اعمال می‌شود؛ وگرنه آدرس درج می‌شود.
            </p>
            <div className="flex items-center gap-2 justify-end">
              {editor.isActive("link") && (
                <Button variant="outline" onClick={() => { editor.chain().focus().unsetLink().run(); setLinkOpen(false); }}>
                  حذف لینک
                </Button>
              )}
              <Button onClick={applyLink}>اعمال لینک</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ================= دیالوگ تصویر با آدرس ================= */}
      <Dialog open={imgOpen} onOpenChange={setImgOpen}>
        <DialogContent dir="rtl" className="max-w-sm">
          <DialogHeader>
            <DialogTitle>درج تصویر</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>آدرس تصویر</Label>
              <Input
                dir="ltr"
                autoFocus
                value={imgUrl}
                onChange={(e) => setImgUrl(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && insertImageByUrl()}
                placeholder="https://example.com/photo.jpg"
                className="text-left"
              />
            </div>
            <div className="space-y-1.5">
              <Label>متن جایگزین (اختیاری)</Label>
              <Input value={imgAlt} onChange={(e) => setImgAlt(e.target.value)} placeholder="توضیح تصویر برای سئو" />
            </div>
            <div className="flex items-center gap-2 justify-end">
              <Button variant="outline" onClick={() => { setMediaOpen(true); setImgOpen(false); }}>
                <ImageIcon className="w-4 h-4 ml-1" /> از کتابخانه تصاویر
              </Button>
              <Button onClick={insertImageByUrl} disabled={!imgUrl.trim()}>درج</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* کتابخانه تصاویر — ادمین: همه کتابخانه | فروشنده: کتابخانه عمومی */}
      <MediaPickerDialog
        open={mediaOpen}
        onOpenChange={setMediaOpen}
        mode={sellerUserId ? "seller" : "admin"}
        onSelect={(url) => editor.chain().focus().setImage({ src: url }).run()}
      />
    </div>
  );
}

/* ---------- ردیف منوی جدول ---------- */
function MenuRow({
  icon, label, onClick, disabled, danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-2.5 h-8 rounded-md text-xs text-right transition-colors hover:bg-secondary",
        danger && "text-digi hover:bg-digi/10",
        disabled && "opacity-40 pointer-events-none"
      )}
    >
      {icon}
      {label}
    </button>
  );
}
