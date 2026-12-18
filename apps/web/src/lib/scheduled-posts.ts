/**
 * Scheduled posts (F.31, F.35, F.36). The job
 * (src/app/api/cron/publish-scheduled/route.ts) releases them when they're
 * due. One that can't go up (its quoted post is gone, its community says
 * no, its crisis wording was never asked about) goes back to the writer's
 * drafts, and they're told why. Import-free for `node --test`.
 */

/** Why a scheduled post went back to drafts (release_scheduled_post, migration 033). */
export type UnpublishedReason = "quote" | "community" | "sensitive";

/** Runs in a row that fail before staff are pushed. */
export const RELEASE_FAILURES_BEFORE_STAFF = 3;

export const SCHEDULED_UNPUBLISHED_PUSH_TITLE = "Scheduled post not published";

/**
 * The push to the writer: what happened and a link to the draft. It's built
 * from the post's id alone, so it can never carry the post's text (or the
 * quoted post's). `text` is the reason's line (packages/shared/src/
 * notifications.ts), passed in to stay import-free.
 */
export function scheduledUnpublishedPush(writerId: string, postId: string, text: string) {
  return {
    userId: writerId,
    category: "post_status" as const,
    title: SCHEDULED_UNPUBLISHED_PUSH_TITLE,
    body: text,
    url: `/post/${postId}/edit`,
    tag: `unpublished:${postId}`,
    dedupeKey: `unpublished:${postId}`,
  };
}
