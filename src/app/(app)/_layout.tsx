import { Stack } from "expo-router";
import { useTheme } from "@/theme/theme";

/** Everything behind sign-in. The root layout only shows this group at gate "app". */
export default function AppLayout() {
  const { colors, reduceMotion } = useTheme();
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
    </Stack>
  );
}
