"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider } from "next-themes";
import { useAccentTheme } from "@/store/useTheme";

/**
 * Wraps next-themes (light/dark) + applies the persisted accent theme
 * (data-accent attribute on <html>) for the site theme system.
 */
export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  const accent = useAccentTheme((s) => s.accent);

  React.useEffect(() => {
    document.documentElement.setAttribute("data-accent", accent);
  }, [accent]);

  return <NextThemesProvider {...props}>{children}</NextThemesProvider>;
}
