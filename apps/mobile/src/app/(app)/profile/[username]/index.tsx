import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { friendlyError } from "@/api/http";
import { block, follow, mute, unblock, unfollow, unmute } from "@/api/people";
import { profileByUsername, profilePostIds, relationship, type PublicProfile, type Relationship } from "@/api/profiles";
import { storiesApi, type StoryListItem } from "@/api/stories";
import { IconBan, IconDots, IconFlag, IconMessage, IconPencil, IconVolumeOff } from "@/components/icons";
import { NameBadges } from "@/components/Badges";
import { BioText } from "@/components/BioText";
import { DraftsList } from "@/components/DraftsList";
import { PostList } from "@/components/PostList";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { ActionMenu, Avatar, Button, EmptyState, IconButton, Loading, Screen, Segmented, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { formatCount } from "@ostracon/shared/format-count";
import { STORY_STATUS_LABELS, isStoryStatus } from "@ostracon/shared/story-rules";
import { PROFILE_TAB_LABELS, profileTabs, type ProfileTab, type ReactedPage } from "@ostracon/shared/profile-tabs";
import { useSession } from "@/state/accounts";
import { profileUpdates } from "@/state/profile-updates";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";

/** The app has no communities list on profiles yet: Posts, Stories, and your own Reacted and Drafts. */
type Tab = Exclude<ProfileTab, "communities">;

const PAGE = 20;

/**
 * A profile (PlusProfile.dc.html): banner, avatar, name, bio, counts,
 * follow, and tabs. Each tab keeps what it loaded while you switch (every
 * visited tab stays mounted, the others hidden), so switching back is
 * instant. Reloads when the screen comes back into view, and shows your
 * own edits as soon as they're saved (src/state/profile-updates.ts).
 */
export default function Profile() {
  const c = useColors();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { supabase, api, userId, privateProfile } = useSession();
  const toast = useToast();
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const [rel, setRel] = useState<Relationship | null>(null);
  const [tab, setTab] = useState<Tab>("posts");
  const [visited, setVisited] = useState<Tab[]>(["posts"]);
  const [stories, setStories] = useState<StoryListItem[] | null>(null);
  const [menu, setMenu] = useState(false);
  const [focusCount, setFocusCount] = useState(0);

  // Every time the screen comes into view: the profile as it is now.
  useFocusEffect(
    useCallback(() => {
      let live = true;
      profileByUsername(supabase, username)
        .then(async (p) => {
          if (!live) return;
          setProfile(p);
          if (p) {
            const r = await relationship(supabase, userId, p.id);
            if (live) setRel(r);
          }
        })
        .catch(() => setProfile((old) => (old === undefined ? null : old)));
      setFocusCount((n) => n + 1);
      return () => {
        live = false;
      };
    }, [supabase, username, userId]),
  );

  // Your own edits, the moment they're saved.
  useEffect(
    () =>
      profileUpdates.subscribe((saved) =>
        setProfile((p) =>
          p && p.id === saved.id
            ? { ...p, display_name: saved.displayName, bio: saved.bio, avatar_url: saved.avatarUrl, cover_url: saved.coverUrl }
            : p,
        ),
      ),
    [],
  );

  function switchTab(t: Tab) {
    setTab(t);
    setVisited((v) => (v.includes(t) ? v : [...v, t]));
  }

  // Reacted: keyset pages from GET /api/me/reacted, loaded in order.
  const reactedCursor = useRef<string | null>(null);
  const fetchReacted = useCallback(
    async (page: number) => {
      if (page === 0) reactedCursor.current = null;
      else if (!reactedCursor.current) return [];
      const q = reactedCursor.current ? `&cursor=${encodeURIComponent(reactedCursor.current)}` : "";
      const r = await api.get<ReactedPage>(`/api/me/reacted?limit=${PAGE}${q}`);
      reactedCursor.current = r.nextCursor;
      return r.items.map((i) => i.postId);
    },
    [api],
  );

  useEffect(() => {
    if (!visited.includes("stories") || !profile || stories) return;
    storiesApi
      .byUser(api, profile.id)
      .then((r) => setStories(r.stories.filter((s) => privateProfile?.show_nsfw || !s.isNsfw)))
      .catch(() => setStories([]));
  }, [visited, profile, stories, api, privateProfile?.show_nsfw]);

  const profileId = profile?.id;
  const fetchIds = useCallback((page: number) => (profileId ? profilePostIds(supabase, profileId, page) : Promise.resolve([])), [supabase, profileId]);

  if (profile === undefined) {
    return (
      <Screen>
        <TopBar back search={false} />
        <Loading />
      </Screen>
    );
  }
  if (!profile) {
    return (
      <Screen>
        <TopBar back search={false} />
        <EmptyState title="This profile isn't available" body="The account may have been deleted, or you can't see it." />
      </Screen>
    );
  }

  const self = profile.id === userId;
  const tabs = profileTabs(self).filter((t): t is Tab => t !== "communities");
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
      toast(rel.muted ? `Unmuted @${profile.username}` : `Muted @${profile.username}. Their posts won't show in your feeds.`);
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
    Alert.alert(`Block @${p.username}?`, "They won't be able to see your posts or message you, and you'll stop following each other.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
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

  const followLabel = rel?.following ? "Following" : rel?.followsYou ? "Follow back" : "Follow";

  const header = (
    <View>
      {profile.cover_url ? (
        <Image
          source={{ uri: profile.cover_url }}
          style={{ height: 150, backgroundColor: c.sand }}
          contentFit="cover"
          transition={160}
          accessibilityIgnoresInvertColors
          accessibilityLabel={`@${profile.username}'s banner`}
        />
      ) : (
        <View style={{ height: 72, backgroundColor: c.sand }} />
      )}
      <View style={{ paddingHorizontal: SPACE.screen, gap: 10, marginTop: -40, paddingBottom: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          <View style={{ borderWidth: 4, borderColor: c.paper, borderRadius: 999 }}>
            <Avatar uri={profile.avatar_url} name={profile.username} size={80} />
          </View>
          {self ? (
            <View style={{ borderWidth: 1, borderColor: c.ruleStrong, borderRadius: 999, backgroundColor: c.sheet }}>
              <IconButton icon={IconPencil} label="Edit profile" onPress={() => router.push("/settings/profile")} />
            </View>
          ) : rel && !rel.blocked ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <IconButton icon={IconMessage} label={`Message @${profile.username}`} onPress={() => router.push(`/messages/new?to=${profile.username}`)} />
              <Button label={followLabel} kind={rel.following ? "secondary" : "primary"} size="sm" onPress={toggleFollow} />
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Txt variant="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
            {name}
          </Txt>
          <NameBadges supporter={profile.supporter} verified={profile.is_verified} size={20} />
        </View>
        <Txt variant="meta">
          @{profile.username}
          {rel?.followsYou && !self ? " · Follows you" : ""}
          {rel?.muted ? " · Muted" : ""}
          {rel?.blocked ? " · Blocked" : ""}
        </Txt>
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
        <Segmented options={tabs.map((t) => ({ value: t, label: PROFILE_TAB_LABELS[t] }))} value={tab} onChange={switchTab} />
      </View>
    </View>
  );

  const storiesTab = (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
      {header}
      {stories === null ? (
        <Loading />
      ) : stories.length === 0 ? (
        <EmptyState title="No stories yet" />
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
      <TopBar
        back
        title={`@${profile.username}`}
        search={false}
        right={self ? undefined : <IconButton icon={IconDots} label="More" onPress={() => setMenu(true)} />}
      />
      {rel?.blocked ? (
        <ScrollView>
          {header}
          <EmptyState title={`You've blocked @${profile.username}`} body="Unblock them from the menu to see their posts." />
        </ScrollView>
      ) : (
        tabs
          .filter((t) => visited.includes(t))
          .map((t) => (
            <View key={t} style={{ flex: 1, display: t === tab ? "flex" : "none" }}>
              {t === "posts" ? (
                <PostList fetchIds={fetchIds} header={header} empty={{ title: self ? "You haven't posted yet" : "No posts yet" }} />
              ) : t === "reacted" ? (
                <PostList fetchIds={fetchReacted} header={header} empty={{ title: "Nothing yet", body: "Posts you react to show here, newest first. Only you can see this." }} />
              ) : t === "drafts" ? (
                <DraftsList header={header} reloadKey={focusCount} />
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
          { label: rel?.muted ? `Unmute @${profile.username}` : `Mute @${profile.username}`, icon: IconVolumeOff, onPress: toggleMute },
          { label: rel?.blocked ? `Unblock @${profile.username}` : `Block @${profile.username}`, icon: IconBan, onPress: toggleBlock, destructive: !rel?.blocked },
          {
            label: `Report @${profile.username}`,
            icon: IconFlag,
            onPress: () => router.push({ pathname: "/report", params: { type: "user", targetId: profile.id, label: `@${profile.username}` } }),
            destructive: true,
          },
        ]}
      />
    </Screen>
  );
}
