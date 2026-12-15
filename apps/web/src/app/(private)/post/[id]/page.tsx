import React, { cache } from "react";

import Link from "next/link";
import PostScreen from "@/components/feed/post-screen";
import QuietRefresh from "@/components/system/quiet-refresh";
import { BackHeader } from "@/components/ui/top-bar";
import SeriesNav from "@/components/feed/post/series-nav";
import ChapterOfStory from "@/components/story/chapter-of-story";
import { getStoryView } from "@/lib/server/stories";
import type { SupabaseClient } from "@supabase/supabase-js";
import CrisisNotice from "@/components/crisis/crisis-notice";
import { getSeriesContext } from "@/actions/series-actions";
import { canManageCommunity } from "@ostracon/shared/community-admin";
import {
  fetchSinglePostWithInteractions,
  fetchUserSettings,
  fetchCurrentUser,
} from "@/utils/supabase/fetch-supabase";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { fetchPostComments } from "@/utils/supabase/comment-actions";
import { isAgeVerifiedAdult, NSFW_MIN_AGE } from "@ostracon/shared/age";
import { getVisibilityContext, canViewByVisibility } from "@/utils/visibility";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { POST_UNAVAILABLE } from "@ostracon/shared/post-rules";
import { pageTitleFor } from "@/lib/shell";

/**
 * The post with its counts, once per request: generateMetadata and the
 * page used to fetch it twice (F.20).
 */
const getPost = cache((postId: string, viewerId: string | undefined) =>
  fetchSinglePostWithInteractions(postId, viewerId),
);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Hidden only because it's NSFW and the viewer hasn't opted in? (The
 * database hides those; this says so instead of "not found".)
 */
async function isHiddenNsfw(postId: string): Promise<boolean> {
  if (!UUID_RE.test(postId)) return false;
  const { data } = await createAdminClient()
    .from("fragments")
    .select("is_nsfw, is_draft, deleted_at, published_at, visibility")
    .eq("id", postId)
    .maybeSingle();
  return (
    !!data?.is_nsfw &&
    !data.is_draft &&
    !data.deleted_at &&
    (!data.published_at || new Date(data.published_at) <= new Date()) &&
    (data.visibility === "public" || data.visibility === "ghost")
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const postId = (await params).id;

  const currentUser = await fetchCurrentUser();
  const post = await getPost(postId, currentUser?.id);

  return {
    title: `${post?.title || "Post"} | Ostracon`,
    description: post?.content?.slice(0, 150) || "",
  };
}

export default async function PostPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const postId = (await params).id;

  // The user (once per request), then the post and everything else the
  // page needs side by side (F.20): settings, comments, the series around
  // it (dropped for a story chapter) and whether the viewer wrote it.
  const currentUser = await fetchCurrentUser();
  const currentUserId = currentUser?.id;

  const [post, userSettings, comments, seriesMaybe, authoredByViewer] = await Promise.all([
    getPost(postId, currentUserId),
    fetchUserSettings(),
    fetchPostComments(postId),
    getSeriesContext(postId),
    currentUserId
      ? createClient().then(async (supabase) => {
          const { data } = await supabase
            .from("fragment_authors")
            .select("fragment_id")
            .eq("fragment_id", postId)
            .maybeSingle();
          return !!data;
        })
      : Promise.resolve(false),
  ]);

  if (!post && (await isHiddenNsfw(postId))) {
    return <NsfwNotice />;
  }

  if (!post) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-2 p-4 text-center">
        <h1 className="font-reading text-h1 font-medium">{POST_UNAVAILABLE.title}</h1>
        <p className="text-ui-lg text-pencil">{POST_UNAVAILABLE.body}</p>
        <Link href="/explore" className="mt-2 text-ui-lg font-medium text-coral-ink hover:underline">
          Back to your feed
        </Link>
      </div>
    );
  }

  // A story chapter: its story (needs the story id from the post).
  const storyId = (post as { story_id?: string | null }).story_id ?? null;
  const seriesContext = storyId ? null : seriesMaybe;
  const storyView = storyId
    ? await createClient().then((c) =>
        getStoryView(c as unknown as SupabaseClient, currentUserId ?? null, storyId),
      )
    : null;

  const authenticated = !!currentUser;
  const authorUsername =
    (post as { profiles?: { username?: string } | null }).profiles?.username || "";

  // Visibility gate (ghost = accessible by direct link for everyone; followers/mutuals gated)
  const visibility = (post as { visibility?: string }).visibility ?? "public";
  if (visibility === "followers" || visibility === "mutuals") {
    const supabase = await createClient();
    const ctx = await getVisibilityContext(supabase, currentUser?.id ?? null);
    if (!canViewByVisibility(visibility, post.user_id, currentUser?.id ?? null, ctx)) {
      return (
        <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
          <div className="grid max-w-md gap-3">
            <h1 className="font-reading text-h1 font-medium">This post is limited</h1>
            <p className="text-ui-lg text-pencil">
              The author shared this with their {visibility === "mutuals" ? "mutuals" : "followers"} only.
            </p>
          </div>
        </div>
      );
    }
  }

  // Age gate: NSFW posts need the viewer's opt-in (Settings, web only) and a
  // date of birth. The database already hides them otherwise; this is the
  // friendly version. Authors always see their own (anonymous ones too).
  const isOwn = currentUser?.id === post.user_id || authoredByViewer;
  if (post.is_nsfw && !isOwn) {
    const s = (userSettings as { settings?: { date_of_birth?: string; show_nsfw?: boolean } } | null)?.settings ?? null;
    if (!isAgeVerifiedAdult(s?.date_of_birth) || !s?.show_nsfw) {
      return <NsfwNotice />;
    }
  }

  // The viewer runs the post's community: they can remove it and its comments (F.28).
  const moderateCommunity = await moderatedCommunityName(currentUserId ?? null, post.community_id ?? null);

  return (
    <>
      <QuietRefresh token={crypto.randomUUID()} />
      <BackHeader title={pageTitleFor(`/post/${postId}`)} />
      <CrisisNotice />
      {seriesContext && authorUsername && (
        <SeriesNav context={seriesContext} authorUsername={authorUsername} />
      )}
      {storyView && <ChapterOfStory view={storyView} chapterId={postId} />}
      <PostScreen
        postId={postId}
        post={post}
        settings={userSettings}
        authenticated={authenticated}
        comments={comments}
        currentUser={currentUser}
        viewerIsAnonymousAuthor={isOwn && isAnonymousAuthor(post.user_id)}
        moderateCommunity={moderateCommunity}
      />
    </>
  );
}

/** The community's URL name when the viewer owns, admins or moderates it. */
async function moderatedCommunityName(viewerId: string | null, communityId: string | null): Promise<string | null> {
  if (!viewerId || !communityId) return null;
  const supabase = await createClient();
  const [{ data: community }, { data: member }] = await Promise.all([
    supabase.from("communities").select("name, created_by").eq("id", communityId).maybeSingle(),
    supabase.from("community_members").select("role").eq("community_id", communityId).eq("user_id", viewerId).maybeSingle(),
  ]);
  if (!community) return null;
  return canManageCommunity({ viewerId, role: member?.role ?? null, ownerId: community.created_by }) ? community.name : null;
}

function NsfwNotice() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="grid max-w-md gap-3">
        <div className="mx-auto grid size-12 place-content-center rounded-full bg-ink font-reading text-title font-medium text-paper">
          {NSFW_MIN_AGE}+
        </div>
        <h1 className="font-reading text-h1 font-medium">This post is marked NSFW</h1>
        <p className="text-ui-lg text-pencil">
          NSFW posts are hidden until you choose to see them. You can turn them
          on in Settings on the Ostracon website.
        </p>
        <div className="flex justify-center gap-2 mt-2">
          <Link
            href="/settings"
            className="press inline-flex h-11 items-center rounded-pill bg-ink px-5 text-ui-lg font-medium text-paper hover:bg-ink/90"
          >
            Open settings
          </Link>
          <Link
            href="/explore"
            className="press inline-flex h-11 items-center rounded-pill border border-rule-strong px-5 text-ui-lg font-medium hover:bg-sand"
          >
            Back to your feed
          </Link>
        </div>
      </div>
    </div>
  );
}
