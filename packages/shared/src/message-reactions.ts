/**
 * Message reactions (Conversation.dc.html): four reactions, as Tabler
 * icons (post reactions are emoji since F.32; messages keep these). Stored in
 * message_reactions.emojis by key ("hug"); rows written before E.4 hold
 * emoji, which are read as the nearest reaction. Import-free for
 * `node --test`; safe in the browser.
 */

/**
 * A Tabler icon, by name: the web draws them in
 * apps/web/src/components/ui/reaction-icon.tsx, the app in
 * apps/mobile/src/components/ReactionBar.tsx. Message reactions only (post
 * reactions are emoji since F.32, reactions.ts).
 */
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

export type MessageReactionKey = "heard" | "hug" | "same" | "strength";

export type MessageReactionDef = {
  key: MessageReactionKey;
  label: string;
  icon: ReactionIconName;
};

export const MESSAGE_REACTIONS: readonly MessageReactionDef[] = [
  { key: "heard", label: "Heard", icon: "ear" },
  { key: "hug", label: "Hug", icon: "heart" },
  { key: "same", label: "Same", icon: "users" },
  { key: "strength", label: "Strength", icon: "shield" },
];

const KEYS = new Set<string>(MESSAGE_REACTIONS.map((r) => r.key));

/** Emoji from the old picker, read as the nearest reaction. */
const LEGACY: Record<string, MessageReactionKey> = {
  "❤️": "hug", // red heart
  "❤": "hug",
  "👍": "heard", // thumbs up
  "😂": "same", // tears of joy
  "🔥": "strength", // fire
  "😢": "hug", // crying
};

export function isMessageReactionKey(value: unknown): value is MessageReactionKey {
  return typeof value === "string" && KEYS.has(value);
}

/** A stored value (a key, or an old emoji) as a reaction key; null if unknown. */
export function messageReactionKey(stored: string | null | undefined): MessageReactionKey | null {
  if (!stored) return null;
  if (isMessageReactionKey(stored)) return stored;
  return LEGACY[stored] ?? null;
}

export function messageReactionByKey(key: string | null | undefined): MessageReactionDef | null {
  const k = messageReactionKey(key);
  return k ? (MESSAGE_REACTIONS.find((r) => r.key === k) ?? null) : null;
}

export type MessageReactionCount = {
  key: MessageReactionKey;
  count: number;
  /** The viewer picked it. */
  mine: boolean;
};

/**
 * Per message, each reaction's count and whether the viewer picked it, in
 * MESSAGE_REACTIONS order. Each person counts once per reaction, even if
 * an old emoji and the new key both map to it. Removed rows (removed_at set,
 * migration 017) don't count.
 */
export type MessageReactionRow = {
  message_id: string;
  user_id: string;
  emojis: readonly string[] | null;
  /** Set when the person took their reactions back (migration 017). */
  removed_at?: string | null;
};

export function summariseMessageReactions(
  rows: readonly MessageReactionRow[],
  viewerId: string,
): Record<string, MessageReactionCount[]> {
  const seen = new Map<string, Map<MessageReactionKey, Set<string>>>();
  for (const row of rows) {
    if (row.removed_at) continue;
    let byKey = seen.get(row.message_id);
    if (!byKey) {
      byKey = new Map();
      seen.set(row.message_id, byKey);
    }
    for (const stored of row.emojis ?? []) {
      const key = messageReactionKey(stored);
      if (!key) continue;
      const people = byKey.get(key) ?? new Set<string>();
      people.add(row.user_id);
      byKey.set(key, people);
    }
  }
  const out: Record<string, MessageReactionCount[]> = {};
  for (const [messageId, byKey] of seen) {
    const list: MessageReactionCount[] = [];
    for (const r of MESSAGE_REACTIONS) {
      const people = byKey.get(r.key);
      if (people && people.size > 0) {
        list.push({ key: r.key, count: people.size, mine: people.has(viewerId) });
      }
    }
    if (list.length) out[messageId] = list;
  }
  return out;
}

/**
 * The viewer's stored values after toggling `key`: old emoji that map to
 * the same reaction go too, so a toggle off really is off.
 */
export function toggleStoredReaction(
  stored: readonly string[] | null | undefined,
  key: MessageReactionKey,
): string[] {
  const current = [...(stored ?? [])];
  const had = current.some((s) => messageReactionKey(s) === key);
  const kept = current.filter((s) => messageReactionKey(s) !== key);
  return had ? kept : [...kept, key];
}

/**
 * The viewer's stored values with `key` on or off (the API's PUT and
 * DELETE). Like toggleStoredReaction, old emoji for the same reaction go
 * when it's turned off. An empty list means "removed".
 */
export function setStoredReaction(
  stored: readonly string[] | null | undefined,
  key: MessageReactionKey,
  on: boolean,
): string[] {
  const kept = (stored ?? []).filter((s) => messageReactionKey(s) !== key);
  return on ? [...kept, key] : kept;
}

/** Apply a toggle to a summary (the optimistic update). */
export function applyReactionToggle(
  list: readonly MessageReactionCount[],
  key: MessageReactionKey,
): MessageReactionCount[] {
  const existing = list.find((r) => r.key === key);
  let next: MessageReactionCount[];
  if (!existing) {
    next = [...list, { key, count: 1, mine: true }];
  } else if (existing.mine) {
    next = list
      .map((r) => (r.key === key ? { ...r, count: r.count - 1, mine: false } : r))
      .filter((r) => r.count > 0);
  } else {
    next = list.map((r) => (r.key === key ? { ...r, count: r.count + 1, mine: true } : r));
  }
  const order = MESSAGE_REACTIONS.map((r) => r.key);
  return next.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
