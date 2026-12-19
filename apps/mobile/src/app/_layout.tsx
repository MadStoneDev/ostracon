import {
  Geist_400Regular,
  Geist_500Medium,
  Geist_600SemiBold,
} from "@expo-google-fonts/geist";
import {
  Newsreader_400Regular,
  Newsreader_400Regular_Italic,
  Newsreader_500Medium,
  Newsreader_600SemiBold,
} from "@expo-google-fonts/newsreader";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RefusalPrompt } from "@/components/RefusalPrompt";
import { ToastProvider } from "@/components/toast";
import { AppConfigLoader } from "@/state/app-config";
import { AccountsProvider, useAccounts } from "@/state/accounts";
import { DeviceReporter } from "@/push/DeviceReporter";
import { PushManager } from "@/push/PushManager";
import { UnreadProvider } from "@/state/unread";
import { ThemeProvider, useTheme } from "@/theme/theme";
import type { Gate } from "@/lib/gate";
import { GATED_SCREENS, SHARED_SCREENS, gateHref } from "@/lib/root-stack";

SplashScreen.preventAutoHideAsync().catch(() => {});
let splashHidden = false;

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Newsreader_400Regular,
    Newsreader_400Regular_Italic,
    Newsreader_500Medium,
    Newsreader_600SemiBold,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
  });
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <AccountsProvider>
          <UnreadProvider>
            <ToastProvider>
              <AppConfigLoader />
              <PushManager />
              <DeviceReporter />
              <Shell />
            </ToastProvider>
          </UnreadProvider>
        </AccountsProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Shell() {
  const { gate, current, prompt, settlePrompt } = useAccounts();
  const { colors, scheme, reduceMotion } = useTheme();
  // Keep the last settled gate while an account switch reloads, so the
  // navigator stays mounted.
  const [g, setSettled] = useState<Gate | null>(null);
  if (gate !== "loading" && gate !== g) setSettled(gate);

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.paper).catch(() => {});
  }, [colors.paper]);

  // The splash (night charcoal, the logo and "Ostracon": app.json) stays up
  // until the first screen has laid out, then goes at once.
  const firstScreenReady = () => {
    if (splashHidden) return;
    splashHidden = true;
    SplashScreen.hideAsync().catch(() => {});
  };

  // The two-step and Terms gate screens take over from a pending prompt
  // (the screens behind it are gone), so its requests give up.
  const gateScreen = g === "mfa" || g === "accept-terms" || g === "sign-in" || g === "lock";
  useEffect(() => {
    if (prompt && gateScreen) settlePrompt(false);
  }, [prompt, gateScreen, settlePrompt]);

  if (!g) return null;
  const home = gateHref(g);

  return (
    <View style={{ flex: 1 }} onLayout={firstScreenReady}>
      <StatusBar style={scheme === "night" ? "light" : "dark"} />
      <Stack
        key={current?.userId ?? "signed-out"}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
          animation: reduceMotion ? "fade" : "default",
        }}
      >
        {/* A guarded route (the launch URL "/" before sign-in) goes to the
            gate's own screen, never to "help" (src/lib/root-stack.ts). */}
        {GATED_SCREENS.map(({ gate, screen }) => (
          <Stack.Protected key={gate} guard={g === gate} redirectTo={home}>
            <Stack.Screen name={screen} options={gate === "lock" ? { animation: "fade" } : undefined} />
          </Stack.Protected>
        ))}
        {/* Appeals and Contact us: open at some gates (src/lib/root-stack.ts). */}
        {SHARED_SCREENS.map(({ screen, gates, modal }) => (
          <Stack.Protected key={screen} guard={gates.includes(g)} redirectTo={home}>
            <Stack.Screen name={screen} options={modal ? { presentation: "modal" } : undefined} />
          </Stack.Protected>
        ))}
        <Stack.Screen name="help" options={{ presentation: "modal" }} />
      </Stack>
      {gateScreen ? null : <RefusalPrompt />}
    </View>
  );
}
