/**
 * Collections (Ostracon+, G.1): named folders inside Saved, private to their
 * owner. A post can be in several; unsaving it takes it out of them all.
 * When Ostracon+ ends they stay, with everything in them, but can't be
 * changed. Import-free for `node --test`.
 */

export type Collection = {
  id: string;
  name: string;
  /** Posts in it you can still see. */
  count: number;
  createdAt: string;
};

/** GET /api/me/collections. `readOnly`: Ostracon+ has ended. */
export type CollectionsList = { collections: Collection[]; readOnly: boolean };

export const MAX_COLLECTION_NAME_LENGTH = 40;
export const MAX_COLLECTIONS = 50;

/** A name as it's stored: one line, spaces tidied. Null: not a name. */
export function cleanCollectionName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.replace(/[\s\p{Cc}]+/gu, " ").trim();
  if (!name || [...name].length > MAX_COLLECTION_NAME_LENGTH) return null;
  return name;
}

export const COLLECTIONS_COPY = {
  title: "Collections",
  private: "Only you can see your collections.",
  readOnly: "Your Ostracon+ has ended, so collections can't be changed. Everything you saved is still here.",
  none: "Group your saved posts into collections.",
  empty: "Nothing in this collection yet. Choose “Add to collection” in a post’s menu.",
  create: "New collection",
  name: "Collection name",
  rename: "Rename",
  add: "Add to collection",
  remove: "Remove from collection",
  badName: `Give it a name of up to ${MAX_COLLECTION_NAME_LENGTH} characters`,
  nameTaken: "You already have a collection with that name",
  tooMany: `You can have up to ${MAX_COLLECTIONS} collections`,
  deleteConfirm: {
    title: "Delete this collection?",
    body: "The posts in it stay in Saved.",
    confirm: "Delete collection",
  },
} as const;

/** "12 saved". */
export function collectionCountLabel(n: number): string {
  return `${n} saved`;
}
