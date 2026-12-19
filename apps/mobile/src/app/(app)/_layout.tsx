import { Stack, router } from "expo-router";
import { useEffect } from "react";
import { View } from "react-native";
import { BottomNav } from "@/components/BottomNav";
import { DrawerProvider } from "@/components/Drawer";
import { ModerationNotices } from "@/components/ModerationNotices";
import { openPath } from "@/lib/open";
import { draftStore } from "@/state/draft";
import { pendingLink } from "@/state/links";
import { useTheme } from "@/theme/theme";

/**
 * Everything behind sign-in. The root layout only shows this group at gate
 * "app". The bottom nav sits under the stack, so every pushed screen keeps
 * it (F.37); screens here leave the bottom safe area to it, except the ones
 * in FULL_SCREENS (src/lib/shell.ts).
 */
export default function AppLayout() {
  const { colors, reduceMotion } = useTheme();
  // Switching account from the composer reloads the app as the other
  // account: open Write again with the draft.
  useEffect(() => {
    if (draftStore.takeReopen()) setTimeout(() => router.push("/write"), 0);
    // A push tapped while locked, at cold start, or for this account after a switch.
    const link = pendingLink.take();
    if (link) setTimeout(() => openPath(link), 0);
  }, []);
  return (
    <DrawerProvider>
    <View style={{ flex: 1, backgroundColor: colors.paper }}>
    <View style={{ flex: 1 }}>
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.paper },
        animation: reduceMotion ? "fade" : "default",
      }}
    >
      <Stack.Screen name="(tabs)" />
      <Stack.Screen name="add-account" options={{ presentation: "modal" }} />
      <Stack.Screen name="write" options={{ presentation: "modal" }} />
      <Stack.Screen name="report" options={{ presentation: "modal" }} />
      <Stack.Screen name="messages/new" options={{ presentation: "modal" }} />
      {/* First run: its own buttons leave it, not a swipe. */}
      <Stack.Screen name="welcome" options={{ gestureEnabled: false }} />
    </Stack>
    </View>
    <BottomNav />
    </View>
    {/* A moderator's warning or an age check, as the website's banners show (F.34). */}
    <ModerationNotices />
    </DrawerProvider>
  );
}

// The tabs sit under any screen opened first (a cold-start link to a post,
// the composer or a report), so Back and the modals' X have somewhere to go.
export const unstable_settings = { anchor: "(tabs)" };
