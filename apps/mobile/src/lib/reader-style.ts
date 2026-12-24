/**
 * The chapter reader's theme and font (Ostracon+, G.2) as the app draws
 * them: the shared palettes over the app's own, and the font files. Pure,
 * for `node --test`.
 */
import { READER_PALETTES, type ReaderFont, type ReaderTheme } from "@ostracon/shared/reader-style";
import { FONTS, paletteFor, type Palette, type Scheme } from "../theme/tokens.ts";

/** A theme's colours by day or night; "paper" is the app's own. */
export function readerPalette(theme: ReaderTheme, scheme: Scheme): Palette {
  const base = paletteFor(scheme);
  if (theme === "paper") return base;
  const own = READER_PALETTES[theme][scheme];
  // Coral buttons and the scrim are the same everywhere; errors use coral-ink.
  return { ...base, ...own, danger: own.coralInk };
}

export type ReadingFonts = { regular: string; italic: string; medium: string; semibold: string };

export const READING_FONTS: Record<ReaderFont, ReadingFonts> = {
  newsreader: { regular: FONTS.serif, italic: FONTS.serifItalic, medium: FONTS.serifMedium, semibold: FONTS.serifSemibold },
  literata: { regular: "Literata_400Regular", italic: "Literata_400Regular_Italic", medium: "Literata_500Medium", semibold: "Literata_600SemiBold" },
  geist: { regular: FONTS.sans, italic: "Geist_400Regular_Italic", medium: FONTS.sansMedium, semibold: FONTS.sansSemibold },
};
