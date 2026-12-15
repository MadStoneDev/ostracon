import { router } from "expo-router";
import { View } from "react-native";
import { IconChevronLeft } from "@/components/icons";
import { IconButton, Txt } from "@/components/ui";
import { useColors } from "@/theme/theme";

/**
 * A back button and a title, for root screens outside the (app) group
 * (TopBar needs the app's drawer and unread count). Back goes to
 * `fallback` when there's nothing to go back to.
 */
export function PlainHeader({ title, fallback }: { title: string; fallback: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, height: 56, paddingHorizontal: 6, borderBottomWidth: 1, borderBottomColor: c.rule }}>
      <IconButton
        icon={IconChevronLeft}
        label="Back"
        onPress={() => (router.canGoBack() ? router.back() : router.replace(fallback as never))}
      />
      <Txt variant="uiStrong" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>
        {title}
      </Txt>
    </View>
  );
}
