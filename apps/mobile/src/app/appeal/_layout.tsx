import { Stack } from "expo-router";
import { useColors } from "@/theme/theme";

/**
 * Appeals (F.28): open to suspended and banned accounts (the restricted
 * screen's "Appeal this decision") and in the app (Settings), as the
 * website's /appeal. Guarded in the root layout (src/lib/root-stack.ts).
 */
export default function AppealLayout() {
  const c = useColors();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper } }} />;
}
