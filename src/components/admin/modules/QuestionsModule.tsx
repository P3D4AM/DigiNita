"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Loader2, MessageCircleQuestion, Search, Send, ShieldCheck, ThumbsUp, Trash2 } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { useApp } from "@/store/useApp";
import { adminFetch, useAdmin } from "@/store/useAdmin";
import { fa, timeAgo } from "@/lib/persian";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { EmptyState, ModuleHeader, TableSkeleton } from "@/components/admin/shared";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface AdminQuestion {
  id: string;
  body: string;
  answer: string | null;
  answeredAt: string | null;
  likes: number;
  createdAt: string;
  user: { name: string; phone: string };
  product: { id: string; title: string; image: string };
}

/** Q&A moderation module — answer / delete customer questions */
export function QuestionsModule() {
  const user = useAuth((s) => s.user);
  const navigate = useApp((s) => s.navigate);
  const tick = useAdmin((s) => s.tick);
  const refreshAll = useAdmin((s) => s.refresh);

  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [stats, setStats] = useState({ answered: 0, pending: 0 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [status, setStatus] = useState("pending");
  const [deleting, setDeleting] = useState<AdminQuestion | null>(null);
  const [answering, setAnswering] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [sending, setSending] = useState(false);

  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setDebounced(search), 350);
    return () => { if (searchTimer.current) clearTimeout(searchTimer.current); };
  }, [search]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const params = new URLSearchParams({ status, q: debounced });
    try {
      const d = await adminFetch(user)(`/api/admin/questions?${params}`);
      setQuestions(d.questions);
      setStats(d.stats || { answered: 0, pending: 0 });
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  }, [user, status, debounced]);

  useEffect(() => { load(); }, [load, tick]);

  async function submitAnswer() {
    if (!user || !answering || !answerText.trim()) return;
    setSending(true);
    try {
      await adminFetch(user)(`/api/admin/questions`, {
        method: "PATCH",
        body: JSON.stringify({ id: answering, answer: answerText }),
      });
      toast.success("پاسخ ثبت و منتشر شد");
      setAnswering(null);
      setAnswerText("");
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setSending(false);
    }
  }

  async function handleDelete() {
    if (!deleting || !user) return;
    try {
      await adminFetch(user)(`/api/admin/questions?id=${deleting.id}`, { method: "DELETE" });
      toast.success("پرسش حذف شد");
      setDeleting(null);
      refreshAll();
      load();
    } catch (e: any) {
      toast.error(e.message);
      setDeleting(null);
    }
  }

  const tabs = [
    { id: "pending", label: "در انتظار پاسخ", count: stats.pending },
    { id: "answered", label: "پاسخ داده‌شده", count: stats.answered },
    { id: "all", label: "همه", count: stats.pending + stats.answered },
  ];

  return (
    <div>
      <ModuleHeader
        title="پرسش و پاسخ"
        description={`${fa(stats.pending)} پرسش در انتظار پاسخ — ${fa(stats.answered)} پرسش پاسخ داده شده`}
      />

      {/* toolbar */}
      <div className="rounded-xl border border-border bg-card p-3.5 mb-4 flex flex-wrap items-center gap-2.5">
        <div className="flex rounded-lg bg-background border border-border p-1 gap-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setStatus(t.id)}
              className={cn(
                "px-3 h-8 rounded-md text-xs font-bold transition-colors",
                status === t.id ? "bg-digi text-white" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t.label}
              <span className={cn("ms-1.5", status === t.id ? "text-white/80" : "text-muted-foreground/70")}>
                {fa(t.count)}
              </span>
            </button>
          ))}
        </div>
        <div className="relative flex-1 min-w-52">
          <Search className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در متن پرسش یا نام کالا..."
            className="ps-9 bg-background"
          />
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-border bg-card p-5"><TableSkeleton rows={3} cols={3} /></div>
      ) : questions.length === 0 ? (
        <div className="rounded-xl border border-border bg-card"><EmptyState text="پرسشی یافت نشد" /></div>
      ) : (
        <div className="space-y-3">
          {questions.map((q) => (
            <article key={q.id} className="rounded-xl border border-border bg-card p-4 sm:p-5">
              {/* header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {q.product.image && (
                    <button
                      onClick={() => navigate({ type: "product", productId: q.product.id })}
                      className="relative w-11 h-11 rounded-lg overflow-hidden bg-secondary shrink-0"
                      aria-label={q.product.title}
                    >
                      <Image src={q.product.image} alt={q.product.title} fill sizes="44px" className="object-cover" unoptimized />
                    </button>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold line-clamp-1 max-w-72">{q.product.title}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {q.user.name} — <span dir="auto">{timeAgo(q.createdAt)}</span>
                      {q.likes > 0 && (
                        <span className="ms-2 inline-flex items-center gap-0.5">
                          <ThumbsUp className="w-3 h-3" /> {fa(q.likes)}
                        </span>
                      )}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {q.answer ? (
                    <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 rounded-full px-2.5 py-1">
                      <Check className="w-3.5 h-3.5" /> پاسخ داده شد
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 rounded-full px-2.5 py-1">
                      <MessageCircleQuestion className="w-3.5 h-3.5" /> بی‌پاسخ
                    </span>
                  )}
                  <Button
                    variant="ghost" size="icon" className="w-8 h-8 text-digi"
                    onClick={() => setDeleting(q)} aria-label="حذف پرسش"
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>

              {/* question body */}
              <p className="mt-3 text-sm font-medium leading-7 flex items-start gap-2">
                <MessageCircleQuestion className="w-4 h-4 text-digi shrink-0 mt-1.5" />
                {q.body}
              </p>

              {/* existing answer */}
              {q.answer && (
                <div className="mt-3 rounded-xl bg-emerald-500/5 border border-emerald-500/20 p-3.5">
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-1 flex items-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5" /> پاسخ ثبت‌شده
                  </p>
                  <p className="text-xs sm:text-[13px] text-foreground/85 leading-6">{q.answer}</p>
                </div>
              )}

              {/* answer box */}
              {answering === q.id ? (
                <div className="mt-3 rounded-xl border border-digi/30 bg-digi/5 p-3.5">
                  <Textarea
                    value={answerText}
                    onChange={(e) => setAnswerText(e.target.value)}
                    placeholder="پاسخ خود را به‌صورت حرفه‌ای و کامل بنویسید…"
                    rows={3}
                    className="bg-background text-sm leading-6"
                    autoFocus
                  />
                  <div className="flex items-center gap-2 mt-2.5">
                    <Button size="sm" onClick={submitAnswer} disabled={sending || !answerText.trim()} className="gap-1.5">
                      {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                      انتشار پاسخ
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => { setAnswering(null); setAnswerText(""); }}>
                      انصراف
                    </Button>
                  </div>
                </div>
              ) : (
                <Button
                  size="sm" variant="outline"
                  onClick={() => { setAnswering(q.id); setAnswerText(q.answer || ""); }}
                  className="mt-3 gap-1.5 text-xs"
                >
                  <Send className="w-3.5 h-3.5" />
                  {q.answer ? "ویرایش پاسخ" : "پاسخ به این پرسش"}
                </Button>
              )}
            </article>
          ))}
        </div>
      )}

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف پرسش</AlertDialogTitle>
            <AlertDialogDescription>
              آیا از حذف این پرسش مطمئن هستید؟ در صورت وجود پاسخ، پاسخ نیز حذف خواهد شد.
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
