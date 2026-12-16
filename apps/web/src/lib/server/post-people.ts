import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import {
  COMMENTS_TAB,
  decodePeopleCursor,
  encodePeopleCursor,
  isPeopleTab,
  peoplePageSize,
  peopleTabs,
  type PostPeoplePage,
  type PostPerson,
} from "@ostracon/shared/post-people";
import { isReactionKey } from "@ostracon/shared/reactions";

/**
 * Who commented on a post or reacted to it (F.18), for the people sheet and
 * GET /api/posts/:id/people: grouped by reaction key, most used first
 * (F.32), with an All tab ("reactions") and each person's reaction (F.33). Runs as the caller through fragment_people() and
 * fragment_people_counts() (migration 029), so the post must be one they
 * can see, and people they blocked or muted are left out. Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type PostPeopleResult = ({ success: true } & PostPeoplePage) | WriteFailure;

export async function getPostPeople(
  ctx: WriteContext,
  fragmentId: string,
  query: { tab?: string | null; cursor?: string | null; limit?: string | null },
): Promise<PostPeopleResult> {
  if (typeof fragmentId !== "string" || !UUID_RE.test(fragmentId)) {
    return failure("Post not found", 404);
  }
  const tab = query.tab || COMMENTS_TAB;
  if (!isPeopleTab(tab)) {
    return failure("tab must be \"reactions\", \"comments\", \"reposts\" or a reaction key", 400);
  }
  const cursor = query.cursor ? decodePeopleCursor(query.cursor) : null;
  if (query.cursor && !cursor) return failure("Invalid cursor", 400);
  const limit = peoplePageSize(query.limit ?? undefined);

  const [counts, page] = await Promise.all([
    ctx.supabase.rpc("fragment_people_counts", { p_fragment_id: fragmentId }),
    ctx.supabase.rpc("fragment_people", {
      p_fragment_id: fragmentId,
      p_tab: tab,
      p_before_at: cursor?.at ?? null,
      p_before_user: cursor?.userId ?? null,
      p_limit: limit + 1,
    }),
  ]);
  if (counts.error || page.error) {
    console.error("[post-people] failed:", counts.error ?? page.error);
    return failure("Couldn't load people", 500);
  }
  if (counts.data == null) return failure("Post not found", 404);

  const rows = (page.data ?? []) as {
    user_id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    at: string;
    reaction_key?: string | null;
  }[];
  const more = rows.length > limit;
  const shown = more ? rows.slice(0, limit) : rows;
  const last = shown[shown.length - 1];
  const people: PostPerson[] = shown.map((r) => ({
    id: r.user_id,
    username: r.username,
    displayName: r.display_name ?? null,
    avatarUrl: r.avatar_url ?? null,
    reaction: isReactionKey(r.reaction_key) ? r.reaction_key : null,
  }));

  return {
    success: true,
    tab,
    tabs: peopleTabs(counts.data as Record<string, unknown>, tab),
    people,
    nextCursor: more && last ? encodePeopleCursor({ at: last.at, userId: last.user_id }) : null,
  };
}
