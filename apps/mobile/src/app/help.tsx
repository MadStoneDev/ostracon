import { router } from "expo-router";
import { ScrollView, View } from "react-native";
import { CrisisPanel } from "@/components/CrisisPanel";
import { IconX } from "@/components/icons";
import { IconButton, Screen, Txt } from "@/components/ui";
import { SPACE } from "@/theme/tokens";

/** "Need help now?": from Settings, the avatar menu and the sign-in-free stack. */
export default function Help() {
  return (
    <Screen edges={["top", "bottom"]}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 8 }}>
        <View style={{ width: 44 }} />
        <Txt variant="uiStrong" accessibilityRole="header">
          Need help now?
        </Txt>
        <IconButton icon={IconX} label="Close" onPress={() => router.back()} />
      </View>
      <ScrollView contentContainerStyle={{ padding: SPACE.screen, gap: 16 }}>
        <CrisisPanel context="help" />
        <Txt variant="meta">
          Ostracon isn't a crisis service. If you're worried about someone's post, use "Report" and choose "I'm worried
          about this person": staff look at those first.
        </Txt>
      </ScrollView>
    </Screen>
  );
}
