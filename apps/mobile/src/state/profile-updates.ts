import type { ProfileColourId } from "@ostracon/shared/profile-colours";

/**
 * Profile edits, announced to screens that show the profile. PATCH
 * /api/profile answers with the profile as saved; the edit screen publishes
 * it and an open profile screen updates at once, without refetching
 * (F.19: a profile screen already in the stack kept the old bio until it
 * was opened afresh).
 */

export type SavedProfile = {
  id: string;
  username: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  /** Null: none picked, or not a supporter. */
  profileColour: ProfileColourId | null;
};

type Listener = (p: SavedProfile) => void;

const listeners = new Set<Listener>();
let latest: SavedProfile | null = null;

export const profileUpdates = {
  publish(p: SavedProfile) {
    latest = p;
    for (const l of listeners) l(p);
  },
  /** The last saved profile for this id, if any (a screen opening after the save). */
  latest(id: string): SavedProfile | null {
    return latest && latest.id === id ? latest : null;
  },
  subscribe(l: Listener): () => void {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
};
