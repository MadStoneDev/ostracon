import type { Draft } from "@/lib/compose";

/**
 * The Write screen's draft, kept in memory while the app is open, so
 * switching account from the composer's "posting as" chip (which reloads
 * the app as the other account) doesn't lose it, and Write reopens.
 */
let saved: Draft | null = null;
let reopen = false;

export const draftStore = {
  get: () => saved,
  set: (d: Draft | null) => {
    saved = d;
  },
  clear: () => {
    saved = null;
    reopen = false;
  },
  markReopen: () => {
    reopen = true;
  },
  takeReopen: () => {
    const r = reopen;
    reopen = false;
    return r;
  },
};
