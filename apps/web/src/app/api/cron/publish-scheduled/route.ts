import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { pushNewChapter, pushScheduledUnpublished, pushStaffPriorityReport } from "@/lib/push/events";
import { notifyPostLive } from "@/lib/server/posts";
import { containsSelfHarm, flagSelfHarm } from "@/lib/crisis/self-harm";
import { RELEASE_FAILURES_BEFORE_STAFF, type UnpublishedReason } from "@/lib/scheduled-posts";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

type ScheduledPost = {
  id: string;
  user_id: string;
  title: string | null;
  content: string | null;
  revision: number;
};

type ReleasedPost = ScheduledPost & {
  community_id: string | null;
  series_slug: string | null;
  story_id: string | null;
};

type Admin = ReturnType<typeof createAdminClient>;

/** Most posts released (and announced) in one run; the rest wait for the next. */
const BATCH = 200;

/**
 * Releases the scheduled posts that are due (F.36, migration 033). A
 * scheduled post is invisible until this runs: release_scheduled_post()
 * checks its community, the post it quotes and its Sensitive answer again
 * and puts it up, dated now, in one step, and only if it's still the version
 * read here. If the answer is no, it goes back to drafts and the writer is
 * told (the push never carries the post's text). If the step fails with an
 * error, the post stays scheduled for the next run; after three in a row,
 * staff are pushed. While its writer is suspended or banned a post stays
 * scheduled and nothing is sent; once that ends it goes up on the next run.
 *
 * Posts just released are then announced: chapter pushes, mentions, the
 * quoted post's author, and the staff flag for crisis wording. Each is sent
 * at most once, so a run that stops half way is finished by the next.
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

  // Service role: the cron has no user session, and nobody else can see
  // these posts.
  const supabase = createAdminClient();
  // Suspended and banned writers' posts are left out until that ends (G.1),
  // and one that keeps failing doesn't hold the others up.
  const { data, error } = await supabase.rpc("due_scheduled_posts", { p_limit: BATCH });
  if (error) {
    console.error("[publish-scheduled] couldn't read the scheduled posts:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const counts = { published: 0, unpublished: 0, failed: 0 };
  for (const post of (data ?? []) as ScheduledPost[]) {
    const outcome = await release(supabase, post);
    if (outcome === "published") counts.published++;
    else if (outcome === "failed") counts.failed++;
    else if (outcome === "quote" || outcome === "community" || outcome === "sensitive") {
      counts.unpublished++;
      // (Not up yet, so an anonymous post still carries its writer's id.)
      await pushScheduledUnpublished(post.user_id, post.id, outcome);
    }
  }

  const announced = await announceReleased(supabase);
  return NextResponse.json({ ...counts, announced });
}

/** Release one. "held" (the writer was just suspended), "changed" and "not_due": nothing was done. Never throws. */
async function release(
  supabase: Admin,
  post: ScheduledPost,
): Promise<"published" | UnpublishedReason | "held" | "changed" | "not_due" | "failed"> {
  try {
    const { data, error } = await supabase.rpc("release_scheduled_post", {
      p_id: post.id,
      p_revision: post.revision,
      p_crisis: containsSelfHarm(post.title, post.content),
    });
    if (error) throw error;
    return data as "published" | UnpublishedReason | "held" | "changed" | "not_due";
  } catch (e) {
    console.error(`[publish-scheduled] releasing ${post.id} failed:`, e);
  }
  try {
    const { data: failures, error } = await supabase.rpc("note_release_failure", {
      p_id: post.id,
      p_revision: post.revision,
    });
    if (error) console.error("[publish-scheduled] couldn't count the failure:", error);
    if (((failures as number | null) ?? 0) >= RELEASE_FAILURES_BEFORE_STAFF) {
      await pushStaffPriorityReport({
        title: "A scheduled post can't be published",
        body: `The job has failed ${RELEASE_FAILURES_BEFORE_STAFF} times in a row and keeps trying. Look for [publish-scheduled] in the site's logs.`,
        dedupeKey: `release-failed:${post.id}:${post.revision}`,
        path: "/admin",
      });
    }
  } catch (e) {
    console.error("[publish-scheduled] couldn't count the failure:", e);
  }
  return "failed";
}

/** Tell people about the posts that were just released. Returns how many. */
async function announceReleased(supabase: Admin): Promise<number> {
  const { data, error } = await supabase
    .from("fragments")
    .select("id, user_id, title, content, revision, community_id, series_slug, story_id")
    .eq("announce_pending", true)
    .eq("is_draft", false)
    .is("deleted_at", null)
    .limit(BATCH);
  if (error) {
    console.error("[publish-scheduled] couldn't read the released posts:", error);
    return 0;
  }
  const posts = (data ?? []) as ReleasedPost[];
  if (posts.length === 0) return 0;

  revalidatePath("/explore");
  for (const id of new Set(posts.map((p) => p.community_id).filter(Boolean))) revalidatePath(`/connect/${id}`);
  for (const id of new Set(posts.map((p) => p.story_id).filter(Boolean))) revalidatePath(`/story/${id}`);

  // Anonymous posts' real writers (fragment_authors).
  const anonymousIds = posts.filter((p) => isAnonymousAuthor(p.user_id)).map((p) => p.id);
  const realAuthors = new Map<string, string>();
  if (anonymousIds.length > 0) {
    const { data: authors, error: authorsError } = await supabase
      .from("fragment_authors")
      .select("fragment_id, user_id")
      .in("fragment_id", anonymousIds);
    if (authorsError) console.error("[publish-scheduled] couldn't read the writers:", authorsError);
    for (const a of (authors ?? []) as { fragment_id: string; user_id: string }[]) {
      realAuthors.set(a.fragment_id, a.user_id);
    }
  }

  let announced = 0;
  for (const post of posts) {
    const writer = isAnonymousAuthor(post.user_id) ? realAuthors.get(post.id) : post.user_id;
    if (!writer) continue;
    if (containsSelfHarm(post.title, post.content)) await flagSelfHarm({ postId: post.id });
    if (post.series_slug || post.story_id) await pushNewChapter(post.id);
    await notifyPostLive(writer, post.id, `${post.title ?? ""} ${post.content ?? ""}`);
    const { error: doneError } = await supabase.from("fragments").update({ announce_pending: false }).eq("id", post.id);
    if (doneError) console.error("[publish-scheduled] couldn't mark it announced:", doneError);
    announced++;
  }
  return announced;
}
