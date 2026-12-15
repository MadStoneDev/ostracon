import { TappableImage } from "@/components/ImageViewer";
import { router, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { communityByName, communityPostIds, membership, moderators, type Community, type Membership } from "@/api/communities";
import { IconChevronLeft, IconFlag, IconSettings } from "@/components/icons";
import { JoinButton } from "@/components/JoinButton";
import { PostList, byPageNumber } from "@/components/PostList";
import { TopBar } from "@/components/TopBar";
import { Avatar, Button, EmptyState, Icon, Loading, PressScale, Screen, TabStrip, Txt } from "@/components/ui";
import { openWebsite } from "@/lib/open";
import {
  COMMUNITY_CATEGORY_LABELS,
  COMMUNITY_TEXT,
  isCommunityCategory,
  joinState,
  joinTypeLabel,
  memberCountLabel,
  moderatorRoleLabel,
  parseCommunityRules,
  type JoinState,
  canPostInCommunity,
} from "@ostracon/shared/community-rules";
import { useSession } from "@/state/accounts";
import { useCached } from "@/state/cache";
import { useColors } from "@/theme/theme";
import { FONTS, SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";
import { COMMUNITY_MOD_TEXT, canManageCommunity } from "@ostracon/shared/community-admin";

type Mods = Awaited<ReturnType<typeof moderators>>;

type Creator = { username: string; display_name: string | null } | null;

/** "March 2026" (the About tab's "Started in …"), as on the website. */
function monthYear(iso: string | null): string | null {
  return iso ? new Date(iso).toLocaleDateString("en-AU", { month: "long", year: "numeric" }) : null;
}

/** A small static chip (category, NSFW) beside the meta line. */
function Tag({ label, solid }: { label: string; solid?: boolean }) {
  const c = useColors();
  return (
    <View style={{ height: 24, paddingHorizontal: 10, borderRadius: 999, justifyContent: "center", backgroundColor: solid ? c.ink : c.sand }}>
      <Txt variant="small" style={{ fontSize: 12, color: solid ? c.paper : c.ink }}>
        {label}
      </Txt>
    </View>
  );
}

/**
 * A community (Community.dc.html), as on the website: banner with a back
 * button, avatar over it with Join on the right, then Posts (with "Post
 * to …"), Rules and About (started, moderators, report, and "Manage
 * community" for its owner, admins and moderators: ./manage.tsx).
 */
export default function CommunityPage() {
  const c = useColors();
  const { name } = useLocalSearchParams<{ name: string }>();
  const { supabase, userId, privateProfile, account } = useSession();
  // The community, your membership and its moderators: cached (F.20).
  const showNsfw = !!privateProfile?.show_nsfw;
  const head = useCached<{ community: Community | null; member: Membership; mods: Mods; creator?: Creator }>(
    userId,
    `community:${name}:${showNsfw ? "nsfw" : "sfw"}`,
    async () => {
      const x = await communityByName(supabase, name);
      // NSFW communities stay hidden without the website opt-in.
      const visible = x && (!x.is_nsfw || showNsfw) ? x : null;
      if (!visible) return { community: null, member: { status: "none", role: null }, mods: [] };
      const [m, md, cr] = await Promise.all([
        membership(supabase, visible.id, userId),
        moderators(supabase, visible.id),
        visible.created_by
          ? supabase.from("profiles").select("username, display_name").eq("id", visible.created_by).maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
      return { community: visible, member: m, mods: md, creator: (cr.data as Creator) ?? null };
    },
  );
  const community = head.data ? head.data.community : head.error ? null : undefined;
  const member = head.data?.member ?? { status: "none" as const, role: null };
  const mods = head.data?.mods ?? [];
  const setMember = (m: Membership) => head.mutate((h) => (h ? { ...h, member: m } : h));
  const [tab, setTab] = useState<"posts" | "rules" | "about">("posts");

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

  function onJoinChange(next: JoinState) {
    setMember(
      next === "joined"
        ? { status: "member", role: member.role }
        : next === "requested"
          ? { status: "requested", role: null }
          : { status: "none", role: null },
    );
  }

  const rules = parseCommunityRules(community.rules);
  const title = community.display_name ?? community.name;
  const isMember = member.status === "member";
  // Owners, admins and moderators run it from the app (F.28), as on the website.
  const isMod = canManageCommunity({ viewerId: userId, role: member.role, ownerId: community.created_by });
  // Moderators-only communities: only their moderators see "Post to…" (the server checks too).
  const canPost = canPostInCommunity({ member: isMember, role: member.role, postPermission: community.post_permission });
  const category = isCommunityCategory(community.category) ? community.category : null;
  const started = monthYear(community.created_at);
  const creator = head.data?.creator ?? null;
  // The creator first, then admins, then moderators (as on the website).
  const modList = [...mods].sort(
    (a, b) =>
      Number(b.profile!.id === community.created_by) - Number(a.profile!.id === community.created_by) ||
      Number(b.role === "admin") - Number(a.role === "admin"),
  );

  const header = (
    <View>
      {/* Banner: the cover (sand without one), with the back button on it. */}
      <View style={{ height: 120, backgroundColor: c.sand, overflow: "hidden" }}>
        {community.cover_url ? (
          <TappableImage uri={community.cover_url} label={`${title}'s cover`} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} />
        ) : null}
        <PressScale
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/connect"))}
          accessibilityRole="button"
          accessibilityLabel="Back to Connect"
          style={{ position: "absolute", top: 12, left: 12, width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.sheet, opacity: 0.92 }}
        >
          <Icon icon={IconChevronLeft} size={20} />
        </PressScale>
      </View>
      <View style={{ paddingHorizontal: SPACE.screen, marginTop: -32, gap: 10, paddingBottom: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 }}>
          <View style={{ borderRadius: 18, borderWidth: 4, borderColor: c.paper }}>
            <Avatar uri={community.avatar_url} name={title} size={64} square />
          </View>
          <JoinButton community={community} state={state} onChange={onJoinChange} size="md" />
        </View>
        <Txt variant="title" accessibilityRole="header">
          {title}
        </Txt>
        {community.description ? (
          <Txt variant="ui" tone="pencil">
            {community.description}
          </Txt>
        ) : null}
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
          <Txt variant="meta">
            {memberCountLabel(community.member_count)} · {joinTypeLabel(community.join_type)}
          </Txt>
          {category ? <Tag label={COMMUNITY_CATEGORY_LABELS[category]} /> : null}
          {community.is_nsfw ? <Tag label="NSFW" solid /> : null}
        </View>
      </View>
      <TabStrip
        options={[
          { value: "posts", label: "Posts" },
          { value: "rules", label: "Rules" },
          { value: "about", label: "About" },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === "posts" ? (
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 14 }}>
          {canPost ? (
            <Pressable
              onPress={() => router.push(`/write?community=${community.id}`)}
              accessibilityRole="button"
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                minHeight: 52,
                paddingHorizontal: 16,
                borderRadius: 16,
                borderWidth: 1,
                borderColor: c.rule,
                backgroundColor: pressed ? c.sand : c.sheet,
              })}
            >
              {/* Community.dc.html, as the website: who you're posting as. */}
              <Avatar uri={account.avatarUrl} name={account.username ?? ""} size={28} />
              <View style={{ flex: 1 }}>
                <Txt variant="ui" tone="pencil" numberOfLines={1}>
                  Post to {title}…
                </Txt>
                {account.username ? (
                  <Txt variant="meta" numberOfLines={1}>
                    Posting as @{account.username}
                  </Txt>
                ) : null}
              </View>
            </Pressable>
          ) : !isMember ? (
            <View style={{ paddingHorizontal: 16, paddingVertical: 12, borderRadius: 16, borderWidth: 1, borderColor: c.rule, backgroundColor: c.sheet }}>
              <Txt variant="ui" tone="pencil">
                {state === "request" || state === "requested" ? "Ask to join to post here." : "Join to post here."}
              </Txt>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const rulesTab = (
    <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 8, paddingBottom: 40 }}>
      {rules.length === 0 ? (
        <Txt variant="ui" tone="pencil" style={{ textAlign: "center", paddingVertical: 24 }}>
          {COMMUNITY_TEXT.noRules}{" "}
          <Txt variant="ui" tone="coral" accessibilityRole="link" onPress={() => void openWebsite("/terms-of-service")}>
            Read those
          </Txt>
        </Txt>
      ) : (
        rules.map((r, i) => (
          <View key={i} style={{ paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.rule }}>
            <Txt variant="ui">
              <Txt variant="uiStrong">
                {i + 1}. {r.title}
              </Txt>
              {r.description ? <Txt variant="ui" tone="pencil">{` ${r.description}`}</Txt> : null}
            </Txt>
          </View>
        ))
      )}
    </View>
  );

  const about = (
    <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 16, gap: 16, paddingBottom: 40 }}>
      {started || creator ? (
        <Txt variant="ui">
          Started{started ? ` in ${started}` : ""}
          {creator ? (
            <>
              {" by "}
              <Txt variant="uiStrong" accessibilityRole="link" onPress={() => router.push(`/profile/${creator.username}`)}>
                {personName(creator.display_name, creator.username)}
              </Txt>
            </>
          ) : null}
          .
        </Txt>
      ) : null}
      <View style={{ gap: 4 }}>
        <Txt variant="label" accessibilityRole="header">
          Moderators
        </Txt>
        {modList.length === 0 ? (
          <Txt variant="ui" tone="pencil">
            {COMMUNITY_TEXT.noModerators}
          </Txt>
        ) : (
          modList.map((m) => (
            <Pressable
              key={m.profile!.id}
              onPress={() => router.push(`/profile/${m.profile!.username}`)}
              accessibilityRole="link"
              style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
            >
              <Avatar uri={m.profile!.avatar_url} name={m.profile!.username} size={32} />
              <Txt variant="ui" numberOfLines={1} style={{ flex: 1 }}>
                {personName(m.profile!.display_name, m.profile!.username)}
              </Txt>
              <Txt variant="meta">{moderatorRoleLabel(m.role, m.profile!.id === community.created_by)}</Txt>
            </Pressable>
          ))
        )}
      </View>
      {isMod ? (
        <Button label={COMMUNITY_MOD_TEXT.manage} kind="secondary" icon={IconSettings} onPress={() => router.push(`/community/${community.name}/manage`)} />
      ) : null}
      <Pressable
        onPress={() => router.push({ pathname: "/report", params: { type: "community", targetId: community.id, label: title } })}
        accessibilityRole="button"
        style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: "flex-start" }}
      >
        <Icon icon={IconFlag} size={16} tone="coral" />
        <Txt variant="ui" tone="coral" style={{ fontFamily: FONTS.sansMedium }}>
          {COMMUNITY_TEXT.report}
        </Txt>
      </Pressable>
    </View>
  );

  return (
    <Screen>
      {tab === "posts" ? (
        <PostList
          cacheKey={communityId ? `community-posts:${communityId}` : null}
          fetchIds={fetchIds}
          header={header}
          empty={{ title: COMMUNITY_TEXT.noPostsTitle, body: COMMUNITY_TEXT.noPostsBody }}
        />
      ) : (
        <ScrollView>
          {header}
          {tab === "rules" ? rulesTab : about}
        </ScrollView>
      )}
    </Screen>
  );
}
