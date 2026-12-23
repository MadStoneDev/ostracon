import { Image } from "expo-image";
import { TappableImage } from "@/components/ImageViewer";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, View, type ScrollViewInstance } from "react-native";
import { friendlyError } from "@/api/http";
import { block, follow, mute, unblock, unfollow, unmute } from "@/api/people";
import { profilePostIds, profileWithRelationship, type PublicProfile, type Relationship } from "@/api/profiles";
import { storiesApi, type StoryListItem } from "@/api/stories";
import { IconBan, IconBookmark, IconDots, IconFlag, IconPencil, IconPlus, IconVolume, IconVolume3 } from "@/components/icons";
import { SAVED_COPY } from "@ostracon/shared/saved";
import { startConversation } from "@/api/messages";
import { NameBadges } from "@/components/Badges";
import { BioText } from "@/components/BioText";
import { DraftsList } from "@/components/DraftsList";
import { PostList, byPageNumber, type IdPage } from "@/components/PostList";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { ActionMenu, Avatar, Button, EmptyState, ErrorNote, Icon, IconButton, Loading, Screen, TabStrip, Txt } from "@/components/ui";
import { CommunityRow } from "@/components/CommunityRow";
import { ProfilePhotos } from "@/components/ProfilePhotos";
import { photosApi } from "@/api/photos";
import { photoStripShown, type ProfilePhoto } from "@ostracon/shared/profile-photos";
import { userCommunities, type ProfileCommunity } from "@/api/communities";
import { haptics } from "@/lib/haptics";
import { formatCount } from "@ostracon/shared/format-count";
import { STORY_STATUS_LABELS, isStoryStatus } from "@ostracon/shared/story-rules";
import { PROFILE_TAB_LABELS, profileTabs, type ProfileTab, type ReactedPage } from "@ostracon/shared/profile-tabs";
import { BLOCK_CONFIRM, REACTED_EMPTY, REACTED_EMPTY_OTHER, blockedNotice, communitiesEmpty, muteToast, NEW_STORY_LABEL, postsEmpty, storiesEmpty } from "@ostracon/shared/profile-copy";
import { useSession } from "@/state/accounts";
import { useCached, useRevalidateOnFocus, useScrollMemory, viewCache } from "@/state/cache";
import { profileUpdates } from "@/state/profile-updates";
import { useColors, useTheme } from "@/theme/theme";
import { goToTab } from "@/lib/nav";
import { useTabPressedAgain } from "@/lib/tab-press";
import { FONTS, RADII, SPACE } from "@/theme/tokens";

/** Posts, Stories, Communities, Reacted (unless its owner hid it), and on your own profile Drafts (as on the web). */
type Tab = ProfileTab;

const PAGE = 20;

/** The tab last open on each profile (per account), for coming back to it. */
const lastTab = new Map<string, Tab>();

/**
 * A profile (PlusProfile.dc.html): banner, avatar, name, bio, counts,
 * follow, and tabs. Each tab keeps what it loaded while you switch (every
 * visited tab stays mounted, the others hidden), so switching back is
 * instant. Reloads when the screen comes back into view, and shows your
 * own edits as soon as they're saved (src/state/profile-updates.ts).
 */
export function ProfileScreen({ username, asTab }: { username: string; /** Your own profile, opened from the avatar in the bottom nav: no Back (F.37). */ asTab?: boolean }) {
  const c = useColors();
  const { reduceMotion } = useTheme();
  const { supabase, api, userId, privateProfile } = useSession();
  const toast = useToast();
  // The profile and your relationship to it: from the cache at once, and
  // again (quietly) whenever the screen comes back into view (F.20).
  const headKey = `profile:${username}`;
  const head = useCached<{ profile: PublicProfile | null; rel: Relationship | null }>(userId, headKey, () =>
    profileWithRelationship(supabase, username, userId),
  );
  useRevalidateOnFocus(userId, headKey, head.refresh, 0);
  const profile: PublicProfile | null | undefined = head.data ? head.data.profile : head.error ? null : undefined;
  const rel = head.data?.rel ?? null;
  const setRel = (r: Relationship) => head.mutate((h) => (h ? { ...h, rel: r } : h));
  // The tab you were on, when you come back to this profile.
  const [tab, setTab] = useState<Tab>(() => lastTab.get(`${userId}|${username}`) ?? "posts");
  const [visited, setVisited] = useState<Tab[]>(() => [tab]);
  const [menu, setMenu] = useState(false);
  const [messaging, setMessaging] = useState(false);
  const [focusCount, setFocusCount] = useState(0);
  const storiesRef = useRef<ScrollViewInstance>(null);
  const storiesScroll = useScrollMemory(userId, `profile:${username}:stories`, storiesRef);

  useFocusEffect(
    useCallback(() => {
      setFocusCount((n) => n + 1);
    }, []),
  );

  // Your own edits, the moment they're saved (in the cached copy too).
  useEffect(
    () =>
      profileUpdates.subscribe((saved) =>
        viewCache.update<{ profile: PublicProfile | null; rel: Relationship | null }>(userId, headKey, (h) =>
          h?.profile && h.profile.id === saved.id
            ? {
                ...h,
                profile: { ...h.profile, display_name: saved.displayName, bio: saved.bio, avatar_url: saved.avatarUrl, cover_url: saved.coverUrl },
              }
            : h,
        ),
      ),
    [userId, headKey],
  );

  function switchTab(t: Tab) {
    setTab(t);
    lastTab.set(`${userId}|${username}`, t);
    setVisited((v) => (v.includes(t) ? v : [...v, t]));
  }

  const profileId = profile?.id;
  const isSelf = !!profileId && profileId === userId;

  // Reacted: keyset pages from GET /api/me/reacted, or someone else's from
  // GET /api/users/:id/reacted (F.25: shown unless they turned it off).
  const fetchReacted = useCallback(
    async (cursor: string | null): Promise<IdPage> => {
      const q = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
      const path = isSelf || !profileId ? "/api/me/reacted" : `/api/users/${profileId}/reacted`;
      const r = await api.get<ReactedPage>(`${path}?limit=${PAGE}${q}`);
      return { ids: r.items.map((i) => i.postId), next: r.nextCursor };
    },
    [api, isSelf, profileId],
  );
  const reactedShownQ = useCached<boolean>(userId, profileId && !isSelf ? `reacted-shown:${profileId}` : null, async () => {
    const { data, error } = await supabase.rpc("reacted_posts_shown", { p_user_id: profileId });
    if (error) throw error;
    return data === true;
  });

  // Profile photos (F.25): the strip under the bio.
  const photosKey = profileId ? `profile-photos:${profileId}` : null;
  const photosQ = useCached<ProfilePhoto[]>(userId, photosKey, async () =>
    (isSelf ? await photosApi.mine(api) : await photosApi.of(api, profileId!)).photos,
  );

  const showNsfw = !!privateProfile?.show_nsfw;
  const storiesQ = useCached<StoryListItem[]>(
    userId,
    visited.includes("stories") && profileId ? `stories:${profileId}` : null,
    async () => (await storiesApi.byUser(api, profileId!)).stories,
  );
  const stories = storiesQ.data ? storiesQ.data.filter((s) => showNsfw || !s.isNsfw) : storiesQ.error ? [] : null;

  // Communities: what the server lets this viewer see (GET /api/users/:handle/communities).
  const communitiesQ = useCached<ProfileCommunity[]>(
    userId,
    visited.includes("communities") && profileId ? `profile-communities:${username}` : null,
    () => userCommunities(api, username),
  );
  const communities = communitiesQ.data ?? (communitiesQ.error ? [] : null);
  const communitiesRef = useRef<ScrollViewInstance>(null);
  const communitiesScroll = useScrollMemory(userId, `profile:${username}:communities`, communitiesRef);

  useRevalidateOnFocus(userId, visited.includes("stories") && profileId ? `stories:${profileId}` : null, storiesQ.refresh);
  useRevalidateOnFocus(userId, visited.includes("communities") && profileId ? `profile-communities:${username}` : null, communitiesQ.refresh);

  // Tapping the avatar again, on your profile: the list showing goes to its top.
  const [toTop, setToTop] = useState(0);
  useTabPressedAgain(asTab ? "me" : null, () => {
    if (tab === "stories") storiesRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
    else if (tab === "communities") communitiesRef.current?.scrollTo({ y: 0, animated: !reduceMotion });
    else setToTop((n) => n + 1);
  });
  const bar = asTab ? { title: "Profile" } : { back: true, title: `@${username}`, search: false };

  const fetchIds = useMemo(
    () => byPageNumber((page) => (profileId ? profilePostIds(supabase, profileId, page) : Promise.resolve([]))),
    [supabase, profileId],
  );

  if (profile === undefined) {
    return (
      <Screen>
        <TopBar {...bar} />
        <Loading />
      </Screen>
    );
  }
  if (!profile) {
    return (
      <Screen>
        <TopBar {...bar} />
        <EmptyState title="This profile isn't available" body="The account may have been deleted, or you can't see it." />
      </Screen>
    );
  }

  const self = profile.id === userId;
  const tabs = profileTabs(self, self || reactedShownQ.data === true);
  const name = profile.display_name?.trim() || `@${profile.username}`;

  async function toggleFollow() {
    if (!rel || !profile) return;
    haptics.selection();
    const next = !rel.following;
    setRel({ ...rel, following: next, followers: rel.followers + (next ? 1 : -1) });
    try {
      await (next ? follow(api, profile.id) : unfollow(api, profile.id));
    } catch (e) {
      setRel(rel);
      toast(friendlyError(e));
    }
  }

  async function toggleMute() {
    if (!rel || !profile) return;
    try {
      await (rel.muted ? unmute(api, profile.id) : mute(api, profile.id));
      setRel({ ...rel, muted: !rel.muted });
      toast(muteToast(profile.username, !rel.muted));
    } catch (e) {
      toast(friendlyError(e));
    }
  }

  function toggleBlock() {
    if (!rel || !profile) return;
    const p = profile;
    if (rel.blocked) {
      unblock(api, p.id)
        .then(() => {
          setRel({ ...rel, blocked: false });
          toast(`Unblocked @${p.username}`);
        })
        .catch((e) => toast(friendlyError(e)));
      return;
    }
    Alert.alert(BLOCK_CONFIRM.title(p.username), BLOCK_CONFIRM.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: BLOCK_CONFIRM.confirm,
        style: "destructive",
        onPress: () =>
          block(api, p.id)
            .then(() => {
              setRel({ ...rel, blocked: true, following: false, followsYou: false });
              toast(`Blocked @${p.username}`);
            })
            .catch((e) => toast(friendlyError(e))),
      },
    ]);
  }

  // Message: open the conversation (an existing one comes back), as the web does.
  async function message() {
    if (!profile || messaging) return;
    setMessaging(true);
    try {
      const id = await startConversation(api, userId, [profile.id], null);
      router.push(`/messages/${id}`);
    } catch (e) {
      toast(friendlyError(e));
    } finally {
      setMessaging(false);
    }
  }

  const followLabel = rel?.following ? "Following" : rel?.followsYou ? "Follow back" : "Follow";

  const header = (
    <View>
      {profile.cover_url ? (
        <TappableImage uri={profile.cover_url} label={`@${profile.username}'s banner`} style={{ height: 150, backgroundColor: c.sand }} />
      ) : (
        // Profile.dc.html: without a cover, a sand banner inset from the edges.
        <View style={{ height: 120, marginHorizontal: 12, marginTop: 4, borderRadius: 16, backgroundColor: c.sand }} />
      )}
      <View style={{ paddingHorizontal: SPACE.screen, gap: 10, marginTop: -40, paddingBottom: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          <View style={{ borderWidth: 4, borderColor: c.paper, borderRadius: 999 }}>
            {profile.avatar_url ? (
              <TappableImage
                uri={profile.avatar_url}
                label={`@${profile.username}'s picture`}
                style={{ width: 80, height: 80, borderRadius: 40, overflow: "hidden", backgroundColor: c.sand }}
              />
            ) : (
              <Avatar uri={null} name={profile.username} size={80} />
            )}
          </View>
          {self ? (
            <View style={{ borderWidth: 1, borderColor: c.ruleStrong, borderRadius: 999, backgroundColor: c.sheet }}>
              <IconButton icon={IconPencil} label="Edit profile" onPress={() => router.push("/settings/profile")} />
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Txt variant="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
            {name}
          </Txt>
          <NameBadges supporter={profile.supporter} verified={profile.is_verified} size={20} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <Txt variant="meta">@{profile.username}</Txt>
          {rel?.followsYou && !self && !rel.blocked ? <Tag label="Follows you" /> : null}
          {rel?.muted ? <Tag label="Muted" /> : null}
          {rel?.blocked ? <Tag label="Blocked" /> : null}
        </View>
        <BioText bio={profile.bio} />
        {rel ? (
          <View style={{ flexDirection: "row", gap: 18 }}>
            <Pressable onPress={() => router.push(`/profile/${profile.username}/followers?tab=followers`)} accessibilityRole="link" hitSlop={8}>
              <Txt variant="small">
                <Txt variant="uiStrong">{formatCount(rel.followers)}</Txt> {rel.followers === 1 ? "follower" : "followers"}
              </Txt>
            </Pressable>
            <Pressable onPress={() => router.push(`/profile/${profile.username}/followers?tab=following`)} accessibilityRole="link" hitSlop={8}>
              <Txt variant="small">
                <Txt variant="uiStrong">{formatCount(rel.followingCount)}</Txt> following
              </Txt>
            </Pressable>
          </View>
        ) : null}
        {/* Your own profile: Saved, as on the website (F.27). */}
        {self ? (
          <Pressable
            onPress={() => router.push("/saved")}
            accessibilityRole="link"
            hitSlop={8}
            style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", minHeight: 32 }}
          >
            <Icon icon={IconBookmark} size={16} tone="pencil" />
            <Txt variant="small" tone="pencil">
              {SAVED_COPY.link}
            </Txt>
          </Pressable>
        ) : null}
        {/* Profile.dc.html: Follow and Message side by side under the counts. */}
        {!self && rel && !rel.blocked ? (
          <View style={{ flexDirection: "row", gap: 8, paddingTop: 4 }}>
            <Button
              label={followLabel}
              kind={rel.following ? "secondary" : "primary"}
              onPress={toggleFollow}
              accessibilityLabel={`${followLabel} @${profile.username}`}
              style={{ flex: 1, backgroundColor: rel.following ? c.sheet : undefined }}
            />
            <Button label="Message" kind="secondary" loading={messaging} onPress={message} accessibilityLabel={`Message @${profile.username}`} style={{ flex: 1, backgroundColor: c.sheet }} />
          </View>
        ) : null}
      </View>
      {/* Visitors see nothing until there are photos (F.38). */}
      {!rel?.blocked && photoStripShown(self, photosQ.data?.length ?? 0) ? (
        <View style={{ paddingBottom: 14 }}>
          <ProfilePhotos
            api={api}
            photos={photosQ.data ?? []}
            onChange={(next) => photosQ.mutate(() => next)}
            own={self}
            ownerName={name}
          />
        </View>
      ) : null}
      {/* Profile.dc.html: underline tabs; they scroll sideways when there are five. */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1 }}>
        <TabStrip options={tabs.map((t) => ({ value: t, label: PROFILE_TAB_LABELS[t] }))} value={tab} onChange={switchTab} style={{ flexGrow: 1 }} />
      </ScrollView>
    </View>
  );

  const communitiesTab = (
    <ScrollView ref={communitiesRef} {...communitiesScroll} contentContainerStyle={{ paddingBottom: 40 }}>
      {header}
      {communities === null ? (
        <Loading />
      ) : communitiesQ.error && !communitiesQ.data ? (
        <ErrorNote message="Couldn't load their communities." onRetry={() => void communitiesQ.refresh()} />
      ) : communities.length === 0 ? (
        <EmptyState
          title={communitiesEmpty(self, profile.username).title}
          action={
            self ? <Button label={communitiesEmpty(true, profile.username).action!} kind="secondary" onPress={() => goToTab("/connect?tab=discover")} /> : undefined
          }
        />
      ) : (
        communities.map((cm) => (
          <View key={cm.id} style={{ borderTopWidth: 1, borderTopColor: c.rule }}>
            <CommunityRow
              community={{
                name: cm.name,
                displayName: cm.displayName,
                description: cm.description,
                avatarUrl: cm.avatarUrl,
                memberCount: cm.memberCount,
                detail: cm.role === "admin" ? "admin" : cm.role === "moderator" ? "moderator" : undefined,
              }}
            />
          </View>
        ))
      )}
    </ScrollView>
  );

  const storiesTab = (
    <ScrollView ref={storiesRef} {...storiesScroll} contentContainerStyle={{ paddingBottom: 40 }}>
      {header}
      {self ? (
        <View style={{ paddingHorizontal: SPACE.screen, paddingTop: 12, paddingBottom: 4 }}>
          <Button label={NEW_STORY_LABEL} icon={IconPlus} kind="secondary" size="sm" onPress={() => router.push("/story/new")} />
        </View>
      ) : null}
      {stories === null ? (
        <Loading />
      ) : stories.length === 0 ? (
        <EmptyState title={storiesEmpty(self, profile.username).title} />
      ) : (
        stories.map((s) => (
          <Pressable
            key={s.id}
            onPress={() => router.push(`/story/${s.id}`)}
            accessibilityRole="link"
            style={({ pressed }) => ({ flexDirection: "row", gap: 14, padding: SPACE.screen, backgroundColor: pressed ? c.sand : "transparent", borderTopWidth: 1, borderTopColor: c.rule })}
          >
            {s.coverUrl ? (
              <Image source={{ uri: s.coverUrl }} style={{ width: 56, height: 80, borderRadius: RADII.cover, backgroundColor: c.sand }} />
            ) : (
              <View style={{ width: 56, height: 80, borderRadius: RADII.cover, backgroundColor: c.sand }} />
            )}
            <View style={{ flex: 1, gap: 4 }}>
              <Txt style={{ fontFamily: FONTS.serifMedium, fontSize: 18 }}>{s.title}</Txt>
              <Txt variant="meta">
                {isStoryStatus(s.status) ? STORY_STATUS_LABELS[s.status] : s.status} · {s.chapterCount} {s.chapterCount === 1 ? "chapter" : "chapters"}
              </Txt>
              {s.blurb ? (
                <Txt variant="small" numberOfLines={2}>
                  {s.blurb}
                </Txt>
              ) : null}
            </View>
          </Pressable>
        ))
      )}
    </ScrollView>
  );

  return (
    <Screen>
      <TopBar {...bar} right={self ? undefined : <IconButton icon={IconDots} label="More options" onPress={() => setMenu(true)} />} />
      {rel?.blocked ? (
        <ScrollView>
          {header}
          <EmptyState {...blockedNotice(profile.username)} />
        </ScrollView>
      ) : (
        tabs
          .filter((t) => visited.includes(t))
          .map((t) => (
            <View key={t} style={{ flex: 1, display: t === tab ? "flex" : "none" }}>
              {t === "posts" ? (
                <PostList toTop={t === tab ? toTop : undefined} cacheKey={`profile-posts:${profile.id}`} fetchIds={fetchIds} header={header} empty={{
                    title: postsEmpty(self, profile.username).title,
                    action: self ? <Button label={postsEmpty(true, profile.username).action!} kind="secondary" onPress={() => router.push("/write")} /> : undefined,
                  }}
                />
              ) : t === "reacted" ? (
                <PostList toTop={t === tab ? toTop : undefined} cacheKey={self ? "me-reacted" : `reacted:${profile.id}`} fetchIds={fetchReacted} header={header} empty={
                    self
                      ? {
                          title: REACTED_EMPTY.title,
                          body: REACTED_EMPTY.body,
                          action: <Button label={REACTED_EMPTY.action!} kind="secondary" onPress={() => goToTab("/")} />,
                        }
                      : { title: REACTED_EMPTY_OTHER.title, body: REACTED_EMPTY_OTHER.body }
                  }
                />
              ) : t === "drafts" ? (
                <DraftsList toTop={t === tab ? toTop : undefined} header={header} reloadKey={focusCount} />
              ) : t === "communities" ? (
                communitiesTab
              ) : (
                storiesTab
              )}
            </View>
          ))
      )}
      <ActionMenu
        open={menu}
        onClose={() => setMenu(false)}
        title={`@${profile.username}`}
        items={[
          { label: rel?.muted ? `Unmute @${profile.username}` : `Mute @${profile.username}`, icon: rel?.muted ? IconVolume : IconVolume3, onPress: toggleMute },
          { label: rel?.blocked ? `Unblock @${profile.username}` : "Block", icon: IconBan, onPress: toggleBlock },
          {
            label: "Report",
            icon: IconFlag,
            onPress: () => router.push({ pathname: "/report", params: { type: "user", targetId: profile.id, label: `@${profile.username}` } }),
            destructive: true,
          },
        ]}
      />
    </Screen>
  );
}

/** A small sand label beside the handle ("Follows you", "Muted"), as the web's Chip. */
function Tag({ label }: { label: string }) {
  const c = useColors();
  return (
    <View style={{ height: 22, paddingHorizontal: 8, borderRadius: RADII.pill, backgroundColor: c.sand, justifyContent: "center" }}>
      <Txt variant="meta" style={{ fontSize: 11, color: c.ink }}>
        {label}
      </Txt>
    </View>
  );
}
