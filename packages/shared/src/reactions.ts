/**
 * Post reactions (F.32, migration 029) and the comment like. Shared by the
 * web and the app (packages/shared). Import-free for `node --test`.
 *
 * One curated set of 31 emoji reactions in six groups, the same on every
 * post. A reaction is stored by its stable key (fragment_reactions
 * .reaction_key, e.g. "hug"), never as the emoji. One reaction per person
 * per post: picking another replaces it, picking the same one removes it.
 *
 * Sensitive posts (fragments.is_sensitive) take only Support and Relate.
 *
 * The SQL side (reaction_keys(), reaction_group(), check_fragment_reaction(),
 * set_fragment_reaction(), fragment_reaction_summaries(), migration 029)
 * must match this list, key for key and in this order.
 */

export type ReactionGroupId = "support" | "relate" | "agree" | "funny" | "wow" | "fed_up";

export type ReactionDef = {
  /** Stable, stored in the database. */
  key: string;
  emoji: string;
  /** The accessible name (screen readers, tooltips). */
  label: string;
  group: ReactionGroupId;
};

export type ReactionGroupDef = {
  id: ReactionGroupId;
  name: string;
  reactions: readonly ReactionDef[];
};

function group(
  id: ReactionGroupId,
  name: string,
  items: [key: string, emoji: string, label: string][],
): ReactionGroupDef {
  return { id, name, reactions: items.map(([key, emoji, label]) => ({ key, emoji, label, group: id })) };
}

/** The groups, in picker order. */
export const REACTION_GROUPS: readonly ReactionGroupDef[] = [
  group("support", "Support", [
    ["hug", "🫂", "Hug"],
    ["red_heart", "❤️", "Love"],
    ["white_heart", "🤍", "Care"],
    ["pray", "🙏", "Praying hands"],
    ["muscle", "💪", "Strength"],
    ["seedling", "🌱", "Growth"],
  ]),
  group("relate", "Relate", [
    ["pensive", "😔", "Sad"],
    ["smiling_tear", "🥲", "Smiling through tears"],
    ["cry", "😢", "Crying"],
    ["exhale", "😮‍💨", "Exhale"],
    ["melting", "🫠", "Melting"],
    ["hundred", "💯", "Hundred"],
  ]),
  group("agree", "Agree", [
    ["thumbs_up", "👍", "Thumbs up"],
    ["raised_hands", "🙌", "Raised hands"],
    ["clap", "👏", "Clapping"],
    ["check", "✅", "Agreed"],
  ]),
  group("funny", "Funny", [
    ["joy", "😂", "Tears of joy"],
    ["sweat_smile", "😅", "Nervous laugh"],
    ["rofl", "🤣", "Rolling on the floor laughing"],
    ["upside_down", "🙃", "Upside-down face"],
    ["laughing", "😆", "Laughing"],
    ["joy_cat", "😹", "Cat with tears of joy"],
  ]),
  group("wow", "Wow", [
    ["open_mouth", "😮", "Surprised"],
    ["mind_blown", "🤯", "Mind blown"],
    ["eyes", "👀", "Eyes"],
    ["fire", "🔥", "Fire"],
    ["sparkles", "✨", "Sparkles"],
  ]),
  group("fed_up", "Fed up with them", [
    ["triumph", "😤", "Huffing"],
    ["angry", "😠", "Angry"],
    ["eye_roll", "🙄", "Eye roll"],
    ["unamused", "😒", "Unamused"],
  ]),
];

/** Every reaction, in picker order. */
export const REACTIONS: readonly ReactionDef[] = REACTION_GROUPS.flatMap((g) => g.reactions);

const BY_KEY = new Map<string, ReactionDef>(REACTIONS.map((r) => [r.key, r] as const));

/** Every valid reaction key, in picker order (the database's reaction_keys()). */
export const REACTION_KEYS: readonly string[] = REACTIONS.map((r) => r.key);

/** Shown on a post nobody has reacted to yet: 🫂 😔 ❤️. */
export const STARTER_REACTIONS: readonly string[] = ["hug", "pensive", "red_heart"];

/** The only groups a sensitive post takes. */
export const SENSITIVE_REACTION_GROUPS: readonly ReactionGroupId[] = ["support", "relate"];

/** How many of a post's reactions its payload lists (most used first). */
export const TOP_REACTION_COUNT = 4;

export function isReactionKey(value: unknown): value is string {
  return typeof value === "string" && BY_KEY.has(value);
}

export function reactionByKey(key: string | null | undefined): ReactionDef | null {
  return (key && BY_KEY.get(key)) || null;
}

/** Can this reaction be left on this post? Sensitive posts: Support and Relate only. */
export function isReactionAllowed(key: string, post: { isSensitive?: boolean | null }): boolean {
  const reaction = reactionByKey(key);
  if (!reaction) return false;
  return !post.isSensitive || SENSITIVE_REACTION_GROUPS.includes(reaction.group);
}

/** The groups a post's picker offers. */
export function reactionGroupsFor(post: { isSensitive?: boolean | null }): readonly ReactionGroupDef[] {
  return post.isSensitive
    ? REACTION_GROUPS.filter((g) => SENSITIVE_REACTION_GROUPS.includes(g.id))
    : REACTION_GROUPS;
}

/** "Priya reacted 🫂 to your post" (notifications and pushes; never the post's text). */
export function reactionNotificationText(actorName: string, key: string | null | undefined): string {
  const reaction = reactionByKey(key);
  return reaction
    ? `${actorName} reacted ${reaction.emoji} to your post`
    : `${actorName} reacted to your post`;
}

export type ReactionCount = { key: string; count: number };

/** A post's reactions as the viewer sees them (every post payload carries one). */
export type ReactionSummary = {
  /** Everyone's reactions on the post. */
  total: number;
  /** Up to four, most used first (ties in picker order). */
  top: ReactionCount[];
  /** The viewer's reaction, or null. */
  viewerReaction: string | null;
  /**
   * How many left the viewer's reaction, when it isn't in `top` (F.33: the
   * bar's extra pill). Left out otherwise; `top` has the count.
   */
  viewerCount?: number;
};

export function emptyReactionSummary(): ReactionSummary {
  return { total: 0, top: [], viewerReaction: null };
}

function pickerIndex(key: string): number {
  const i = REACTION_KEYS.indexOf(key);
  return i < 0 ? REACTION_KEYS.length : i;
}

/** Most used first; ties in picker order. Keeps up to TOP_REACTION_COUNT. */
export function rankReactions(counts: Iterable<ReactionCount>): ReactionCount[] {
  return [...counts]
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count || pickerIndex(a.key) - pickerIndex(b.key))
    .slice(0, TOP_REACTION_COUNT);
}

function count(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * A summary from a fragment_reaction_summaries() row (snake case) or an API
 * payload (camel case). Unknown keys are dropped; nothing ever throws.
 */
export function normaliseReactionSummary(
  raw:
    | {
        total?: unknown;
        top?: unknown;
        viewer_reaction?: unknown;
        viewerReaction?: unknown;
        viewer_count?: unknown;
        viewerCount?: unknown;
      }
    | null
    | undefined,
): ReactionSummary {
  const top: ReactionCount[] = [];
  if (Array.isArray(raw?.top)) {
    for (const item of raw.top as unknown[]) {
      if (!item || typeof item !== "object") continue;
      const { key, count: n } = item as { key?: unknown; count?: unknown };
      if (isReactionKey(key) && count(n) > 0 && !top.some((t) => t.key === key)) {
        top.push({ key, count: count(n) });
      }
    }
  }
  const ranked = rankReactions(top);
  const listed = ranked.reduce((sum, t) => sum + t.count, 0);
  const viewer = raw?.viewer_reaction ?? raw?.viewerReaction;
  const viewerReaction = isReactionKey(viewer) ? viewer : null;
  const summary: ReactionSummary = {
    total: Math.max(count(raw?.total), listed),
    top: ranked,
    viewerReaction,
  };
  if (viewerReaction && !ranked.some((t) => t.key === viewerReaction)) {
    summary.viewerCount = Math.max(1, count(raw?.viewer_count ?? raw?.viewerCount));
  }
  return summary;
}

export function totalReactions(summary: ReactionSummary): number {
  return summary.total;
}

/**
 * What a tap does: tapping your current reaction removes it (null); tapping
 * another one switches to it.
 */
export function reactionAfterTap(current: string | null, tapped: string): string | null {
  return current === tapped ? null : tapped;
}

/**
 * The summary after the viewer's reaction becomes `next` (optimistic UI).
 * Only the top four are known, so a reaction outside them that's taken
 * away only lowers the total.
 */
export function applyViewerReaction(summary: ReactionSummary, next: string | null): ReactionSummary {
  if (next !== null && !isReactionKey(next)) return summary;
  const prev = summary.viewerReaction;
  if (prev === next) return summary;
  const counts = new Map(summary.top.map((t) => [t.key, t.count]));
  let total = summary.total;
  if (prev) {
    total = Math.max(0, total - 1);
    if (counts.has(prev)) counts.set(prev, Math.max(0, (counts.get(prev) ?? 0) - 1));
  }
  if (next) {
    total += 1;
    // Outside the top four its count is only known if it was the viewer's.
    counts.set(next, (counts.get(next) ?? 0) + 1);
  }
  const top = rankReactions([...counts].map(([key, n]) => ({ key, count: n })));
  const out: ReactionSummary = { total, top, viewerReaction: next };
  if (next && !top.some((t) => t.key === next)) out.viewerCount = counts.get(next) ?? 1;
  return out;
}

/** How many reaction pills come from the post's top (F.33). */
export const BAR_TOP_COUNT = 3;

/** The add button's accessible name (it opens the picker). */
export const ADD_REACTION_LABEL = "Add a reaction";

/** One pill on a post's reaction bar. */
export type ReactionSlot = {
  key: string;
  emoji: string;
  /** The accessible name ("Hug"). */
  label: string;
  /** 0 on a starter. */
  count: number;
  /** A starter on a post with fewer than three kinds: faint, dashed, no count. */
  starter: boolean;
  /** The viewer's reaction: filled coral. */
  mine: boolean;
};

/**
 * The reaction bar's pills, before the add button (F.33): the post's top
 * three by count; with fewer than three kinds used, the starters it hasn't
 * got (🫂 😔 ❤️) fill the rest. When the viewer's reaction isn't among
 * them it comes last as a fourth pill (only the viewer sees it). Every
 * starter is in Support or Relate, so they suit sensitive posts too.
 */
export function reactionBarSlots(summary: ReactionSummary): ReactionSlot[] {
  const mine = summary.viewerReaction;
  const slot = (key: string, n: number, starter: boolean): ReactionSlot | null => {
    const def = reactionByKey(key);
    return def
      ? { key, emoji: def.emoji, label: def.label, count: starter ? 0 : n, starter, mine: !starter && key === mine }
      : null;
  };
  const slots: ReactionSlot[] = [];
  for (const t of summary.top.slice(0, BAR_TOP_COUNT)) {
    const s = slot(t.key, t.count, false);
    if (s) slots.push(s);
  }
  for (const key of STARTER_REACTIONS) {
    if (slots.length >= BAR_TOP_COUNT) break;
    if (!slots.some((s) => s.key === key)) slots.push(slot(key, 0, true)!);
  }
  if (mine && !slots.some((s) => s.key === mine)) {
    const s = slot(mine, viewerReactionCount(summary), false);
    if (s) slots.push(s);
  }
  return slots;
}

/** How many left the viewer's reaction (at least 1 when they have one). */
export function viewerReactionCount(summary: ReactionSummary): number {
  const mine = summary.viewerReaction;
  if (!mine) return 0;
  return Math.max(1, reactionCount(summary, mine) || summary.viewerCount || 0);
}

/** A pill's accessible name: "Hug, 3", "Hug, 3, your reaction", or "Hug" (a starter). */
export function reactionSlotLabel(slot: ReactionSlot): string {
  if (slot.starter) return slot.label;
  return `${slot.label}, ${slot.count}${slot.mine ? ", your reaction" : ""}`;
}

/** The picker's note on a sensitive post; null author: anonymous. */
export function sensitivePickerNote(authorName: string | null): string {
  return authorName
    ? `${authorName} marked this post sensitive, so only support reactions are shown.`
    : "This post is marked sensitive, so only support reactions are shown.";
}

/** A reaction's count in the summary, if it's among the top four (else 0). */
export function reactionCount(summary: ReactionSummary, key: string): number {
  return summary.top.find((t) => t.key === key)?.count ?? 0;
}

/**
 * The comment like. comment_reactions.type is a uuid pointing at
 * fragment_reaction_types; the baseline seeds this one row. Comments keep a
 * single like; posts no longer use it.
 */
export const LIKE_REACTION_TYPE_ID = "daa3148f-b839-4a06-8bb8-319bfe14a5cd";

/** The reaction type id for a name the app uses ("like"), or null. */
export function reactionTypeId(type: string): string | null {
  return type === "like" ? LIKE_REACTION_TYPE_ID : null;
}
