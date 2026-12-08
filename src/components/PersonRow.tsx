import { router } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { follow, unfollow } from "@/api/people";
import { useToast } from "@/components/toast";
import { Avatar, Button, Txt } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useSession } from "@/state/accounts";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

export type Person = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio?: string | null;
  iFollow?: boolean;
  followsMe?: boolean;
};

/** Followers / following / search: who, "Follows you", and Follow / Follow back / Following. */
export function PersonRow({ person, showFollow = true }: { person: Person; showFollow?: boolean }) {
  const c = useColors();
  const { supabase, userId } = useSession();
  const toast = useToast();
  const [following, setFollowing] = useState(!!person.iFollow);
  const self = person.id === userId;

  async function toggle() {
    haptics.selection();
    const next = !following;
    setFollowing(next);
    try {
      await (next ? follow(supabase, userId, person.id) : unfollow(supabase, userId, person.id));
    } catch {
      setFollowing(!next);
      toast("Couldn't update that. Try again.");
    }
  }

  const label = following ? "Following" : person.followsMe ? "Follow back" : "Follow";
  return (
    <Pressable
      onPress={() => router.push(`/profile/${person.username}`)}
      accessibilityRole="link"
      accessibilityLabel={`${person.displayName ?? person.username}, @${person.username}${person.followsMe ? ", follows you" : ""}`}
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
        <Txt variant="uiStrong" numberOfLines={1}>
          {person.displayName?.trim() || `@${person.username}`}
        </Txt>
        <Txt variant="meta" numberOfLines={1}>
          @{person.username}
          {person.followsMe && !self ? " · Follows you" : ""}
        </Txt>
        {person.bio ? (
          <Txt variant="small" numberOfLines={1}>
            {person.bio}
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
