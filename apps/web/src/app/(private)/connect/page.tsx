import Link from "next/link";

import { createClient } from "@/utils/supabase/server";
import { fetchUserSettings } from "@/utils/supabase/fetch-supabase";
import {
  CONNECT_FILTERS,
  CONNECT_FILTER_LABELS,
  connectFilter,
  joinState,
  joinTypeLabel,
  memberCountLabel,
  needsApproval,
  type ConnectFilter,
} from "@ostracon/shared/community-rules";
import { cn } from "@/lib/utils";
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
  searchParams: Promise<{ q?: string; filter?: string }>;
}

/**
 * Connect (Connect.dc.html): search, the filter chips (Yours, Venting,
 * Stories, Small wins, New) and community rows with Join / Request /
 * Joined.
 */
export default async function ConnectPage({ searchParams }: PageProps) {
  const { q = "", filter: rawFilter } = await searchParams;
  const filter = connectFilter(rawFilter);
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
  } else if (filter === "yours") {
    if (memberOf.size > 0) {
      const { data } = await base()
        .in("id", [...memberOf])
        .order("member_count", { ascending: false })
        .limit(200);
      communities = (data ?? []) as Community[];
    }
  } else if (filter === "new") {
    const { data } = await base().order("created_at", { ascending: false }).limit(LIMIT);
    communities = (data ?? []) as Community[];
  } else {
    const { data } = await base()
      .eq("category", filter)
      .order("member_count", { ascending: false })
      .limit(LIMIT);
    communities = (data ?? []) as Community[];
  }

  const heading = query
    ? `Results for “${query}”`
    : filter === "yours"
      ? "Your communities"
      : filter === "new"
        ? "New communities"
        : "Discover";

  const chipHref = (f: ConnectFilter) => {
    const params = new URLSearchParams();
    if (f !== "yours") params.set("filter", f);
    if (query) params.set("q", query);
    const qs = params.toString();
    return qs ? `/connect?${qs}` : "/connect";
  };

  return (
    <div className="mx-auto flex w-full max-w-column flex-col gap-3">
      <header className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-reading text-h1 font-semibold">Connect</h1>
          {user && <CreateCommunityModal />}
        </div>
        <CommunitySearchBar initialQuery={query} filter={filter} />
        <nav aria-label="Filter communities" className="-mx-gutter overflow-x-auto px-gutter md:mx-0 md:px-0">
          <ul className="flex gap-2 pb-1">
            {CONNECT_FILTERS.map((f) => {
              const on = f === filter && !query;
              return (
                <li key={f}>
                  <Link
                    href={chipHref(f)}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "press tap-extend inline-flex h-9 shrink-0 items-center whitespace-nowrap rounded-pill border px-3.5 text-ui font-medium transition-colors duration-160 ease-out",
                      on
                        ? "border-ink bg-ink text-paper"
                        : "border-rule-strong bg-transparent text-ink hover:bg-sand",
                    )}
                  >
                    {CONNECT_FILTER_LABELS[f]}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </header>

      <section aria-labelledby="connect-heading" className="flex flex-col">
        <h2 id="connect-heading" className="mx-1 mb-1 text-label uppercase text-pencil">
          {heading}
        </h2>

        {communities.length === 0 ? (
          <p className="py-10 text-center text-ui text-pencil">
            {query ? (
              `No communities match “${query}”.`
            ) : filter === "yours" ? (
              <>
                You haven&apos;t joined a community yet.{" "}
                <Link href="/connect?filter=new" className="text-coral-ink hover:underline">
                  See what&apos;s new
                </Link>
              </>
            ) : filter === "new" ? (
              "No communities yet. Start the first one."
            ) : (
              `No ${CONNECT_FILTER_LABELS[filter].toLowerCase()} communities yet.`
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
      </section>
    </div>
  );
}
