/**
 * Scheduled posts (F.31, F.35). A quote post scheduled for later is checked
 * again when the scheduled publishing cron runs
 * (src/app/api/cron/publish-scheduled/route.ts): if the post it quotes is
 * gone or can't be quoted any more, it isn't published but goes back to
 * the writer's drafts, and they're told why. Import-free for `node --test`.
 */

/**
 * How far ahead the cron looks. It runs every 5 minutes and a post goes
 * live at its time without it (feeds filter on published_at), so it checks
 * everything due before its next run, plus a minute's slack.
 */
export const QUOTE_RECHECK_AHEAD_MS = 6 * 60 * 1000;

/** Posted for later: going live well after it was written (not posted now). */
export function wasScheduled(post: { created_at: string | null; published_at: string | null }): boolean {
  if (!post.created_at || !post.published_at) return false;
  return Date.parse(post.published_at) - Date.parse(post.created_at) > 60_000;
}

/** The scheduled quote posts due by the cron's next run: check these again. */
export function quotesToRecheck<
  T extends { quote_of?: string | null; created_at: string | null; published_at: string | null },
>(posts: T[], now: Date = new Date()): T[] {
  const until = now.getTime() + QUOTE_RECHECK_AHEAD_MS;
  return posts.filter((p) => !!p.quote_of && wasScheduled(p) && Date.parse(p.published_at as string) <= until);
}

/**
 * The scheduled posts in a community (or chapters of a story in one) to
 * check again (F.35): the writer may have left, been banned or lost the
 * right to post since. Not posts that are already up, unless they went up on
 * schedule since the last run (nothing saved them after that: updated_at is
 * well before published_at) without being checked.
 */
export function communityPostsToRecheck<
  T extends { community_id?: string | null; published_at: string | null; updated_at: string | null },
>(posts: T[], now: Date = new Date()): T[] {
  return posts.filter((p) => {
    if (!p.community_id || !p.published_at) return false;
    const live = Date.parse(p.published_at);
    if (live > now.getTime()) return live <= now.getTime() + QUOTE_RECHECK_AHEAD_MS;
    return !!p.updated_at && live - Date.parse(p.updated_at) > 60_000;
  });
}

export const SCHEDULED_UNPUBLISHED_PUSH_TITLE = "Scheduled post not published";

/**
 * The push to the writer: what happened and a link to the draft. It's built
 * from the post's id alone, so it can never carry the post's text (or the
 * quoted post's). `text` is SCHEDULED_UNPUBLISHED_TEXT or
 * SCHEDULED_UNPUBLISHED_COMMUNITY_TEXT (packages/shared/src/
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
