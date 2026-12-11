import { useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { listCommunities, type Community } from "@/api/communities";
import { CommunityRow } from "@/components/CommunityRow";
import { IconCheck, IconChevronDown, IconSearch } from "@/components/icons";
import { JoinButton } from "@/components/JoinButton";
import { TopBar } from "@/components/TopBar";
import { Button, EmptyState, ErrorNote, Icon, Loading, PressScale, Row, Screen, Sheet, TabStrip, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { openWebsite } from "@/lib/open";
import {
  ALL_TOPICS_LABEL,
  COMMUNITY_CATEGORIES,
  COMMUNITY_CATEGORY_LABELS,
  COMMUNITY_TEXT,
  CONNECT_TABS,
  CONNECT_TAB_LABELS,
  connectHeading,
  connectTab,
  joinState,
  joinTypeLabel,
  topicLabel,
  type ConnectTab,
  type ConnectTopic,
  type JoinState,
} from "@ostracon/shared/community-rules";
import { useSession } from "@/state/accounts";
import { useCached, useRevalidateOnFocus, useScrollMemory } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";

type Listing = { communities: Community[]; joined: string[]; requested: string[] };

/**
 * Connect (Connect.dc.html): two tabs, Joined and Discover. Discover has one
 * filter, "All topics", that opens a sheet of the categories; its rows have
 * Join (or Request) buttons.
 */
export default function Connect() {
  const c = useColors();
  const { supabase, userId, privateProfile } = useSession();
  // ?tab=discover opens Discover (e.g. "Find one on Connect" on a profile).
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<ConnectTab>(connectTab(params.tab));
  useEffect(() => {
    if (params.tab) setTab(connectTab(params.tab));
  }, [params.tab]);
  const [topic, setTopic] = useState<ConnectTopic>(null);
  const [topicsOpen, setTopicsOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const showNsfw = !!privateProfile?.show_nsfw;
  // Each list from the cache at once, refreshed quietly (F.20).
  const key = `communities:${tab}:${tab === "discover" ? (topic ?? "all") : "-"}:${showNsfw ? "nsfw" : "sfw"}`;
  const q = useCached<Listing>(userId, key, async () => {
    const [list, members, requests] = await Promise.all([
      listCommunities(supabase, userId, tab, topic, showNsfw),
      tab === "discover" ? supabase.from("community_members").select("community_id").eq("user_id", userId) : Promise.resolve({ data: [] }),
      tab === "discover"
        ? supabase.from("community_join_requests").select("community_id").eq("user_id", userId).eq("status", "pending")
        : Promise.resolve({ data: [] }),
    ]);
    const ids = (rows: unknown) => ((rows ?? []) as { community_id: string }[]).map((r) => r.community_id);
    const communities = list.filter((x) => showNsfw || !x.is_nsfw);
    return {
      communities,
      joined: tab === "joined" ? communities.map((x) => x.id) : ids(members.data),
      requested: ids(requests.data),
    };
  });
  useRevalidateOnFocus(userId, key, q.refresh);
  const list = q.data?.communities ?? null;
  const error = q.error ? "Couldn't load communities." : null;
  const reload = () => void q.refresh().finally(() => setRefreshing(false));
  const listRef = useRef<FlatList<Community>>(null);
  const scroll = useScrollMemory(userId, key, listRef);

  // After Join / Leave / Request: the row's button follows (Connect.dc.html).
  function setState(id: string, next: JoinState) {
    q.mutate((d) =>
      d
        ? {
            ...d,
            joined: next === "joined" ? [...d.joined, id] : d.joined.filter((x) => x !== id),
            requested: next === "requested" ? [...d.requested, id] : d.requested.filter((x) => x !== id),
          }
        : d,
    );
  }

  return (
    <Screen edges={["top"]}>
      <TopBar title="Connect" divider={false} />
      {/* Connect.dc.html: a search field, then the tabs with the topic filter at their end (Discover). */}
      <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 4, gap: 14 }}>
        <Pressable
          onPress={() => router.push({ pathname: "/search", params: { tab: "communities" } })}
          accessibilityRole="search"
          accessibilityLabel="Search communities"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            height: 46,
            paddingHorizontal: 14,
            borderRadius: RADII.input,
            borderWidth: 1,
            borderColor: c.rule,
            backgroundColor: c.sheet,
          }}
        >
          <Icon icon={IconSearch} size={18} tone="pencil" />
          <Txt variant="ui" tone="pencil">
            Search communities
          </Txt>
        </Pressable>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: c.rule }}>
          <TabStrip
            options={CONNECT_TABS.map((t) => ({ value: t, label: CONNECT_TAB_LABELS[t] }))}
            value={tab}
            onChange={setTab}
            style={{ borderBottomWidth: 0, paddingHorizontal: 0 }}
          />
          {tab === "discover" ? (
            <PressScale
              onPress={() => setTopicsOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Topic: ${topicLabel(topic)}. Change topic`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                height: 36,
                marginBottom: 4,
                paddingHorizontal: 12,
                borderRadius: RADII.pill,
                borderWidth: 1,
                borderColor: topic ? c.ink : c.rule,
                backgroundColor: topic ? c.ink : c.sheet,
              }}
            >
              <Txt variant="small" style={{ fontFamily: FONTS.sansMedium, color: topic ? c.paper : c.ink }}>
                {topicLabel(topic)}
              </Txt>
              <Icon icon={IconChevronDown} size={16} color={topic ? c.paper : c.ink} />
            </PressScale>
          ) : null}
        </View>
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
          renderItem={({ item }) => {
            const state = joinState({
              member: !!q.data?.joined.includes(item.id),
              pendingRequest: !!q.data?.requested.includes(item.id),
              joinType: item.join_type,
            });
            return (
              <CommunityRow
                community={{
                  name: item.name,
                  displayName: item.display_name,
                  description: item.description,
                  avatarUrl: item.avatar_url,
                  memberCount: item.member_count,
                  detail: joinTypeLabel(item.join_type),
                }}
                right={<JoinButton community={item} state={state} onChange={(next) => setState(item.id, next)} />}
              />
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: 1, backgroundColor: c.rule, marginLeft: SPACE.screen + 56 }} />}
          ListHeaderComponent={
            !error ? (
              <Txt variant="label" accessibilityRole="header" style={{ paddingHorizontal: SPACE.screen, paddingTop: 14, paddingBottom: 4 }}>
                {connectHeading(tab, topic)}
              </Txt>
            ) : undefined
          }
          ListEmptyComponent={
            error ? (
              <ErrorNote message={error} onRetry={reload} />
            ) : tab === "joined" ? (
              <EmptyState
                title="You haven't joined a community yet"
                action={<Button label="Discover some" kind="secondary" size="sm" onPress={() => setTab("discover")} />}
              />
            ) : (
              <EmptyState title={topic ? `No ${COMMUNITY_CATEGORY_LABELS[topic].toLowerCase()} communities yet` : "No communities yet"} />
            )
          }
          ListFooterComponent={
            <View style={{ padding: SPACE.screen, alignItems: "center" }}>
              {/* Starting one is on the website (no create flow in the app). */}
              <Button label={COMMUNITY_TEXT.startCommunity} kind="ghost" size="sm" onPress={() => void openWebsite("/connect")} />
            </View>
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

      <Sheet open={topicsOpen} onClose={() => setTopicsOpen(false)} title="Topics">
        {[null, ...COMMUNITY_CATEGORIES].map((t) => (
          <Row
            key={t ?? "all"}
            label={t ? COMMUNITY_CATEGORY_LABELS[t] : ALL_TOPICS_LABEL}
            tone={t === topic ? "coral" : "ink"}
            right={t === topic ? <Icon icon={IconCheck} tone="coral" /> : undefined}
            onPress={() => {
              haptics.selection();
              setTopic(t);
              setTopicsOpen(false);
            }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}
