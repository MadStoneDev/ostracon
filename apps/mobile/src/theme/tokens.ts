/**
 * Design tokens from docs/design/DESIGN.md (repo root). Import-free so the unit
 * tests can check contrast.
 *
 * Night only defines paper, sheet, rule, ink, pencil and coral; the rest are
 * derived here to keep the same roles (noted per token).
 */

export type Palette = {
  paper: string;
  sheet: string;
  sand: string;
  rule: string;
  ruleStrong: string;
  ink: string;
  pencil: string;
  coral: string;
  coralTint: string;
  coralInk: string;
  /** Text on a coral fill: always ink (DESIGN.md), day ink in both modes. */
  onCoral: string;
  /** Errors: coral-ink is used for these too; the design has no red. */
  danger: string;
  /** Scrim behind sheets. */
  scrim: string;
};

export const DAY: Palette = {
  paper: "#F6F3EE",
  sheet: "#FDFCFA",
  sand: "#EFE9E1",
  rule: "#E4DED6",
  ruleStrong: "#968B80",
  ink: "#1F1D1B",
  pencil: "#5E5852",
  coral: "#F29A8D",
  coralTint: "#FCE3DE",
  coralInk: "#B4473A",
  onCoral: "#1F1D1B",
  danger: "#B4473A",
  scrim: "rgba(31,29,27,0.38)",
};

export const NIGHT: Palette = {
  paper: "#171513",
  sheet: "#211E1B",
  sand: "#2B2724", // derived: one step up from sheet
  rule: "#34302C",
  ruleStrong: "#7A7067", // derived: 3:1 against night paper
  ink: "#EDE7DF",
  pencil: "#A79E94",
  coral: "#F4A497",
  coralTint: "#3B2A26", // derived: coral at low strength on sheet
  coralInk: "#F4A497", // night coral already passes as text on paper
  onCoral: "#1F1D1B",
  danger: "#F4A497",
  scrim: "rgba(0,0,0,0.55)",
};

export type Scheme = "day" | "night";

export function paletteFor(scheme: Scheme): Palette {
  return scheme === "night" ? NIGHT : DAY;
}

export const RADII = {
  card: 18,
  input: 14,
  pill: 999,
  cover: 12,
  community: 14,
} as const;

export const SPACE = {
  screen: 18,
  cardGap: 12,
} as const;

export const TOUCH = 44;

export const MOTION = {
  fast: 160,
  base: 200,
  slow: 240,
  pressCard: 0.985,
  pressReaction: 0.965,
} as const;

export const FONTS = {
  serif: "Newsreader_400Regular",
  serifItalic: "Newsreader_400Regular_Italic",
  serifMedium: "Newsreader_500Medium",
  serifSemibold: "Newsreader_600SemiBold",
  sans: "Geist_400Regular",
  sansMedium: "Geist_500Medium",
  sansSemibold: "Geist_600SemiBold",
} as const;

/** WCAG relative luminance of a #RRGGBB colour. */
export function luminance(hex: string): number {
  const n = hex.replace("#", "");
  const ch = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  const lin = ch.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
