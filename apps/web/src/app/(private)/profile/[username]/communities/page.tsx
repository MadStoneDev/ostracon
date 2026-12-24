import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { fetchCurrentUser, fetchUserSettings } from "@/utils/supabase/fetch-supabase";
import { getProfileHeader, listUserCommunities } from "@/lib/server/profiles";
import CommunitiesList from "@/components/profile/communities-list";
import { blockedNotice } from "@ostracon/shared/profile-copy";

type PageProps = { params: Promise<{ username: string }> };

export async function generateMetadata({ params }: PageProps) {
  const { username } = await params;
  return { title: `@${username} · Communities · Ostracon` };
}

/**
 * The communities someone's in (F.39: the profile header's "3 communities",
 * once a tab): the same list, as the viewer may see it.
 */
export default async function ProfileCommunitiesPage({ params }: PageProps) {
  const { username } = await params;
  const currentUser = await fetchCurrentUser();
  if (!currentUser) notFound();
  const supabase = (await createClient()) as unknown as SupabaseClient;
  const [header, settingsRow] = await Promise.all([
    getProfileHeader(supabase, currentUser.id, username),
    fetchUserSettings(),
  ]);
  if (!header) notFound();
  const showNsfw = !!(settingsRow?.settings as { show_nsfw?: boolean } | undefined)?.show_nsfw;
  const communities = header.blocked
    ? []
    : await listUserCommunities(supabase, header.id, { includeNsfw: header.isOwn || showNsfw });

  return (
    <div className="mx-auto w-full max-w-column pb-[70px]">
      <Link
        href={`/profile/${header.username}`}
        className="mb-1 inline-flex min-h-tap items-center gap-1 text-ui-xs text-pencil transition-colors duration-160 ease-out hover:text-ink"
      >
        <IconArrowLeft size={14} stroke={1.5} aria-hidden="true" />@{header.username}
      </Link>
      <h1 className="pb-2 text-2xl font-bold leading-tight text-ink md:text-3xl">Communities</h1>
      {header.blocked ? (
        <div className="py-10 text-center">
          <p className="text-ui-lg font-medium">{blockedNotice(header.username).title}</p>
          <p className="pt-1 text-ui text-pencil">{blockedNotice(header.username).body}</p>
        </div>
      ) : (
        <CommunitiesList communities={communities} isOwnProfile={header.isOwn} username={header.username} />
      )}
    </div>
  );
}
