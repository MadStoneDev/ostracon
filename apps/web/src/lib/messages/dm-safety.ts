/**
 * Classifies a direct message using the lists in packages/shared/src/dm-safety-terms.ts. Pure and
 * import-free (the lists are passed in), so `node --test` can run
 * dm-safety.test.mjs without the Next.js toolchain.
 */

export type DmSafetyTerms = {
  slurs: readonly string[];
  threats: {
    phrases: readonly string[];
    intents: readonly string[];
    actions: readonly string[];
    targets: readonly string[];
  };
  selfHarm: readonly string[];
  /**
   * Self-harm terms that don't count straight after a number, spaced or
   * not: "10 kms" and "10kms" are distances.
   */
  notAfterNumber?: readonly string[];
};

export type DmBlockCategory = "threat" | "slur";

export type DmVerdict = {
  /** Set when the message must not be sent. Threats win over slurs. */
  blocked: DmBlockCategory | null;
  /** Self-harm language: flag at top priority and show crisis resources. */
  selfHarm: boolean;
};

const LOOKALIKES: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  $: "s",
};

/**
 * Lowercase, drop accents and apostrophes, map look-alike characters, and turn
 * everything that isn't a letter or digit into single spaces.
 */
export function normalizeForMatching(text: string): string {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’‘`]/g, "")
    .replace(/[013457@$]/g, (c) => LOOKALIKES[c] ?? c)
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** One term as a regex source: stretched letters, optional spaces between words. */
function termSource(term: string): string {
  const words = normalizeForMatching(term).split(" ").filter(Boolean);
  return words
    .map((w) =>
      Array.from(w)
        .map((ch) => `${escapeRegex(ch)}+`)
        .join(""),
    )
    .join("\\s*");
}

function alternation(terms: readonly string[]): string {
  const sources = terms.map(termSource).filter(Boolean);
  // Longest first, so "your family" is tried before "you".
  sources.sort((a, b) => b.length - a.length);
  return `(?:${sources.join("|")})`;
}

function wholeWords(source: string, suffix = ""): RegExp {
  return new RegExp(`(?<![a-z0-9])${source}${suffix}(?![a-z0-9])`);
}

export function createDmClassifier(terms: DmSafetyTerms) {
  const slur = terms.slurs.length
    ? wholeWords(alternation(terms.slurs), "(?:e?s)?")
    : null;

  const { phrases, intents, actions, targets } = terms.threats;
  const threatSources: string[] = [];
  if (phrases.length) threatSources.push(alternation(phrases));
  if (intents.length && actions.length && targets.length) {
    threatSources.push(
      `${alternation(intents)}\\s*${alternation(actions)}\\s*${alternation(targets)}`,
    );
  }
  const threat = threatSources.length
    ? wholeWords(`(?:${threatSources.join("|")})`)
    : null;

  const selfHarm = terms.selfHarm.length
    ? wholeWords(alternation(terms.selfHarm))
    : null;

  // Taken out before the self-harm check (digits become letters once
  // normalised, so this runs on the text as written).
  const units = (terms.notAfterNumber ?? [])
    .map((t) => Array.from(t.toLowerCase().replace(/[^a-z]/g, "")).map((ch) => `${escapeRegex(ch)}+`).join(""))
    .filter(Boolean);
  const afterNumber = units.length
    ? new RegExp(`(\\d)\\s*(?:${units.join("|")})(?![\\p{L}\\p{N}])`, "giu")
    : null;

  return function classifyDirectMessage(
    text: string | null | undefined,
  ): DmVerdict {
    if (!text) return { blocked: null, selfHarm: false };
    const clean = normalizeForMatching(text);
    if (!clean) return { blocked: null, selfHarm: false };

    const blocked: DmBlockCategory | null = threat?.test(clean)
      ? "threat"
      : slur?.test(clean)
        ? "slur"
        : null;

    const harmText = afterNumber ? normalizeForMatching(text.replace(afterNumber, "$1 ")) : clean;
    return { blocked, selfHarm: !!selfHarm?.test(harmText) };
  };
}
