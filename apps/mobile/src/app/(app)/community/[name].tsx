import { TappableImage } from "@/components/ImageViewer";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { communitiesApi, communityByName, communityPostIds, membership, moderators, type Community, type Membership } from "@/api/communities";
import { friendlyError } from "@/api/http";
import { IconDots, IconFlag, IconPencil } from "@/components/icons";
import { PostList, byPageNumber } from "@/components/PostList";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { ActionMenu, Avatar, Button, EmptyState, IconButton, Loading, Screen, Segmented, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { openWebsite } from "@/lib/open";
import { COMMUNITY_CATEGORY_LABELS, JOIN_STATE_LABELS, isCommunityCategory, joinState, memberCountLabel, parseCommunityRules } from "@ostracon/shared/community-rules";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";

type Mods = Awaited<ReturnType<typeof moderators>>;

/** A community: header, join, posts, and About (rules, moderators). */
export default function CommunityPage() {
  const c = useColors();
  const { name } = useLocalSearchParams<{ name: string }>();
  const { supabase, api, userId, privateProfile } = useSession();
  const toast = useToast();
  // The community, your membership and its moderators: cached (F.20).
  const showNsfw = !!privateProfile?.show_nsfw;
  const head = useCached<{ community: Community | null; member: Membership; mods: Mods }>(
    userId,
    `community:${name}:${showNsfw ? "nsfw" : "sfw"}`,
    async () => {
      const x = await communityByName(supabase, name);
      // NSFW communities stay hidden without the website opt-in.
      const visible = x && (!x.is_nsfw || showNsfw) ? x : null;
      if (!visible) return { community: null, member: { status: "none", role: null }, mods: [] };
      const [m, md] = await Promise.all([membership(supabase, visible.id, userId), moderators(supabase, visible.id)]);
      return { community: visible, member: m, mods: md };
    },
  );
  const community = head.data ? head.data.community : head.error ? null : undefined;
  const member = head.data?.member ?? { status: "none" as const, role: null };
  const mods = head.data?.mods ?? [];
  const setMember = (m: Membership) => head.mutate((h) => (h ? { ...h, member: m } : h));
  const [tab, setTab] = useState<"posts" | "about">("posts");
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);

  const communityId = community?.id;
  const fetchIds = useMemo(
    () => byPageNumber((page) => (communityId ? communityPostIds(supabase, communityId, page) : Promise.resolve([]))),
    [supabase, communityId],
  );

  if (community === undefined) {
    return (
      <Screen>
        <TopBar back search={false} />
        <Loading />
      </Screen>
    );
  }
  if (!community) {
    return (
      <Screen>
        <TopBar back search={false} />
        <EmptyState title="This community isn't available" />
      </Screen>
    );
  }

  const state = joinState({ member: member.status === "member", pendingRequest: member.status === "requested", joinType: community.join_type });

  async function toggleJoin() {
    if (!community) return;
    haptics.selection();
    setBusy(true);
    try {
      if (state === "joined" || state === "requested") {
        await communitiesApi.leave(api, community.name);
        setMember({ status: "none", role: null });
        toast(state === "joined" ? `Left ${community.display_name ?? community.name}` : "Request withdrawn");
      } else {
        const r = await communitiesApi.join(api, community.name);
        setMember({ status: r.status === "joined" ? "member" : "requested", role: null });
        toast(r.status === "joined" ? `Joined ${community.display_name ?? community.name}` : "Request sent. A moderator will look at it.");
      }
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setBusy(false);
    }
  }

  const rules = parseCommunityRules(community.rules);
  const title = community.display_name ?? community.name;
  const header = (
    <View>
      {community.cover_url ? (
        <TappableImage uri={community.cover_url} label={`${title}'s cover`} style={{ height: 110, backgroundColor: c.sand }} />
      ) : null}
      <View style={{ padding: SPACE.screen, gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar uri={community.avatar_url} name={title} size={56} square />
          <View style={{ flex: 1 }}>
            <Txt variant="title" accessibilityRole="header">
              {title}
            </Txt>
            <Txt variant="meta">
              {[memberCountLabel(community.member_count), isCommunityCategory(community.category) ? COMMUNITY_CATEGORY_LABELS[community.category] : null]
                .filter(Boolean)
                .join(" · ")}
            </Txt>
          </View>
        </View>
        {community.description ? <Txt variant="bodySmall">{community.description}</Txt> : null}
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          <Button label={JOIN_STATE_LABELS[state]} kind={state === "joined" || state === "requested" ? "secondary" : "primary"} loading={busy} onPress={toggleJoin} />
          {member.status === "member" ? (
            <Button label="Write here" kind="coral" icon={IconPencil} onPress={() => router.push(`/write?community=${community.id}`)} />
          ) : null}
        </View>
        <Segmented
          options={[
            { value: "posts", label: "Posts" },
            { value: "about", label: "About" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
    </View>
  );

  const about = (
    <View style={{ paddingHorizontal: SPACE.screen, gap: 14, paddingBottom: 40 }}>
      <Txt variant="label">Rules</Txt>
      {rules.length === 0 ? (
        <Txt variant="meta">No rules beyond Ostracon's.</Txt>
      ) : (
        rules.map((r, i) => (
          <View key={i} style={{ gap: 2 }}>
            <Txt variant="uiStrong">
              {i + 1}. {r.title}
            </Txt>
            {r.description ? <Txt variant="small">{r.description}</Txt> : null}
          </View>
        ))
      )}
      <Txt variant="label">Moderators</Txt>
      {mods.map((m) => (
        <View key={m.profile!.id} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Avatar uri={m.profile!.avatar_url} name={m.profile!.username} size={32} />
          <Txt variant="ui" onPress={() => router.push(`/profile/${m.profile!.username}`)}>
            {personName(m.profile!.display_name, m.profile!.username)}
          </Txt>
          <Txt variant="meta">{m.role === "admin" ? "Owner" : "Moderator"}</Txt>
        </View>
      ))}
      {member.role === "admin" || member.role === "moderator" ? (
        <Button label="Moderate on the website" kind="secondary" onPress={() => openWebsite(`/connect/${community.name}`)} />
      ) : null}
    </View>
  );

  return (
    <Screen>
      <TopBar back title={title} search={false} right={<IconButton icon={IconDots} label="More" onPress={() => setMenu(true)} />} />
      {tab === "posts" ? (
        <PostList cacheKey={communityId ? `community-posts:${communityId}` : null} fetchIds={fetchIds} header={header} empty={{ title: "No posts here yet", body: member.status === "member" ? "Be the first: tap Write here." : undefined }} />
      ) : (
        <ScrollView>
          {header}
          {about}
        </ScrollView>
      )}
      <ActionMenu
        open={menu}
        onClose={() => setMenu(false)}
        title={title}
        items={[
          {
            label: "Report community",
            icon: IconFlag,
            destructive: true,
            onPress: () => router.push({ pathname: "/report", params: { type: "community", targetId: community.id, label: title } }),
          },
        ]}
      />
    </Screen>
  );
}
