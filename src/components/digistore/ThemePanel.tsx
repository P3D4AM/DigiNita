"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { Check, Moon, Palette, Sun } from "lucide-react";
import { ACCENTS, useAccentTheme } from "@/store/useTheme";
import { cn } from "@/lib/utils";
import {
  Popover, PopoverContent, PopoverTrigger,
} from "@/components/ui/popover";

/**
 * Site theme panel — light/dark mode + accent color picker.
 * Accessible from the store header (palette icon).
 */
export function ThemePanel({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme } = useTheme();
  const accent = useAccentTheme((s) => s.accent);
  const setAccent = useAccentTheme((s) => s.setAccent);

  const mounted = useSyncExternalStore(() => () => {}, () => true, () => false);
  const isDark = theme === "dark";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          aria-label="تنظیمات تم سایت"
          title="تم سایت"
          className={cn(
            "relative rounded-lg hover:bg-secondary text-foreground transition-colors",
            compact ? "p-2" : "p-2.5"
          )}
        >
          <span className="relative block">
            <Palette className={cn(compact ? "w-4.5 h-4.5" : "w-5 h-5")} />
            <span
              className="absolute -bottom-0.5 -left-0.5 w-2 h-2 rounded-full border border-background"
              style={{ backgroundColor: ACCENTS.find((a) => a.id === accent)?.color }}
            />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={8} className="w-72 p-0 overflow-hidden">
        {/* header */}
        <div className="px-4 py-3 border-b border-border bg-secondary/40">
          <p className="text-sm font-bold text-foreground flex items-center gap-2">
            <Palette className="w-4 h-4 text-digi" />
            تم سایت
          </p>
          <p className="text-[11px] text-muted-foreground mt-0.5">حالت نمایش و رنگ‌بندی را انتخاب کنید</p>
        </div>

        {/* mode */}
        <div className="p-4 space-y-4">
          <div>
            <p className="text-xs font-bold text-muted-foreground mb-2">حالت نمایش</p>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setTheme("light")}
                className={cn(
                  "flex items-center justify-center gap-2 h-11 rounded-xl border text-xs font-bold transition-all",
                  mounted && !isDark
                    ? "border-digi bg-digi/5 text-digi"
                    : "border-border text-muted-foreground hover:border-digi/40"
                )}
              >
                <Sun className="w-4 h-4" />
                روشن
              </button>
              <button
                onClick={() => setTheme("dark")}
                className={cn(
                  "flex items-center justify-center gap-2 h-11 rounded-xl border text-xs font-bold transition-all",
                  mounted && isDark
                    ? "border-digi bg-digi/5 text-digi"
                    : "border-border text-muted-foreground hover:border-digi/40"
                )}
              >
                <Moon className="w-4 h-4" />
                تاریک
              </button>
            </div>
          </div>

          {/* accent colors */}
          <div>
            <p className="text-xs font-bold text-muted-foreground mb-2">رنگ‌بندی</p>
            <div className="space-y-1.5">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setAccent(a.id)}
                  className={cn(
                    "w-full flex items-center gap-3 rounded-xl border px-3 h-11 text-right transition-all",
                    accent === a.id
                      ? "border-digi bg-digi/5"
                      : "border-transparent hover:bg-secondary"
                  )}
                >
                  <span
                    className="w-6 h-6 rounded-full shrink-0 grid place-items-center text-white shadow-sm"
                    style={{ backgroundColor: a.color }}
                  >
                    {accent === a.id && <Check className="w-3.5 h-3.5" />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-bold text-foreground">{a.label}</span>
                    <span className="block text-[10px] text-muted-foreground">{a.desc}</span>
                  </span>
                  <span
                    className="w-10 h-1.5 rounded-full digi-gradient shrink-0"
                    style={{ background: `linear-gradient(270deg, ${a.color} 0%, ${a.color}CC 100%)` }}
                  />
                </button>
              ))}
            </div>
          </div>

          <p className="text-[10px] text-muted-foreground leading-4 bg-secondary/50 rounded-lg px-3 py-2">
            انتخاب شما ذخیره می‌شود و در بازدیدهای بعدی نیز اعمال خواهد شد. رنگ‌بندی روی کل فروشگاه،
            دکمه‌ها و داشبورد مدیریت اعمال می‌شود.
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
}
