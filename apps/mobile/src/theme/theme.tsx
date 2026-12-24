import * as SecureStore from "expo-secure-store";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { AccessibilityInfo, useColorScheme } from "react-native";
import { paletteFor, type Palette, type Scheme } from "./tokens";

export type Appearance = "system" | "day" | "night";

type ThemeState = {
  scheme: Scheme;
  colors: Palette;
  appearance: Appearance;
  setAppearance: (a: Appearance) => void;
  /** iOS Reduce Motion / Android "Remove animations": every effect becomes a plain fade. */
  reduceMotion: boolean;
};

const KEY = "ostracon.appearance";
const Ctx = createContext<ThemeState | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [appearance, setAppearanceState] = useState<Appearance>("system");
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(KEY).then((v) => {
      if (v === "day" || v === "night" || v === "system") setAppearanceState(v);
    });
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => sub.remove();
  }, []);

  const scheme: Scheme = appearance === "system" ? (system === "dark" ? "night" : "day") : appearance;

  const value = useMemo<ThemeState>(
    () => ({
      scheme,
      colors: paletteFor(scheme),
      appearance,
      setAppearance: (a) => {
        setAppearanceState(a);
        SecureStore.setItemAsync(KEY, a);
      },
      reduceMotion,
    }),
    [scheme, appearance, reduceMotion],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/**
 * Other colours for what's inside (the chapter reader's themes, Ostracon+);
 * day and night, and everything else, stay the app's.
 */
export function PaletteProvider({ colors, children }: { colors: Palette; children: ReactNode }) {
  const theme = useTheme();
  const value = useMemo<ThemeState>(() => ({ ...theme, colors }), [theme, colors]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useTheme outside ThemeProvider");
  return ctx;
}

export function useColors(): Palette {
  return useTheme().colors;
}
