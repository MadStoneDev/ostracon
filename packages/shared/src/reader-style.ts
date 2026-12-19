/**
 * The chapter reader's extra themes and fonts (Ostracon+, G.1). Kept on the
 * server (PUT /api/me/reader-style), which only gives them to supporters;
 * everyone else reads on paper in Newsreader. Text size, night mode and
 * progress are free and have nothing to do with this.
 *
 * Each theme has a day and a night set, so night mode works in all of them.
 * The website's copy of these colours is in apps/web/src/app/globals.css
 * ([data-reader-theme]); design-tokens.test.mjs checks they're the same and
 * that every pairing can be read. Import-free for `node --test`.
 */

export const READER_THEMES = ["paper", "sepia", "sage", "dusk"] as const;
export type ReaderTheme = (typeof READER_THEMES)[number];

export const READER_FONTS = ["newsreader", "literata", "geist"] as const;
export type ReaderFont = (typeof READER_FONTS)[number];

export type ReaderStyle = { theme: ReaderTheme; font: ReaderFont };

export const DEFAULT_READER_STYLE: ReaderStyle = { theme: "paper", font: "newsreader" };

export const READER_THEME_LABELS: Record<ReaderTheme, string> = {
  paper: "Paper",
  sepia: "Sepia",
  sage: "Sage",
  dusk: "Dusk",
};

export const READER_FONT_LABELS: Record<ReaderFont, string> = {
  newsreader: "Newsreader",
  literata: "Literata",
  geist: "Geist",
};

export type ReaderPalette = {
  paper: string;
  sheet: string;
  sand: string;
  rule: string;
  ruleStrong: string;
  ink: string;
  pencil: string;
  coralInk: string;
  coralTint: string;
};

/** The extra themes' colours. "paper" is the app's own day and night. */
export const READER_PALETTES: Record<Exclude<ReaderTheme, "paper">, { day: ReaderPalette; night: ReaderPalette }> = {
  sepia: {
    day: {
      paper: "#F4ECD8", sheet: "#FBF5E6", sand: "#EADFC6", rule: "#DDCFB2", ruleStrong: "#8F7F62",
      ink: "#3B2F20", pencil: "#66573F", coralInk: "#A03C2C", coralTint: "#F6D9C8",
    },
    night: {
      paper: "#211A12", sheet: "#2C231A", sand: "#372C20", rule: "#43372A", ruleStrong: "#86755D",
      ink: "#E6D8BE", pencil: "#B5A489", coralInk: "#F0A48F", coralTint: "#45291F",
    },
  },
  sage: {
    day: {
      paper: "#E9F0E8", sheet: "#F5F9F4", sand: "#DAE4D8", rule: "#C9D6C7", ruleStrong: "#72857A",
      ink: "#1E2A22", pencil: "#4C5B50", coralInk: "#A43E30", coralTint: "#F3DAD2",
    },
    night: {
      paper: "#121A16", sheet: "#1A2420", sand: "#24302A", rule: "#2E3B34", ruleStrong: "#677A6E",
      ink: "#DCE6DD", pencil: "#9BACA0", coralInk: "#F4A497", coralTint: "#3A2A26",
    },
  },
  dusk: {
    day: {
      paper: "#EEECF5", sheet: "#F8F7FC", sand: "#E0DDEC", rule: "#D2CEE2", ruleStrong: "#807C9C",
      ink: "#25223A", pencil: "#58546F", coralInk: "#A63E36", coralTint: "#F5DADA",
    },
    night: {
      paper: "#15141F", sheet: "#1E1C2B", sand: "#292739", rule: "#343147", ruleStrong: "#736E8E",
      ink: "#E2DFF0", pencil: "#A5A0BE", coralInk: "#F4A497", coralTint: "#3A2630",
    },
  },
};

export function isReaderTheme(value: unknown): value is ReaderTheme {
  return (READER_THEMES as readonly unknown[]).includes(value);
}

export function isReaderFont(value: unknown): value is ReaderFont {
  return (READER_FONTS as readonly unknown[]).includes(value);
}

/** What the reader uses: the saved style for a supporter, else the default. */
export function shownReaderStyle(
  stored: { theme?: unknown; font?: unknown } | null | undefined,
  supporter: boolean,
): ReaderStyle {
  if (!supporter) return DEFAULT_READER_STYLE;
  return {
    theme: isReaderTheme(stored?.theme) ? stored.theme : DEFAULT_READER_STYLE.theme,
    font: isReaderFont(stored?.font) ? stored.font : DEFAULT_READER_STYLE.font,
  };
}

export const READER_STYLE_COPY = {
  title: "Reader style",
  theme: "Theme",
  font: "Font",
  failed: "Couldn't save that",
} as const;
