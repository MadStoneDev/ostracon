import React from "react";
import { ThemeProvider as NextThemeProvider } from "next-themes";

/**
 * Day (paper) and night (lamplight). Follows the system setting unless the
 * person picks one in Settings → Appearance (stored in localStorage as
 * "theme": "system" | "light" | "dark"). Puts .light or .dark on <html>.
 */
export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
    </NextThemeProvider>
  );
}
