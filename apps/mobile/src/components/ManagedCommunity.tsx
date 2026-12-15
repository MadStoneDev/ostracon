import { useLocalSearchParams } from "expo-router";
import type { ReactNode } from "react";
import { communityByName, type Community } from "@/api/communities";
import { TopBar } from "@/components/TopBar";
import { EmptyState, ErrorNote, Loading, Screen } from "@/components/ui";
import { useSession } from "@/state/accounts";
import { useCached, viewCache, type Cached } from "@/state/cache";
import { canManageCommunity } from "@ostracon/shared/community-admin";

export type Managed = { community: Community; role: string | null; isOwner: boolean };

/**
 * The community a Manage screen is about, and your part in it. Cached per
 * community; the routes check again on every change.
 */
export function useManagedCommunity(): { name: string; head: Cached<Managed | null> } {
  const { name } = useLocalSearchParams<{ name: string }>();
  const { supabase, userId } = useSession();
  const head = useCached<Managed | null>(userId, `community-manage:${name}`, async () => {
    const community = await communityByName(supabase, name);
    if (!community) return null;
    const { data } = await supabase
      .from("community_members")
      .select("role")
      .eq("community_id", community.id)
      .eq("user_id", userId)
      .maybeSingle();
    const role = (data as { role: string | null } | null)?.role ?? null;
    if (!canManageCommunity({ viewerId: userId, role, ownerId: community.created_by })) return null;
    return { community, role, isOwner: community.created_by === userId };
  });
  return { name, head };
}

/** Loading, "not yours to manage" or the screen. */
export function ManagedScreen({
  title,
  head,
  children,
}: {
  title: string;
  head: Cached<Managed | null>;
  children: (m: Managed) => ReactNode;
}) {
  return (
    <Screen>
      <TopBar back title={title} search={false} notifications={false} />
      {head.data ? (
        children(head.data)
      ) : head.error ? (
        <ErrorNote message="Couldn't load this community." onRetry={() => head.refresh()} />
      ) : head.data === null ? (
        <EmptyState title="You can't manage this community" body="Only its owner, admins and moderators can." />
      ) : (
        <Loading />
      )}
    </Screen>
  );
}

/**
 * After a change: drop this community's cached screens and Connect's lists,
 * so they load fresh next time they're shown.
 */
export function forgetCommunity(userId: string, name: string) {
  for (const k of viewCache.keys(userId)) {
    if (k.startsWith(`community:${name}:`) || k.startsWith(`community-manage:${name}`) || k.startsWith("communities:")) viewCache.delete(userId, k);
  }
}
