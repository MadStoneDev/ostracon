import { useRef, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { listCommunities, type Community } from "@/api/communities";
import { CommunityRow } from "@/components/CommunityRow";
import { TopBar } from "@/components/TopBar";
import { Chip, ChipRow, EmptyState, ErrorNote, Loading, Screen, Txt } from "@/components/ui";
import { CONNECT_FILTERS, CONNECT_FILTER_LABELS, COMMUNITY_CATEGORY_LABELS, isCommunityCategory, joinTypeLabel, type ConnectFilter } from "@ostracon/shared/community-rules";
import { useSession } from "@/state/accounts";
import { useCached, useRevalidateOnFocus, useScrollMemory } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

/** Connect: communities you're in, by category, and new ones. */
export default function Connect() {
  const c = useColors();
  const { supabase, userId, privateProfile } = useSession();
  const [filter, setFilter] = useState<ConnectFilter>("yours");
  const [refreshing, setRefreshing] = useState(false);
  const showNsfw = !!privateProfile?.show_nsfw;
  // Each filter's list from the cache at once, refreshed quietly (F.20).
  const key = `communities:${filter}:${showNsfw ? "nsfw" : "sfw"}`;
  const q = useCached<Community[]>(userId, key, async () =>
    (await listCommunities(supabase, userId, filter, showNsfw)).filter((x) => showNsfw || !x.is_nsfw),
  );
  useRevalidateOnFocus(userId, key, q.refresh);
  const list = q.data ?? null;
  const error = q.error ? "Couldn't load communities." : null;
  const reload = () => void q.refresh().finally(() => setRefreshing(false));
  const listRef = useRef<FlatList<Community>>(null);
  const scroll = useScrollMemory(userId, key, listRef);

  return (
    <Screen edges={["top"]}>
      <TopBar title="Connect" />
      <View style={{ paddingVertical: 10 }}>
        <ChipRow>
          {CONNECT_FILTERS.map((f) => (
            <Chip
              key={f}
              label={CONNECT_FILTER_LABELS[f]}
              selected={filter === f}
              onPress={() => setFilter(f)}
            />
          ))}
        </ChipRow>
      </View>
      {list === null && !error ? (
        <Loading />
      ) : (
        <FlatList
          key={key}
          ref={listRef}
          {...scroll}
          data={list ?? []}
          keyExtractor={(x) => x.id}
          renderItem={({ item }) => (
            <CommunityRow
              community={{
                name: item.name,
                displayName: item.display_name,
                description: item.description,
                avatarUrl: item.avatar_url,
                memberCount: item.member_count,
                detail: [isCommunityCategory(item.category) ? COMMUNITY_CATEGORY_LABELS[item.category] : null, joinTypeLabel(item.join_type)].filter(Boolean).join(" · "),
              }}
            />
          )}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule, marginLeft: SPACE.screen + 56 }} />}
          ListEmptyComponent={
            error ? (
              <ErrorNote message={error} onRetry={reload} />
            ) : filter === "yours" ? (
              <EmptyState title="You haven't joined a community yet" body="Try Venting, Stories or Small wins above." />
            ) : (
              <EmptyState title="Nothing here yet" />
            )
          }
          ListFooterComponent={
            <Txt variant="meta" style={{ padding: SPACE.screen, textAlign: "center" }}>
              Starting a community is on the website.
            </Txt>
          }
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                reload();
              }}
              tintColor={c.pencil}
            />
          }
        />
      )}
    </Screen>
  );
}
