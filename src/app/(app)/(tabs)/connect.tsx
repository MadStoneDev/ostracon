import { useEffect, useState } from "react";
import { FlatList, RefreshControl, View } from "react-native";
import { listCommunities, type Community } from "@/api/communities";
import { CommunityRow } from "@/components/CommunityRow";
import { TopBar } from "@/components/TopBar";
import { Chip, ChipRow, EmptyState, ErrorNote, Loading, Screen, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { CONNECT_FILTERS, CONNECT_FILTER_LABELS, COMMUNITY_CATEGORY_LABELS, isCommunityCategory, joinTypeLabel, type ConnectFilter } from "@/lib/shared/community-rules";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

/** Connect: communities you're in, by category, and new ones. */
export default function Connect() {
  const c = useColors();
  const { supabase, userId, privateProfile } = useSession();
  const [filter, setFilter] = useState<ConnectFilter>("yours");
  const [list, setList] = useState<Community[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [nonce, setNonce] = useState(0);
  const showNsfw = !!privateProfile?.show_nsfw;

  useEffect(() => {
    let live = true;
    setError(null);
    listCommunities(supabase, userId, filter, showNsfw)
      .then((r) => live && setList(r.filter((x) => showNsfw || !x.is_nsfw)))
      .catch(() => live && setError("Couldn't load communities."))
      .finally(() => live && setRefreshing(false));
    return () => {
      live = false;
    };
  }, [supabase, userId, filter, showNsfw, nonce]);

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
              onPress={() => {
                haptics.selection();
                setList(null);
                setFilter(f);
              }}
            />
          ))}
        </ChipRow>
      </View>
      {list === null && !error ? (
        <Loading />
      ) : (
        <FlatList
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
              <ErrorNote message={error} onRetry={() => setNonce((n) => n + 1)} />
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
                setNonce((n) => n + 1);
              }}
              tintColor={c.pencil}
            />
          }
        />
      )}
    </Screen>
  );
}
