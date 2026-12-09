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
import { SafeAreaProvider } from "react-native-safe-area-context";
import { RefusalPrompt } from "@/components/RefusalPrompt";
import { ToastProvider } from "@/components/toast";
import { AccountsProvider, useAccounts } from "@/state/accounts";
import { DeviceReporter } from "@/push/DeviceReporter";
import { PushManager } from "@/push/PushManager";
import { UnreadProvider } from "@/state/unread";
import { ThemeProvider, useTheme } from "@/theme/theme";
import type { Gate } from "@/lib/gate";

SplashScreen.preventAutoHideAsync().catch(() => {});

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

  useEffect(() => {
    if (g) SplashScreen.hideAsync().catch(() => {});
  }, [g]);

  // The two-step and Terms gate screens take over from a pending prompt
  // (the screens behind it are gone), so its requests give up.
  const gateScreen = g === "mfa" || g === "accept-terms" || g === "sign-in" || g === "lock";
  useEffect(() => {
    if (prompt && gateScreen) settlePrompt(false);
  }, [prompt, gateScreen, settlePrompt]);

  if (!g) return null;

  return (
    <>
      <StatusBar style={scheme === "night" ? "light" : "dark"} />
      <Stack
        key={current?.userId ?? "signed-out"}
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.paper },
          animation: reduceMotion ? "fade" : "default",
        }}
      >
        <Stack.Protected guard={g === "sign-in"}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        <Stack.Protected guard={g === "mfa"}>
          <Stack.Screen name="mfa" />
        </Stack.Protected>
        <Stack.Protected guard={g === "lock"}>
          <Stack.Screen name="lock" options={{ animation: "fade" }} />
        </Stack.Protected>
        <Stack.Protected guard={g === "setup"}>
          <Stack.Screen name="setup" />
        </Stack.Protected>
        <Stack.Protected guard={g === "age-restricted"}>
          <Stack.Screen name="age-restricted" />
        </Stack.Protected>
        <Stack.Protected guard={g === "restricted"}>
          <Stack.Screen name="restricted" />
        </Stack.Protected>
        <Stack.Protected guard={g === "accept-terms"}>
          <Stack.Screen name="accept-terms" />
        </Stack.Protected>
        <Stack.Protected guard={g === "app"}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Screen name="help" options={{ presentation: "modal" }} />
      </Stack>
      {gateScreen ? null : <RefusalPrompt />}
    </>
  );
}
