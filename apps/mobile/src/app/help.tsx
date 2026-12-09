import { Platform, ScrollView, View } from "react-native";
import { CrisisPanel } from "@/components/CrisisPanel";
import { IconX } from "@/components/icons";
import { IconButton, Screen, Txt } from "@/components/ui";
import { SPACE } from "@/theme/tokens";
import { closeScreen } from "@/lib/nav";
import { useSwipeDown } from "@/components/useSwipeDown";

/** "Need help now?": from Settings, the avatar menu and the sign-in-free stack. */
export default function Help() {
  // Android has no swipe-down for modal screens; iOS closes them natively.
  const swipe = useSwipeDown(closeScreen, Platform.OS === "android");
  return (
    <Screen edges={["top", "bottom"]}>
      <View
        {...swipe.panHandlers}
        style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 8 }}
      >
        <View style={{ width: 44 }} />
        <Txt variant="uiStrong" accessibilityRole="header">
          Need help now?
        </Txt>
        <IconButton icon={IconX} label="Close" onPress={() => closeScreen()} />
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
