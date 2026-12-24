import { router } from "expo-router";
import { bioPlainText } from "@ostracon/shared/bio";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { friendlyError } from "@/api/http";
import { follow, unfollow } from "@/api/people";
import { NameBadges } from "@/components/Badges";
import { useToast } from "@/components/toast";
import { Avatar, Button, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";
import { personName } from "@ostracon/shared/display-name";
import { personSubtitle } from "@ostracon/shared/profile-copy";

export type Person = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio?: string | null;
  iFollow?: boolean;
  followsMe?: boolean;
  supporter?: boolean;
  profileColour?: string | null;
  verified?: boolean;
};

/**
 * Followers / following / search: who, and Follow / Follow back / Following.
 * The second line is "Follows you" then the bio, or with `showHandle`
 * "@handle · bio" (Followers.dc.html).
 */
export function PersonRow({ person, showFollow = true, showHandle = false }: { person: Person; showFollow?: boolean; showHandle?: boolean }) {
  const c = useColors();
  const { api, userId } = useSession();
  const toast = useToast();
  const [following, setFollowing] = useState(!!person.iFollow);
  const self = person.id === userId;

  async function toggle() {
    haptics.selection();
    const next = !following;
    setFollowing(next);
    try {
      await (next ? follow(api, person.id) : unfollow(api, person.id));
    } catch (e) {
      setFollowing(!next);
      toast(friendlyError(e));
    }
  }

  const label = following ? "Following" : person.followsMe ? "Follow back" : "Follow";
  return (
    <Pressable
      onPress={() => router.push(`/profile/${person.username}`)}
      accessibilityRole="link"
      accessibilityLabel={`${personName(person.displayName, person.username)}${person.followsMe && !self ? ", follows you" : ""}`}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: SPACE.screen,
        paddingVertical: 12,
        backgroundColor: pressed ? c.sand : "transparent",
      })}
    >
      <Avatar uri={person.avatarUrl} name={person.username} size={44} />
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Txt variant="uiStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
            {personName(person.displayName, person.username)}
          </Txt>
          <NameBadges supporter={person.supporter} colour={person.profileColour} verified={person.verified} />
        </View>
        {showHandle ? (
          <Txt variant="small" tone="pencil" numberOfLines={1}>
            {personSubtitle(person.username, bioPlainText(person.bio ?? null))}
          </Txt>
        ) : null}
        {!showHandle && person.followsMe && !self ? (
          <Txt variant="meta" numberOfLines={1}>
            Follows you
          </Txt>
        ) : null}
        {!showHandle && person.bio ? (
          <Txt variant="small" numberOfLines={1}>
            {bioPlainText(person.bio)}
          </Txt>
        ) : null}
      </View>
      {showFollow && !self ? (
        <Button
          label={label}
          size="sm"
          kind={following ? "secondary" : "primary"}
          onPress={toggle}
          accessibilityLabel={following ? `Following @${person.username}. Tap to unfollow` : `${label} @${person.username}`}
        />
      ) : null}
    </Pressable>
  );
}
