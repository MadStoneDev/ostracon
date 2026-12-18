import { setFragmentReaction } from "@/actions/fragment-actions";
import { isRefusedStatus, saveReaction } from "@ostracon/shared/reaction-requests";
import { applyViewerReaction, type ReactionSummary } from "@ostracon/shared/reactions";

/** A refusal, or (no status) nobody knows whether it was saved. */
class ReactionError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * Save a reaction from a bar on the website (packages/shared/src/
 * reaction-requests.ts decides what may be shown when). Resolves to the
 * error, if it failed.
 */
export function saveWebReaction(
  postId: string,
  before: ReactionSummary,
  next: string | null,
  show: (summary: ReactionSummary, confirmed: boolean) => void,
): Promise<unknown> {
  return saveReaction({
    postId,
    before,
    optimistic: applyViewerReaction(before, next),
    send: async () => {
      const result = await setFragmentReaction(postId, next);
      if (!result.success || !result.data) throw new ReactionError(result.error ?? "", result.status);
      return result.data.reactions;
    },
    refetch: async () => {
      const res = await fetch(`/api/posts/${encodeURIComponent(postId)}/reaction`, { cache: "no-store" });
      if (!res.ok) throw new ReactionError("", res.status);
      return ((await res.json()) as { reactions: ReactionSummary }).reactions;
    },
    isRefusal: (e) => e instanceof ReactionError && isRefusedStatus(e.status),
    show,
  });
}
