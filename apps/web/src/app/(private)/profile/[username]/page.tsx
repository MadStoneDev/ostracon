import { notFound } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";

import ProfileContent from "@/components/ui/profile-content";
import { createClient } from "@/utils/supabase/server";
import { listUserStories } from "@/lib/server/stories";
import { getProfileHeader, listUserCommunities } from "@/lib/server/profiles";
import { nameAndHandle } from "@ostracon/shared/display-name";
import type { Database } from "../../../../../database.types";

import {
  fetchCurrentUser,
  fetchPostedFeedWithInteractions,
  fetchLikedFeedWithInteractions,
  fetchUserSettings,
  fetchUserProfilesByIds,
  fetchDraftFeedWithInteractions,
} from "@/utils/supabase/fetch-supabase";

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
    title: `${nameAndHandle((data?.display_name as string | null) ?? null, username)} on Ostracon`,
    description: `The profile page for @${username}`,
  };
}

/** Someone's profile, or your own (Profile.dc.html). */
export default async function ProfilePage({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const username = (await params).username;
  const currentUser = await fetchCurrentUser();
  if (!currentUser) notFound();

  const supabase = (await createClient()) as unknown as SupabaseClient;
  // The Anonymous placeholder isn't a person: no profile page.
  const header = await getProfileHeader(supabase, currentUser.id, username);
  if (!header) notFound();
  const own = header.isOwn;

  const settingsRow = await fetchUserSettings();
  const showNsfw = !!(settingsRow?.settings as { show_nsfw?: boolean } | undefined)?.show_nsfw;

  const [postedFeed, likedFeed, draftFeed, stories, communities, { data: profileRow }] =
    await Promise.all([
      fetchPostedFeedWithInteractions(header.id, currentUser.id, 0),
      // Reacted and Drafts are on your own profile only.
      own ? fetchLikedFeedWithInteractions(header.id, currentUser.id, 0) : Promise.resolve(null),
      own ? fetchDraftFeedWithInteractions(header.id, currentUser.id, 0) : Promise.resolve(null),
      listUserStories(supabase, header.id),
      listUserCommunities(supabase, header.id, { includeNsfw: own || showNsfw }),
      supabase.from("profiles").select("*").eq("id", header.id).maybeSingle(),
    ]);

  const authorIds = [...(postedFeed ?? []), ...(likedFeed ?? [])]
    .map((post) => post.user_id)
    .filter((id): id is string => !!id);
  const userProfiles = await fetchUserProfilesByIds([...new Set(authorIds)]);

  return (
    <ProfileContent
      currentUser={currentUser}
      header={header}
      profile={(profileRow ?? { id: header.id, username: header.username }) as Profile}
      postedFeed={postedFeed}
      likedFeed={likedFeed}
      draftsFeed={draftFeed}
      settings={settingsRow}
      userProfiles={userProfiles}
      stories={stories}
      communities={communities}
    />
  );
}
