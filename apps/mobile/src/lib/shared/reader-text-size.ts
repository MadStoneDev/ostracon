// Copied from the web app (apps/web/src/lib/reader-text-size.ts). Keep in step with it.
/**
 * The chapter reader's text size (Reader.dc.html "Aa"): S, M or L, kept on
 * this device. Import-free for `node --test`; safe in the browser.
 */
export const READER_TEXT_SIZES = ["s", "m", "l"] as const;
export type ReaderTextSize = (typeof READER_TEXT_SIZES)[number];

export const READER_TEXT_SIZE_KEY = "ostracon:reader-text-size";
export const DEFAULT_READER_TEXT_SIZE: ReaderTextSize = "m";

/** Body text in px for each size. */
export const READER_TEXT_PX: Record<ReaderTextSize, number> = { s: 17, m: 19, l: 22 };

export const READER_TEXT_LABELS: Record<ReaderTextSize, string> = {
  s: "Small",
  m: "Medium",
  l: "Large",
};

/** A stored value, or the default when it's missing or unknown. */
export function parseReaderTextSize(value: unknown): ReaderTextSize {
  return (READER_TEXT_SIZES as readonly unknown[]).includes(value)
    ? (value as ReaderTextSize)
    : DEFAULT_READER_TEXT_SIZE;
}

/** The "Aa" button steps S → M → L → S. */
export function nextReaderTextSize(size: ReaderTextSize): ReaderTextSize {
  const i = READER_TEXT_SIZES.indexOf(size);
  return READER_TEXT_SIZES[(i + 1) % READER_TEXT_SIZES.length];
}
