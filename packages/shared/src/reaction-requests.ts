/**
 * Reacting optimistically without ever showing an older answer over a newer
 * one (F.36). Each tap is numbered per post; only the latest may change
 * what's shown, and a tap that overlapped another, or whose result nobody
 * knows (no connection, a timeout, a server error), is settled by asking
 * the server again instead of putting the old counts back. Both apps' bars
 * use it. Pure, no dependencies.
 */
import type { ReactionSummary } from "./reactions.ts";

type Entry = { version: number; inFlight: number; overlapped: boolean };

/** What a finished request may do: show its answer, do nothing, or ask again. */
export type ReactionOutcome = "apply" | "ignore" | "refetch";

export class ReactionRequests {
  private readonly posts = new Map<string, Entry>();

  private entry(postId: string): Entry {
    let e = this.posts.get(postId);
    if (!e) this.posts.set(postId, (e = { version: 0, inFlight: 0, overlapped: false }));
    return e;
  }

  /** A request starts; returns its id. */
  start(postId: string): number {
    const e = this.entry(postId);
    e.overlapped = e.inFlight > 0;
    e.inFlight++;
    return ++e.version;
  }

  /** A summary arrived some other way (the feed refreshed): older requests no longer decide. */
  superseded(postId: string): void {
    const e = this.posts.get(postId);
    if (e?.inFlight) e.version++;
  }

  finish(postId: string, id: number): ReactionOutcome {
    const e = this.entry(postId);
    e.inFlight = Math.max(0, e.inFlight - 1);
    // The last one to finish settles it.
    if (e.inFlight > 0) {
      e.overlapped = true;
      return "ignore";
    }
    return e.overlapped || e.version !== id ? "refetch" : "apply";
  }

  version(postId: string): number {
    return this.posts.get(postId)?.version ?? 0;
  }
}

/** One per app: every bar showing the same post shares it. */
export const reactionRequests = new ReactionRequests();

/** The server said no (4xx), so nothing changed. Anything else is uncertain. */
export function isRefusedStatus(status: number | null | undefined): boolean {
  return typeof status === "number" && status >= 400 && status < 500 && status !== 408;
}

export type ReactionSave = {
  postId: string;
  /** What's shown now, and what to show while it saves. */
  before: ReactionSummary;
  optimistic: ReactionSummary;
  send: () => Promise<ReactionSummary>;
  refetch: () => Promise<ReactionSummary>;
  /** Did the server refuse it (so `before` still stands)? */
  isRefusal: (error: unknown) => boolean;
  /** `confirmed`: from the server, so cached copies can take it too. */
  show: (summary: ReactionSummary, confirmed: boolean) => void;
};

/** Save a reaction and show what came of it. Resolves to the error, if it failed. */
export async function saveReaction(save: ReactionSave, requests: ReactionRequests = reactionRequests): Promise<unknown> {
  const { postId, before, show } = save;
  const id = requests.start(postId);
  show(save.optimistic, false);
  let saved: ReactionSummary | null = null;
  let error: unknown = null;
  try {
    saved = await save.send();
  } catch (e) {
    error = e ?? new Error("failed");
  }
  const outcome = requests.finish(postId, id);
  if (outcome === "ignore") return error;
  if (outcome === "apply") {
    if (saved) {
      show(saved, true);
      return null;
    }
    if (save.isRefusal(error)) {
      show(before, false);
      return error;
    }
  }
  const version = requests.version(postId);
  try {
    const fresh = await save.refetch();
    if (requests.version(postId) === version) show(fresh, true);
  } catch {
    // Still no answer. Nothing newer was shown, so `before` is the best there is.
    if (error && outcome === "apply" && requests.version(postId) === version) show(before, false);
  }
  return error;
}
