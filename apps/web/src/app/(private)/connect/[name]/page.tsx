import Link from "next/link";
import { ViewableImage } from "@/components/ui/image-viewer";
import { notFound } from "next/navigation";
import { IconArrowLeft, IconChartBar, IconSettings, IconShield } from "@tabler/icons-react";

import { createClient } from "@/utils/supabase/server";
import { fetchUserSettings } from "@/utils/supabase/fetch-supabase";
import {
  COMMUNITY_CATEGORY_LABELS,
  COMMUNITY_TEXT,
  isCommunityCategory,
  isModeratorRole,
  joinState,
  joinTypeLabel,
  memberCountLabel,
  moderatorRoleLabel,
  needsApproval,
  parseCommunityRules,
} from "@ostracon/shared/community-rules";
import { personName } from "@ostracon/shared/display-name";
import CommunityFeed from "@/components/communities/community-feed";
import CommunityComposerEntry from "@/components/communities/community-composer-entry";
import JoinButton from "@/components/communities/join-button";
import ReportCommunity from "@/components/communities/report-community";
import { Avatar } from "@/components/ui/avatar";
import { Chip, NsfwChip } from "@/components/ui/chip";
import { Tabs } from "@/components/ui/tabs";

type Tab = "posts" | "rules" | "about";

interface CommunityPageProps {
  params: Promise<{ name: string }>;
  searchParams: Promise<{ tab?: string }>;
}

export async function generateMetadata({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const supabase = await createClient();
  const { data: community } = await supabase
    .from("communities")
    .select("display_name, description")
    .eq("name", name)
    .maybeSingle();
  if (!community) return { title: "Community not found | Ostracon" };
  return {
    title: `${community.display_name} | Ostracon`,
    description: community.description || `Join ${community.display_name} on Ostracon`,
  };
}

function monthYear(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString("en-AU", { month: "long", year: "numeric" });
}

/**
 * A community (Community.dc.html): banner and avatar, join state, then
 * Posts (with "Post to [community]"), Rules and About (moderators, report).
 */
export default async function CommunityPage({ params, searchParams }: CommunityPageProps) {
  const { name } = await params;
  const { tab: rawTab } = await searchParams;
  const tab: Tab = rawTab === "rules" || rawTab === "about" ? rawTab : "posts";
  const supabase = await createClient();

  const { data: community } = await supabase
    .from("communities")
    .select("*")
    .eq("name", name)
    .maybeSingle();
  if (!community) notFound();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // NSFW communities: only for people who've opted in (and their members).
  const settingsRow = await fetchUserSettings();
  const showNsfw = !!(settingsRow?.settings as { show_nsfw?: boolean } | undefined)?.show_nsfw;

  const [{ data: membership }, { data: request }, { data: staff }, { data: creator }] =
    await Promise.all([
      user
        ? supabase
            .from("community_members")
            .select("role")
            .eq("community_id", community.id)
            .eq("user_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      user
        ? supabase
            .from("community_join_requests")
            .select("user_id")
            .eq("community_id", community.id)
            .eq("user_id", user.id)
            .eq("status", "pending")
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("community_members")
        .select("user_id, role")
        .eq("community_id", community.id)
        .in("role", ["admin", "moderator"])
        .limit(50),
      community.created_by
        ? supabase
            .from("profiles")
            .select("username, display_name")
            .eq("id", community.created_by)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

  const role = (membership?.role as string | undefined) ?? null;
  const isMember = !!membership;
  const isMod = isModeratorRole(role);
  if (community.is_nsfw && !showNsfw && !isMember) notFound();

  const staffIds = (staff ?? []).map((s) => s.user_id as string);
  const { data: staffProfiles } = staffIds.length
    ? await supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", staffIds)
    : { data: [] };
  const profileById = new Map((staffProfiles ?? []).map((p) => [p.id as string, p]));
  const moderators = (staff ?? [])
    .map((s) => ({ role: s.role as string, id: s.user_id as string, profile: profileById.get(s.user_id as string) }))
    .filter((m) => m.profile)
    // The creator first, then admins, then moderators.
    .sort(
      (a, b) =>
        Number(b.id === community.created_by) - Number(a.id === community.created_by) ||
        Number(b.role === "admin") - Number(a.role === "admin"),
    );

  const displayName = (community.display_name as string) || community.name;
  const state = joinState({
    member: isMember,
    pendingRequest: !!request,
    joinType: community.join_type,
  });
  const canPost =
    isMember && ((community.post_permission as string | undefined) !== "mods" || isMod);
  const rules = parseCommunityRules(community.rules);
  const rawCategory: unknown = community.category;
  const category = isCommunityCategory(rawCategory) ? rawCategory : null;
  const base = `/connect/${community.name}`;
  const started = monthYear(community.created_at);

  return (
    <div className="mx-auto flex w-full max-w-column flex-col">
      {/* Banner */}
      <div className="relative -mx-gutter -mt-2 h-[120px] overflow-hidden bg-sand md:-mx-6 lg:mx-0 lg:mt-0 lg:rounded-card-lg">
        {community.cover_url && (
          <ViewableImage src={community.cover_url} label="Open cover" className="absolute inset-0 h-full w-full">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={community.cover_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
          </ViewableImage>
        )}
        <Link
          href="/connect"
          aria-label="Back to Connect"
          className="press absolute left-3 top-3 grid size-11 place-items-center rounded-full bg-sheet/85 text-ink backdrop-blur hover:bg-sheet"
        >
          <IconArrowLeft size={20} aria-hidden="true" />
        </Link>
      </div>

      {/* Details */}
      <section className="relative -mt-8 flex flex-col gap-2.5 pb-3.5">
        <div className="flex items-end justify-between gap-3">
          <Avatar
            src={community.avatar_url}
            name={displayName}
            shape="community"
            size="lg"
            labelled
            className="size-16 rounded-card-lg ring-4 ring-paper"
          />
          {user && (
            <JoinButton
              communityName={community.name}
              displayName={displayName}
              initial={state}
              approval={needsApproval(community.join_type)}
              isCreator={community.created_by === user.id}
              size="md"
            />
          )}
        </div>
        <h1 className="break-words font-reading text-h1 font-medium">{displayName}</h1>
        {community.description && (
          <p className="whitespace-pre-line text-ui-lg leading-normal text-pencil">{community.description}</p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-ui-sm text-pencil">
            {memberCountLabel(community.member_count)} · {joinTypeLabel(community.join_type)}
          </span>
          {category && <Chip className="h-6 px-2.5">{COMMUNITY_CATEGORY_LABELS[category]}</Chip>}
          {community.is_nsfw && <NsfwChip className="h-6" />}
        </div>
        {isMod && (
          <nav aria-label="Moderator tools" className="flex flex-wrap gap-x-4 gap-y-1 pt-0.5 text-ui-sm">
            <Link href={`${base}/settings`} className="inline-flex min-h-8 items-center gap-1.5 text-pencil hover:text-coral-ink">
              <IconSettings size={16} aria-hidden="true" />
              Settings
            </Link>
            <Link href={`${base}/moderation`} className="inline-flex min-h-8 items-center gap-1.5 text-pencil hover:text-coral-ink">
              <IconShield size={16} aria-hidden="true" />
              Moderation
            </Link>
            <Link href={`${base}/analytics`} className="inline-flex min-h-8 items-center gap-1.5 text-pencil hover:text-coral-ink">
              <IconChartBar size={16} aria-hidden="true" />
              Analytics
            </Link>
          </nav>
        )}
      </section>

      <Tabs
        ariaLabel={`${displayName} sections`}
        value={tab}
        items={[
          { value: "posts", label: "Posts", href: base },
          { value: "rules", label: "Rules", href: `${base}?tab=rules` },
          { value: "about", label: "About", href: `${base}?tab=about` },
        ]}
        className="-mx-gutter px-gutter md:-mx-6 md:px-6 lg:mx-0 lg:px-1"
      />

      <div className="flex flex-col gap-3 pb-6 pt-4">
        {tab === "posts" && (
          <>
            {canPost ? (
              <CommunityComposerEntry communityId={community.id} communityName={displayName} />
            ) : (
              !isMember && (
                <p className="rounded-card border border-rule bg-sheet px-4 py-3 text-ui text-pencil">
                  {needsApproval(community.join_type)
                    ? "Ask to join to post here."
                    : "Join to post here."}
                </p>
              )
            )}
            <CommunityFeed communityId={community.id} />
          </>
        )}

        {tab === "rules" &&
          (rules.length === 0 ? (
            <p className="py-6 text-center text-ui text-pencil">
              {COMMUNITY_TEXT.noRules}{" "}
              <Link href="/terms-of-service" className="text-coral-ink hover:underline">
                Read those
              </Link>
            </p>
          ) : (
            <ol className="flex flex-col">
              {rules.map((r, i) => (
                <li key={i} className="border-b border-rule px-1 py-3 text-ui-lg leading-normal">
                  <strong className="font-semibold">
                    {i + 1}. {r.title}
                  </strong>
                  {r.description && <span className="text-pencil"> {r.description}</span>}
                </li>
              ))}
            </ol>
          ))}

        {tab === "about" && (
          <div className="flex flex-col gap-4 px-1">
            {(started || creator) && (
              <p className="text-ui-lg">
                Started{started ? ` in ${started}` : ""}
                {creator ? (
                  <>
                    {" by "}
                    <Link href={`/profile/${creator.username}`} className="font-medium hover:text-coral-ink">
                      {personName((creator.display_name as string | null) ?? null, creator.username as string)}
                    </Link>
                  </>
                ) : null}
                .
              </p>
            )}
            <section aria-labelledby="mods" className="flex flex-col gap-2">
              <h2 id="mods" className="text-label uppercase text-pencil">
                Moderators
              </h2>
              {moderators.length === 0 ? (
                <p className="text-ui text-pencil">{COMMUNITY_TEXT.noModerators}</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {moderators.map((m) => (
                    <li key={m.id}>
                      <Link
                        href={`/profile/${m.profile!.username}`}
                        className="flex min-h-tap items-center gap-2.5 rounded-field px-1 hover:bg-sand/60"
                      >
                        <Avatar src={m.profile!.avatar_url as string | null} name={m.profile!.username as string} size="sm" />
                        <span className="min-w-0 flex-1 truncate text-ui-lg">
                          {personName(
                            (m.profile!.display_name as string | null) ?? null,
                            m.profile!.username as string,
                          )}
                        </span>
                        <span className="text-ui-sm text-pencil">
                          {moderatorRoleLabel(m.role, m.id === community.created_by)}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {user && <ReportCommunity communityId={community.id} communityName={displayName} />}
          </div>
        )}
      </div>
    </div>
  );
}
