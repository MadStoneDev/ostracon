/**
 * Post reactions (Phase D.4, migration 010) and the comment like.
 * Shared by the web and the app (packages/shared). Import-free for
 * `node --test`; the Tabler icons for each `icon` name live in
 * apps/web/src/components/ui/reaction-icon.tsx (the app draws them from
 * apps/mobile/src/components/).
 *
 * Every post shows one fixed set of four reactions, chosen from the post
 * (authors never pick):
 *   - after_dark: any post flagged NSFW
 *   - story:      quick threads and story chapters (post_type thread / story)
 *   - vent:       everything else (post_type vent)
 * A reaction is stored by its key (fragment_reactions.reaction_key, e.g.
 * "vent.hug"). One reaction per user per post and set: if a post's set
 * changes (it gets flagged NSFW), the old rows stay but only the current
 * set is shown and counted. The SQL side (reaction_set_for(),
 * set_fragment_reaction(), fragment_reaction_summaries()) must match this.
 */

export type ReactionSetId = "vent" | "story" | "after_dark";

/** A Tabler icon, by name; see reaction-icon.tsx. */
export type ReactionIconName =
  | "ear"
  | "heart"
  | "users"
  | "shield"
  | "bolt"
  | "star"
  | "book"
  | "flame"
  | "eye"
  | "repeat";

export type ReactionDef = {
  key: string;
  set: ReactionSetId;
  label: string;
  icon: ReactionIconName;
};

export type ReactionSetDef = {
  id: ReactionSetId;
  name: string;
  reactions: readonly ReactionDef[];
};

function set(
  id: ReactionSetId,
  name: string,
  items: [slug: string, label: string, icon: ReactionIconName][],
): ReactionSetDef {
  return {
    id,
    name,
    reactions: items.map(([slug, label, icon]) => ({ key: `${id}.${slug}`, set: id, label, icon })),
  };
}

export const REACTION_SETS: Record<ReactionSetId, ReactionSetDef> = {
  vent: set("vent", "Vent", [
    ["heard", "Heard", "ear"],
    ["hug", "Hug", "heart"],
    ["same", "Same", "users"],
    ["strength", "Strength", "shield"],
  ]),
  story: set("story", "Story", [
    ["loved_it", "Loved it", "heart"],
    ["gripping", "Gripping", "bolt"],
    ["beautiful", "Beautiful", "star"],
    ["more_please", "More please", "book"],
  ]),
  after_dark: set("after_dark", "After dark", [
    ["hot", "Hot", "flame"],
    ["into_it", "Into it", "heart"],
    ["wow", "Wow", "eye"],
    ["encore", "Encore", "repeat"],
  ]),
};

export const REACTION_SET_IDS = Object.keys(REACTION_SETS) as ReactionSetId[];

const BY_KEY = new Map<string, ReactionDef>(
  REACTION_SET_IDS.flatMap((id) => REACTION_SETS[id].reactions.map((r) => [r.key, r] as const)),
);

/** Every valid reaction key, in display order. */
export const REACTION_KEYS: readonly string[] = [...BY_KEY.keys()];

/** The set a post shows: NSFW wins, then threads and chapters, else vent. */
export function reactionSetFor(post: {
  postType?: string | null;
  isNsfw?: boolean | null;
}): ReactionSetId {
  if (post.isNsfw) return "after_dark";
  if (post.postType === "thread" || post.postType === "story") return "story";
  return "vent";
}

export function isReactionSetId(value: unknown): value is ReactionSetId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(REACTION_SETS, value);
}

export function reactionByKey(key: string | null | undefined): ReactionDef | null {
  return (key && BY_KEY.get(key)) || null;
}

export function isReactionInSet(key: string, setId: ReactionSetId): boolean {
  return reactionByKey(key)?.set === setId;
}

/** "sal reacted Hug to your post" (notifications and pushes). */
export function reactionNotificationText(actorName: string, key: string | null | undefined): string {
  const reaction = reactionByKey(key);
  return reaction
    ? `${actorName} reacted ${reaction.label} to your post`
    : `${actorName} reacted to your post`;
}

/** A post's reactions as the viewer sees them: the current set only. */
export type ReactionSummary = {
  set: ReactionSetId;
  /** Count per reaction key in the set (every key present, 0 if none). */
  counts: Record<string, number>;
  /** The viewer's reaction in the current set, or null. */
  viewerReaction: string | null;
};

export function emptyReactionSummary(setId: ReactionSetId): ReactionSummary {
  const counts: Record<string, number> = {};
  for (const r of REACTION_SETS[setId].reactions) counts[r.key] = 0;
  return { set: setId, counts, viewerReaction: null };
}

/**
 * A summary from a fragment_reaction_summaries() row (or anything shaped
 * like it). Keys outside the set are dropped; a bad set falls back.
 */
export function normaliseReactionSummary(
  raw: { reaction_set?: unknown; counts?: unknown; viewer_reaction?: unknown } | null | undefined,
  fallbackSet: ReactionSetId = "vent",
): ReactionSummary {
  const rawSet = raw?.reaction_set;
  const setId = isReactionSetId(rawSet) ? rawSet : fallbackSet;
  const summary = emptyReactionSummary(setId);
  const counts = raw?.counts;
  if (counts && typeof counts === "object" && !Array.isArray(counts)) {
    for (const [key, value] of Object.entries(counts as Record<string, unknown>)) {
      const n = Number(value);
      if (key in summary.counts && Number.isFinite(n) && n > 0) summary.counts[key] = Math.floor(n);
    }
  }
  const viewer = raw?.viewer_reaction;
  summary.viewerReaction =
    typeof viewer === "string" && isReactionInSet(viewer, setId) ? viewer : null;
  return summary;
}

export function totalReactions(summary: ReactionSummary): number {
  return Object.values(summary.counts).reduce((a, b) => a + b, 0);
}

/**
 * What a tap does: tapping your current reaction removes it (null); tapping
 * another one switches to it.
 */
export function reactionAfterTap(current: string | null, tapped: string): string | null {
  return current === tapped ? null : tapped;
}

/** The summary after the viewer's reaction becomes `next` (optimistic UI). */
export function applyViewerReaction(summary: ReactionSummary, next: string | null): ReactionSummary {
  if (next !== null && !isReactionInSet(next, summary.set)) return summary;
  const counts = { ...summary.counts };
  const prev = summary.viewerReaction;
  if (prev === next) return summary;
  if (prev && prev in counts) counts[prev] = Math.max(0, counts[prev] - 1);
  if (next) counts[next] = (counts[next] ?? 0) + 1;
  return { ...summary, counts, viewerReaction: next };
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
