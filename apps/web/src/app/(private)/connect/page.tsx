import Link from "next/link";

import { createClient } from "@/utils/supabase/server";
import { fetchUserSettings } from "@/utils/supabase/fetch-supabase";
import {
  CONNECT_TABS,
  CONNECT_TAB_LABELS,
  COMMUNITY_CATEGORY_LABELS,
  connectHref,
  connectTab,
  connectTopic,
  joinState,
  joinTypeLabel,
  memberCountLabel,
  needsApproval,
} from "@ostracon/shared/community-rules";
import { Tabs, UNDER_TOP_BAR } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import ConnectTopicFilter from "@/components/communities/connect-topic-filter";
import { CreateCommunityModal } from "@/components/communities/create-community-modal";
import CommunitySearchBar from "@/components/communities/community-search-bar";
import JoinButton from "@/components/communities/join-button";
import { Avatar } from "@/components/ui/avatar";
import { NsfwChip } from "@/components/ui/chip";

export const metadata = {
  title: "Connect | Ostracon",
  description: "Discover and join communities on Ostracon",
};

type Community = {
  id: string;
  name: string;
  display_name: string;
  description: string | null;
  avatar_url: string | null;
  is_nsfw: boolean | null;
  member_count: number | null;
  join_type: string | null;
  created_by: string | null;
};

const COLUMNS = "id, name, display_name, description, avatar_url, is_nsfw, member_count, join_type, created_by";
const LIMIT = 50;

interface PageProps {
  searchParams: Promise<{ q?: string; tab?: string; topic?: string }>;
}

/**
 * Connect (Connect.dc.html): search, two tabs (Joined and Discover),
 * Discover's one "All topics" filter (a sheet of the categories), and
 * community rows with Join / Request / Joined.
 */
export default async function ConnectPage({ searchParams }: PageProps) {
  const { q = "", tab: rawTab, topic: rawTopic } = await searchParams;
  const tab = connectTab(rawTab);
  const topic = tab === "discover" ? connectTopic(rawTopic) : null;
  const query = q.trim().slice(0, 100);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const settingsRow = await fetchUserSettings();
  const showNsfw = !!(settingsRow?.settings as { show_nsfw?: boolean } | undefined)?.show_nsfw;

  // The viewer's memberships and pending requests (for the buttons and "Yours").
  const [{ data: memberships }, { data: requests }] = user
    ? await Promise.all([
        supabase.from("community_members").select("community_id").eq("user_id", user.id),
        supabase
          .from("community_join_requests")
          .select("community_id")
          .eq("user_id", user.id)
          .eq("status", "pending"),
      ])
    : [{ data: [] }, { data: [] }];
  const memberOf = new Set((memberships ?? []).map((m) => m.community_id as string));
  const requested = new Set((requests ?? []).map((r) => r.community_id as string));

  let communities: Community[] = [];
  const base = () => {
    let s = supabase.from("communities").select(COLUMNS);
    if (!showNsfw) s = s.or("is_nsfw.eq.false,is_nsfw.is.null");
    return s;
  };

  if (query) {
    // Search everything (commas and brackets would break the filter syntax).
    const like = `%${query.replace(/[%_,()]/g, " ")}%`;
    const { data } = await base()
      .or(`name.ilike.${like},display_name.ilike.${like},description.ilike.${like}`)
      .order("member_count", { ascending: false })
      .limit(LIMIT);
    communities = (data ?? []) as Community[];
  } else if (tab === "joined") {
    if (memberOf.size > 0) {
      const { data } = await base()
        .in("id", [...memberOf])
        .order("member_count", { ascending: false })
        .limit(200);
      communities = (data ?? []) as Community[];
    }
  } else {
    let s = base();
    if (topic) s = s.eq("category", topic);
    const { data } = await s.order("member_count", { ascending: false }).limit(LIMIT);
    communities = (data ?? []) as Community[];
  }

  const heading = query
    ? `Results for “${query}”`
    : tab === "joined"
      ? "Your communities"
      : topic
        ? COMMUNITY_CATEGORY_LABELS[topic]
        : "Discover";

  return (
    <div className="mx-auto flex w-full max-w-column flex-col gap-3">
      {/* Connect.dc.html: the TopBar names the page on phones. The search
          field, then the tabs with the topic filter at their end; the tabs
          stay put under the TopBar while the list scrolls. */}
      <div className="hidden items-center justify-between gap-3 pt-2 lg:flex">
        <h1 className="font-reading text-h1 font-semibold">Connect</h1>
        {user && <CreateCommunityModal />}
      </div>
      <CommunitySearchBar initialQuery={query} tab={tab} topic={topic} />
      <div className={cn(UNDER_TOP_BAR, "mt-0 flex items-end justify-between gap-3 border-b border-rule")}>
        <Tabs
          ariaLabel="Communities"
          value={query ? "" : tab}
          items={CONNECT_TABS.map((t) => ({ value: t, label: CONNECT_TAB_LABELS[t], href: connectHref(t) }))}
          className="border-b-0"
        />
        {tab === "discover" && !query && (
          <div className="mb-1 shrink-0">
            <ConnectTopicFilter topic={topic} query={query} />
          </div>
        )}
      </div>

      <section aria-labelledby="connect-heading" className="flex flex-col">
        <h2 id="connect-heading" className="mx-1 mb-1 text-label uppercase text-pencil">
          {heading}
        </h2>

        {communities.length === 0 ? (
          <p className="py-10 text-center text-ui text-pencil">
            {query ? (
              `No communities match “${query}”.`
            ) : tab === "joined" ? (
              <>
                You haven&apos;t joined a community yet.{" "}
                <Link href={connectHref("discover")} className="text-coral-ink hover:underline">
                  Discover some
                </Link>
              </>
            ) : topic ? (
              `No ${COMMUNITY_CATEGORY_LABELS[topic].toLowerCase()} communities yet.`
            ) : (
              "No communities yet. Start the first one."
            )}
          </p>
        ) : (
          <ul className="flex flex-col">
            {communities.map((c) => {
              const name = c.display_name || c.name;
              const state = joinState({
                member: memberOf.has(c.id),
                pendingRequest: requested.has(c.id),
                joinType: c.join_type,
              });
              return (
                <li key={c.id} className="flex min-h-[84px] items-center gap-3 border-b border-sand px-1 py-3">
                  <Link href={`/connect/${c.name}`} tabIndex={-1} aria-hidden="true" className="shrink-0">
                    <Avatar src={c.avatar_url} name={name} shape="community" size="lg" className="size-12" />
                  </Link>
                  <Link
                    href={`/connect/${c.name}`}
                    className="flex min-w-0 flex-1 flex-col gap-0.5 hover:text-coral-ink"
                  >
                    <span className="flex min-w-0 items-center gap-2 text-ui-lg font-semibold">
                      <span className="truncate">{name}</span>
                      {c.is_nsfw && <NsfwChip className="h-5 px-2 text-[11px]" />}
                    </span>
                    {c.description && (
                      <span className="line-clamp-2 text-ui-sm text-pencil">{c.description}</span>
                    )}
                    <span className="text-ui-xs text-pencil">
                      {memberCountLabel(c.member_count)} · {joinTypeLabel(c.join_type)}
                    </span>
                  </Link>
                  {user && (
                    <JoinButton
                      communityName={c.name}
                      displayName={name}
                      initial={state}
                      approval={needsApproval(c.join_type)}
                      isCreator={c.created_by === user.id}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {user && (
          <div className="flex justify-center pt-3 lg:hidden">
            <CreateCommunityModal />
          </div>
        )}
      </section>
    </div>
  );
}
