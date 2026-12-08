import { Stack, router } from "expo-router";
import { useEffect } from "react";
import { draftStore } from "@/state/draft";
import { useTheme } from "@/theme/theme";

/** Everything behind sign-in. The root layout only shows this group at gate "app". */
export default function AppLayout() {
  const { colors, reduceMotion } = useTheme();
  // Switching account from the composer reloads the app as the other
  // account: open Write again with the draft.
  useEffect(() => {
    if (draftStore.takeReopen()) setTimeout(() => router.push("/write"), 0);
  }, []);
  return (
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
    </Stack>
  );
}
