import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { pushNewChapter } from "@/lib/push/events";
import { notifyPostLive } from "@/lib/server/posts";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

/**
 * Revalidate feed paths for posts whose scheduled publish time has just
 * passed, and push story (and thread) followers about chapters that just
 * went live.
 * Feed queries already filter on published_at <= now(), so posts become
 * visible automatically; this warms caches. Chapter pushes are deduplicated
 * per post, so the overlapping 10-minute window is safe.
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

  const { data: posts, error } = await supabase
    .from("fragments")
    .select("id, user_id, community_id, series_slug, story_id, title, content, created_at, published_at")
    .eq("is_draft", false)
    .is("deleted_at", null)
    .gte("published_at", windowStart)
    .lte("published_at", now.toISOString());

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const count = posts?.length ?? 0;
  if (count === 0) {
    return NextResponse.json({ published: 0 });
  }

  revalidatePath("/explore");

  const communityIds = new Set(posts!.map((p) => p.community_id).filter(Boolean));
  for (const cid of communityIds) {
    revalidatePath(`/connect/${cid}`);
  }

  // Story chapters and quick-thread posts.
  const chapters = posts!.filter((p) => p.series_slug || p.story_id);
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
  const scheduled = posts!.filter(
    (p) => p.created_at && Date.parse(p.published_at as string) - Date.parse(p.created_at as string) > 60_000,
  );
  const anonymousIds = scheduled.filter((p) => isAnonymousAuthor(p.user_id)).map((p) => p.id);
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
  for (const post of scheduled) {
    const writer = isAnonymousAuthor(post.user_id) ? realAuthors.get(post.id) : post.user_id;
    if (writer) await notifyPostLive(writer, post.id, `${post.title ?? ""} ${post.content ?? ""}`);
  }

  return NextResponse.json({ published: count, chapters: chapters.length, scheduled: scheduled.length });
}
