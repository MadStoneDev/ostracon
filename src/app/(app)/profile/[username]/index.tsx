import { Image } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { block, follow, mute, unblock, unfollow, unmute } from "@/api/people";
import { profileByUsername, profilePostIds, relationship, type PublicProfile, type Relationship } from "@/api/profiles";
import { storiesApi, type StoryListItem } from "@/api/stories";
import { IconBan, IconDots, IconFlag, IconMessage, IconRosetteDiscountCheckFilled, IconVolumeOff } from "@/components/icons";
import { PostList } from "@/components/PostList";
import { TopBar } from "@/components/TopBar";
import { useToast } from "@/components/toast";
import { ActionMenu, Avatar, Button, EmptyState, Icon, IconButton, Loading, Screen, Segmented, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { formatCount } from "@/lib/shared/format-count";
import { STORY_STATUS_LABELS, isStoryStatus } from "@/lib/shared/story-rules";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { FONTS, RADII, SPACE } from "@/theme/tokens";

type Tab = "posts" | "stories";

/** A profile: cover, avatar, name, bio, counts, follow, posts and stories. */
export default function Profile() {
  const c = useColors();
  const { username } = useLocalSearchParams<{ username: string }>();
  const { supabase, api, userId, privateProfile } = useSession();
  const toast = useToast();
  const [profile, setProfile] = useState<PublicProfile | null | undefined>(undefined);
  const [rel, setRel] = useState<Relationship | null>(null);
  const [tab, setTab] = useState<Tab>("posts");
  const [stories, setStories] = useState<StoryListItem[] | null>(null);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    profileByUsername(supabase, username).then(async (p) => {
      setProfile(p);
      if (p) setRel(await relationship(supabase, userId, p.id));
    });
  }, [supabase, username, userId]);

  useEffect(() => {
    if (tab !== "stories" || !profile || stories) return;
    storiesApi
      .byUser(api, profile.id)
      .then((r) => setStories(r.stories.filter((s) => privateProfile?.show_nsfw || !s.isNsfw)))
      .catch(() => setStories([]));
  }, [tab, profile, stories, api, privateProfile?.show_nsfw]);

  const fetchIds = useCallback((page: number) => (profile ? profilePostIds(supabase, profile.id, page) : Promise.resolve([])), [supabase, profile]);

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
  const name = profile.display_name?.trim() || `@${profile.username}`;

  async function toggleFollow() {
    if (!rel || !profile) return;
    haptics.selection();
    const next = !rel.following;
    setRel({ ...rel, following: next, followers: rel.followers + (next ? 1 : -1) });
    try {
      await (next ? follow(supabase, userId, profile.id) : unfollow(supabase, userId, profile.id));
    } catch {
      setRel(rel);
      toast("Couldn't update that. Try again.");
    }
  }

  async function toggleMute() {
    if (!rel || !profile) return;
    try {
      await (rel.muted ? unmute(supabase, userId, profile.id) : mute(supabase, userId, profile.id));
      setRel({ ...rel, muted: !rel.muted });
      toast(rel.muted ? `Unmuted @${profile.username}` : `Muted @${profile.username}. Their posts won't show in your feeds.`);
    } catch {
      toast("Couldn't update that. Try again.");
    }
  }

  function toggleBlock() {
    if (!rel || !profile) return;
    const p = profile;
    if (rel.blocked) {
      unblock(supabase, userId, p.id)
        .then(() => {
          setRel({ ...rel, blocked: false });
          toast(`Unblocked @${p.username}`);
        })
        .catch(() => toast("Couldn't update that. Try again."));
      return;
    }
    Alert.alert(`Block @${p.username}?`, "They won't be able to see your posts or message you, and you'll stop following each other.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Block",
        style: "destructive",
        onPress: () =>
          block(supabase, userId, p.id)
            .then(() => {
              setRel({ ...rel, blocked: true, following: false, followsYou: false });
              toast(`Blocked @${p.username}`);
            })
            .catch(() => toast("Couldn't update that. Try again.")),
      },
    ]);
  }

  const followLabel = rel?.following ? "Following" : rel?.followsYou ? "Follow back" : "Follow";

  const header = (
    <View>
      {profile.cover_url ? (
        <Image source={{ uri: profile.cover_url }} style={{ height: 120, backgroundColor: c.sand }} contentFit="cover" accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ height: 72, backgroundColor: c.sand }} />
      )}
      <View style={{ paddingHorizontal: SPACE.screen, gap: 10, marginTop: -32, paddingBottom: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
          <View style={{ borderWidth: 3, borderColor: c.paper, borderRadius: 999 }}>
            <Avatar uri={profile.avatar_url} name={profile.username} size={72} />
          </View>
          {self ? (
            <Button label="Edit on the website" kind="secondary" size="sm" onPress={() => router.push("/settings")} />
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
          {profile.is_verified ? <Icon icon={IconRosetteDiscountCheckFilled} size={20} tone="coral" /> : null}
        </View>
        <Txt variant="meta">
          @{profile.username}
          {rel?.followsYou && !self ? " · Follows you" : ""}
          {rel?.muted ? " · Muted" : ""}
          {rel?.blocked ? " · Blocked" : ""}
        </Txt>
        {profile.bio ? <Txt variant="bodySmall">{profile.bio}</Txt> : null}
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
        <Segmented
          options={[
            { value: "posts", label: "Posts" },
            { value: "stories", label: "Stories" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
    </View>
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
      ) : tab === "posts" ? (
        <PostList fetchIds={fetchIds} header={header} empty={{ title: self ? "You haven't posted yet" : "No posts yet" }} />
      ) : (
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
