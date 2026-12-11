/**
 * Muted words (MutedWords.dc.html, migration 023). A word or phrase, muted
 * forever, for 24 hours or for 7 days, hides posts and comments that
 * contain it from Following, Hot, Discover, search and notifications. The
 * matching itself is in the database (muted_text_normalize and
 * muted_words_match): case and punctuation don't matter, whole words only,
 * a phrase's words in a row. Private to their owner. Pure.
 */

export const MUTED_WORD_MAX_LENGTH = 100;
export const MUTED_WORDS_MAX = 200;

export const MUTE_DURATIONS = ["forever", "day", "week"] as const;
export type MuteDuration = (typeof MUTE_DURATIONS)[number];

/** The "Mute for" chips, in the board's order. */
export const MUTE_DURATION_OPTIONS: readonly { value: MuteDuration; label: string }[] = [
  { value: "forever", label: "Forever" },
  { value: "day", label: "24 hours" },
  { value: "week", label: "7 days" },
];

export type MutedWord = {
  id: string;
  phrase: string;
  /** null: muted forever. */
  expiresAt: string | null;
  createdAt: string;
};

export const MUTED_WORDS_INTRO =
  "Posts and comments containing these words are hidden from your feeds, Hot, search and notifications. Only you can see this list.";
export const MUTED_WORDS_EMPTY = "You haven't muted any words.";
export const MUTED_WORD_PLACEHOLDER = "Add a word or phrase";

export function isMuteDuration(v: unknown): v is MuteDuration {
  return typeof v === "string" && (MUTE_DURATIONS as readonly string[]).includes(v);
}

/** When a mute picked now ends: null for forever. */
export function muteExpiry(duration: MuteDuration, now: Date = new Date()): Date | null {
  if (duration === "day") return new Date(now.getTime() + 24 * 60 * 60 * 1000);
  if (duration === "week") return new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return null;
}

/** Spaces squeezed and trimmed; the database decides the rest. */
export function cleanMutedWord(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Why this can't be muted, or null. */
export function mutedWordError(raw: string): string | null {
  const phrase = cleanMutedWord(raw);
  if (!phrase) return "Type a word or phrase to mute.";
  if (phrase.length > MUTED_WORD_MAX_LENGTH) return `Keep it to ${MUTED_WORD_MAX_LENGTH} characters.`;
  if (!/[\p{L}\p{N}]/u.test(phrase)) return "Use at least one letter or number.";
  return null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The line under a muted word: "Forever", "For 24 hours · until 3pm",
 * "For 7 days · until 17 Dec". Anything left under a day reads as hours.
 */
export function mutedUntilLabel(expiresAt: string | null, now: Date = new Date()): string {
  if (!expiresAt) return "Forever";
  const end = new Date(expiresAt);
  const ms = end.getTime() - now.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return "Ending now";
  const hours = Math.ceil(ms / (60 * 60 * 1000));
  if (hours <= 24) return hours === 1 ? "For 1 more hour" : `For ${hours} more hours`;
  const days = Math.ceil(ms / (24 * 60 * 60 * 1000));
  return `For ${days} more days · until ${end.getDate()} ${MONTHS[end.getMonth()]}`;
}

/** Still in force? */
export function isMutedWordActive(word: Pick<MutedWord, "expiresAt">, now: Date = new Date()): boolean {
  return !word.expiresAt || new Date(word.expiresAt).getTime() > now.getTime();
}
