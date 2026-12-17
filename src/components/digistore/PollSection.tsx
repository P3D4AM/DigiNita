"use client";

import { useState } from "react";
import { BarChart3, CheckCircle2, Loader2, Users, Vote } from "lucide-react";
import { useAuth } from "@/store/useApp";
import { useGamify } from "@/store/useGamify";
import { authFetch } from "@/lib/apiClient";
import { formatPrice, fa } from "@/lib/persian";
import type { PollItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/**
 * نظرسنجی محصول — کاربر رأی می‌دهد و نتایج درصدی بلافاصله نمایش داده می‌شود.
 * هر نظرسنجی مستقل است و پس از رأی، حالت نتایج نشان داده می‌شود.
 */
export function PollSection({ polls }: { polls: PollItem[] }) {
  if (!polls.length) {
    return (
      <p className="text-sm text-muted-foreground py-6 text-center">
        فعلاً نظرسنجی فعالی برای این محصول وجود ندارد.
      </p>
    );
  }
  return (
    <div className="space-y-4">
      {polls.map((poll) => (
        <PollCard key={poll.id} poll={poll} />
      ))}
    </div>
  );
}

function PollCard({ poll }: { poll: PollItem }) {
  // رأی کاربر در این نشست (بدون احراز هویت اجباری — رأی عمومی)
  const [voted, setVoted] = useState<string | null>(null);
  const [current, setCurrent] = useState(poll);
  const [submitting, setSubmitting] = useState(false);
  const user = useAuth((s) => s.user);
  const notifyGamify = useGamify((s) => s.notifyGamify);

  const total = current.totalVotes;
  const leaderId = current.options.reduce(
    (best, o) => (o.votes > (best?.votes ?? -1) ? o : best),
    undefined as PollItem["options"][number] | undefined
  )?.id;

  const vote = async (optionId: string) => {
    if (voted || submitting) return;
    setSubmitting(true);
    try {
      const res = await authFetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pollId: current.id, optionId }),
      });
      const d = await res.json();
      if (d.poll) {
        setCurrent(d.poll);
        setVoted(optionId);
        if (d.gamify) {
          notifyGamify(d.gamify);
          toast.success("رأی شما ثبت شد — +۱۰ امتیاز و +۵ XP گرفتید! ✨");
        } else {
          toast.success("رأی شما ثبت شد", { description: "ممنون که در نظرسنجی شرکت کردید" });
        }
      } else {
        toast.error(d.error || "خطا در ثبت رأی");
      }
    } catch {
      toast.error("خطا در ارتباط با سرور");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-xl border border-border bg-secondary/25 p-4 sm:p-5">
      <div className="flex items-start gap-2.5 mb-4">
        <span className="w-9 h-9 rounded-lg digi-gradient grid place-items-center text-white shrink-0">
          <Vote className="w-4.5 h-4.5" />
        </span>
        <div className="flex-1">
          <h3 className="font-bold text-sm text-foreground leading-6">{current.question}</h3>
          <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            {formatPrice(total)} شرکت‌کننده
            {!voted && <span className="text-digi">• رأی شما؟</span>}
          </p>
        </div>
      </div>

      <div className="space-y-2.5">
        {current.options.map((o) => {
          const isChosen = voted === o.id;
          const showResult = !!voted;
          return (
            <button
              key={o.id}
              onClick={() => vote(o.id)}
              disabled={!!voted || submitting}
              className={cn(
                "relative w-full rounded-lg border overflow-hidden text-right transition-all group",
                voted
                  ? "cursor-default border-border bg-card"
                  : "cursor-pointer border-border bg-card hover:border-digi/50 hover:shadow-sm",
                isChosen && "border-digi/50 ring-1 ring-digi/30"
              )}
            >
              {/* result bar */}
              {showResult && (
                <span
                  className={cn(
                    "absolute inset-y-0 right-0 transition-all duration-700",
                    o.id === leaderId ? "bg-emerald-500/10" : "bg-digi/5"
                  )}
                  style={{ width: `${o.pct}%` }}
                />
              )}
              <span className="relative flex items-center gap-2.5 px-3.5 h-11">
                {showResult ? (
                  <>
                    {isChosen ? (
                      <CheckCircle2 className="w-4.5 h-4.5 text-digi shrink-0" />
                    ) : (
                      <span className={cn(
                        "w-3.5 h-3.5 rounded-full border-2 shrink-0",
                        o.id === leaderId ? "border-emerald-500" : "border-muted-foreground/40"
                      )} />
                    )}
                    <span className={cn(
                      "flex-1 text-xs",
                      isChosen || o.id === leaderId ? "font-bold text-foreground" : "text-foreground/80"
                    )}>
                      {o.text}
                    </span>
                    {o.id === leaderId && total > 0 && (
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                        پیشتاز
                      </span>
                    )}
                    <span className="text-[10px] text-muted-foreground tnum shrink-0">
                      {formatPrice(o.votes)} رأی
                    </span>
                    <span className="text-xs font-extrabold tnum w-10 text-left shrink-0 text-foreground">
                      {fa(o.pct)}٪
                    </span>
                  </>
                ) : (
                  <>
                    <span className="w-3.5 h-3.5 rounded-full border-2 border-muted-foreground/40 group-hover:border-digi/60 transition-colors shrink-0" />
                    <span className="flex-1 text-xs text-foreground/90 group-hover:text-foreground group-hover:font-medium transition-colors">
                      {o.text}
                    </span>
                    {submitting && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                    )}
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>

      {voted && (
        <p className="text-[10px] text-muted-foreground mt-3 flex items-center gap-1.5">
          <BarChart3 className="w-3.5 h-3.5 text-digi" />
          رأی شما ثبت شد — نتایج بر اساس {formatPrice(total)} رأی کاربران به‌روزرسانی شد
        </p>
      )}
    </div>
  );
}
