import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { Avatar, Txt } from "@/components/ui";
import { memberCountLabel } from "@ostracon/shared/community-rules";
import { useColors } from "@/theme/theme";
import { SPACE } from "@/theme/tokens";

export function CommunityRow({
  community,
  right,
}: {
  community: { name: string; displayName: string | null; description: string | null; avatarUrl: string | null; memberCount: number | null; detail?: string };
  right?: React.ReactNode;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => router.push(`/community/${community.name}`)}
      accessibilityRole="link"
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: SPACE.screen, paddingVertical: 12, backgroundColor: pressed ? c.sand : "transparent" })}
    >
      <Avatar uri={community.avatarUrl} name={community.displayName ?? community.name} size={48} square />
      {/* Connect.dc.html: name, description, then "3.2k members · Open to join". */}
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="uiStrong" numberOfLines={1}>
          {community.displayName ?? community.name}
        </Txt>
        {community.description ? (
          <Txt variant="small" tone="pencil" numberOfLines={2}>
            {community.description}
          </Txt>
        ) : null}
        <Txt variant="meta" numberOfLines={1}>
          {[memberCountLabel(community.memberCount), community.detail].filter(Boolean).join(" · ")}
        </Txt>
      </View>
      {right}
    </Pressable>
  );
}
