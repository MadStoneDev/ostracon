import { notFound, redirect } from "next/navigation";
import { movedProfileTab } from "@ostracon/shared/profile-tabs";
import type { SupabaseClient } from "@supabase/supabase-js";

import ProfileContent from "@/components/ui/profile-content";
import QuietRefresh from "@/components/system/quiet-refresh";
import { createClient } from "@/utils/supabase/server";
import { listUserStories } from "@/lib/server/stories";
import { getProfileHeader, listUserCommunities } from "@/lib/server/profiles";
import { personName } from "@ostracon/shared/display-name";
import type { Database } from "../../../../../database.types";

import {
  fetchCurrentUser,
  fetchPostedFeedWithInteractions,
  fetchPostsByIdsWithInteractions,
  fetchUserSettings,
  fetchUserProfilesByIds,
} from "@/utils/supabase/fetch-supabase";
import { pinnedPostIds } from "@/lib/server/pins";
import { listProfilePhotos } from "@/lib/server/profile-photos";
import { loadReactedPage } from "@/actions/profile-tab-actions";

type Profile = Database["public"]["Tables"]["profiles"]["Row"];

export async function generateMetadata({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const username = (await params).username;
  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("display_name")
    .eq("username", username)
    .maybeSingle();
  return {
    title: `${personName((data?.display_name as string | null) ?? null, username)} on Ostracon`,
    description: `The profile page for @${username}`,
  };
}

/** Someone's profile, or your own (Profile.dc.html). */
export default async function ProfilePage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const username = (await params).username;
  const tabParam = (await searchParams).tab;
  // Drafts and Communities are pages now (F.39): old links go there.
  const moved = movedProfileTab(tabParam, username);
  if (moved) redirect(moved);
  const currentUser = await fetchCurrentUser();
  if (!currentUser) notFound();

  const supabase = (await createClient()) as unknown as SupabaseClient;
  // The Anonymous placeholder isn't a person: no profile page.
  // The header and the viewer's settings side by side (F.20).
  const [header, settingsRow] = await Promise.all([
    getProfileHeader(supabase, currentUser.id, username),
    fetchUserSettings(),
  ]);
  if (!header) notFound();
  const own = header.isOwn;

  const showNsfw = !!(settingsRow?.settings as { show_nsfw?: boolean } | undefined)?.show_nsfw;

  const [postedFeed, reacted, stories, communities, { data: profileRow }, pinned] =
    await Promise.all([
      fetchPostedFeedWithInteractions(header.id, currentUser.id, 0),
      // Reacted shows to others unless its owner hid it (migration 024).
      own || header.reactedVisible
        ? loadReactedPage(null, 20, own ? null : header.id).catch((error) => {
            console.error("[profile] reacted:", error);
            return { posts: [], userProfiles: {}, nextCursor: null };
          })
        : Promise.resolve(null),
      listUserStories(supabase, header.id),
      listUserCommunities(supabase, header.id, { includeNsfw: own || showNsfw }),
      supabase.from("profiles").select("*").eq("id", header.id).maybeSingle(),
      // Read as the viewer, so only what they can see.
      header.supporter && !header.blocked
        ? pinnedPostIds(header.id).then((ids) => fetchPostsByIdsWithInteractions(ids, currentUser.id))
        : Promise.resolve([]),
    ]);
  const photos = header.blocked
    ? []
    : await listProfilePhotos(supabase, header.id).catch((error) => {
        console.error("[profile] photos:", error);
        return [];
      });

  const authorIds = [...(postedFeed ?? []), ...pinned]
    .map((post) => post.user_id)
    .filter((id): id is string => !!id);
  const userProfiles = await fetchUserProfilesByIds([...new Set(authorIds)]);

  return (
    <>
    <QuietRefresh token={crypto.randomUUID()} />
    <ProfileContent
      currentUser={currentUser}
      header={header}
      profile={(profileRow ?? { id: header.id, username: header.username }) as Profile}
      postedFeed={postedFeed}
      pinned={pinned}
      reacted={reacted}
      initialTab={typeof tabParam === "string" ? tabParam : null}
      settings={settingsRow}
      userProfiles={userProfiles}
      stories={stories}
      communities={communities}
      photos={photos}
    />
    </>
  );
}
