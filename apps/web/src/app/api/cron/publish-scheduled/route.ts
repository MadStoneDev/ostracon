import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { pushNewChapter, pushScheduledUnpublished } from "@/lib/push/events";
import { communityPostingRefusal, notifyPostLive } from "@/lib/server/posts";
import { quotableForWriter } from "@/lib/server/reposts";
import { QUOTE_RECHECK_AHEAD_MS, communityPostsToRecheck, quotesToRecheck, wasScheduled } from "@/lib/scheduled-quotes";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

type ScheduledRow = {
  id: string;
  user_id: string;
  community_id: string | null;
  series_slug: string | null;
  story_id: string | null;
  title: string | null;
  content: string | null;
  created_at: string | null;
  published_at: string | null;
  quote_of: string | null;
  updated_at: string | null;
  revision: number;
};

/**
 * Revalidate feed paths for posts whose scheduled publish time has just
 * passed, and push story (and thread) followers about chapters that just
 * went live.
 * Feed queries already filter on published_at <= now(), so posts become
 * visible automatically; this warms caches. Chapter pushes are deduplicated
 * per post, so the overlapping 10-minute window is safe.
 *
 * Scheduled quote posts due before the next run are checked again first
 * (F.31): if the post they quote is gone or can't be quoted any more, they
 * go back to drafts instead of going live, and the writer is notified (the
 * push never carries the post's text). The same for posts and chapters in a
 * community their writer can't post in any more (F.35).
 *
 * Schedule: every 5 minutes (Coolify Scheduled Task, see
 * docs/RICHARD-CHECKLIST.md).
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  if (
    !process.env.CRON_SECRET ||
    authHeader !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Service role: the cron has no user session, and drafts/visibility rules
  // would otherwise hide posts.
  const supabase = createAdminClient();
  const now = new Date();
  const windowStart = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
  const lookAhead = new Date(now.getTime() + QUOTE_RECHECK_AHEAD_MS).toISOString();

  const { data, error } = await supabase
    .from("fragments")
    .select("id, user_id, community_id, series_slug, story_id, title, content, created_at, published_at, quote_of, updated_at, revision")
    .eq("is_draft", false)
    .is("deleted_at", null)
    .gte("published_at", windowStart)
    .lte("published_at", lookAhead);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const due = (data ?? []) as ScheduledRow[];

  // Anonymous posts' real writers (fragment_authors).
  const anonymousIds = due.filter((p) => isAnonymousAuthor(p.user_id)).map((p) => p.id);
  const realAuthors = new Map<string, string>();
  if (anonymousIds.length > 0) {
    const { data: authors } = await supabase
      .from("fragment_authors")
      .select("fragment_id, user_id")
      .in("fragment_id", anonymousIds);
    for (const a of (authors ?? []) as { fragment_id: string; user_id: string }[]) {
      realAuthors.set(a.fragment_id, a.user_id);
    }
  }
  const writerOf = (p: ScheduledRow) => (isAnonymousAuthor(p.user_id) ? realAuthors.get(p.id) : p.user_id);

  const unpublished = await unpublish(supabase, quotesToRecheck(due, now), writerOf, "quote", (p, writer) =>
    quotableForWriter(writer, p.quote_of),
  );
  const inCommunities = communityPostsToRecheck(due, now).filter((p) => !unpublished.has(p.id));
  for (const id of await unpublish(supabase, inCommunities, writerOf, "community", async (p, writer) => {
    const refused = await communityPostingRefusal(writer, p.community_id as string);
    // 500: it couldn't be checked, which isn't a refusal.
    return !refused || refused.status === 500;
  })) {
    unpublished.add(id);
  }

  const posts = due.filter((p) => !unpublished.has(p.id) && Date.parse(p.published_at as string) <= now.getTime());
  const count = posts.length;
  if (count === 0 && unpublished.size === 0) {
    return NextResponse.json({ published: 0 });
  }

  revalidatePath("/explore");

  const communityIds = new Set(posts.map((p) => p.community_id).filter(Boolean));
  for (const cid of communityIds) {
    revalidatePath(`/connect/${cid}`);
  }

  // Story chapters and quick-thread posts.
  const chapters = posts.filter((p) => p.series_slug || p.story_id);
  for (const sid of new Set(chapters.map((p) => p.story_id).filter(Boolean))) {
    revalidatePath(`/story/${sid}`);
  }
  for (const chapter of chapters) {
    await pushNewChapter(chapter.id);
  }

  // Scheduled posts (published well after they were written): the people
  // they mention and a quoted post's author hear about them now. Posts
  // that went live when written were handled then (and the database never
  // notifies anyone twice).
  const scheduled = posts.filter(wasScheduled);
  for (const post of scheduled) {
    const writer = writerOf(post);
    if (writer) await notifyPostLive(writer, post.id, `${post.title ?? ""} ${post.content ?? ""}`);
  }

  return NextResponse.json({
    published: count,
    chapters: chapters.length,
    scheduled: scheduled.length,
    unpublished: unpublished.size,
  });
}

/**
 * Scheduled posts that can't go up any more: back to drafts, and the writer
 * is told why. `quote`: the original is gone or can't be quoted (deleted,
 * made private, quotes turned off, a block). `community`: the writer can't
 * post there (left, banned, mods only). Returns the ids moved. Never throws
 * for one post.
 */
async function unpublish(
  supabase: ReturnType<typeof createAdminClient>,
  candidates: ScheduledRow[],
  writerOf: (p: ScheduledRow) => string | undefined,
  why: "quote" | "community",
  stillAllowed: (p: ScheduledRow, writer: string) => Promise<boolean>,
): Promise<Set<string>> {
  const moved = new Set<string>();
  for (const post of candidates) {
    const writer = writerOf(post);
    if (!writer) continue;
    try {
      if (await stillAllowed(post, writer)) continue;
      const { data: updated, error } = await supabase
        .from("fragments")
        .update({ is_draft: true, published_at: null, updated_at: new Date().toISOString() })
        .eq("id", post.id)
        .eq("is_draft", false)
        // Edited since it was read: that save did its own checks.
        .eq("revision", post.revision)
        .select("id");
      if (error) {
        console.error("[publish-scheduled] couldn't move to drafts:", error);
        continue;
      }
      // Already moved (an overlapping run): don't notify twice.
      if (!updated || updated.length === 0) continue;
      moved.add(post.id);
      const { error: notifyError } = await supabase
        .from("notifications")
        .insert({ user_id: writer, type: why === "quote" ? "scheduled_unpublished" : "scheduled_unpublished_community", fragment_id: post.id });
      if (notifyError) console.error("[publish-scheduled] notification failed:", notifyError);
      await (why === "quote" ? pushScheduledUnpublished(writer, post.id) : pushScheduledUnpublished(writer, post.id, "community"));
    } catch (e) {
      console.error("[publish-scheduled] recheck failed:", e);
    }
  }
  return moved;
}
