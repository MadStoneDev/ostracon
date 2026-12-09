import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { createApi } from "@/api/http";
import { clientFor } from "@/api/supabase";
import { EAS_PROJECT_ID } from "@/config";
import { parseRegistered, registrationPlan, type PushPlatform } from "@/lib/push";
import { secureGet, secureSet } from "@/lib/secure-storage";

/**
 * Registers this device's Expo push token for every signed-in account
 * (POST /api/push/subscribe with platform ios/android, each with its own
 * access token), and removes it for accounts signed out. The server sends
 * each push with data.userId (the account it's for) and an Android
 * channelId from ANDROID_CHANNELS.
 */
const KEY = "ostracon.push.registered";
const ASKED_KEY = "ostracon.push.asked";

export const PLATFORM: PushPlatform = Platform.OS === "ios" ? "ios" : "android";

function apiFor(userId: string) {
  return createApi(async () => (await clientFor(userId).auth.getSession()).data.session?.access_token ?? null);
}

/** Ask for permission once, the first time someone reaches their feed. */
export async function askOnce(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if ((await secureGet(ASKED_KEY)) || !current.canAskAgain) return false;
  await secureSet(ASKED_KEY, "1");
  const r = await Notifications.requestPermissionsAsync();
  return r.granted;
}

async function deviceToken(): Promise<string | null> {
  if (!EAS_PROJECT_ID) return null;
  try {
    return (await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID })).data;
  } catch {
    // Simulators and devices without Play services have no token.
    return null;
  }
}

export async function syncRegistration(signedIn: string[]): Promise<void> {
  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted) return;
  const token = await deviceToken();
  if (!token) return;
  const previous = parseRegistered(await secureGet(KEY));
  const plan = registrationPlan(signedIn, previous, token);
  const done: string[] = [];
  await Promise.all([
    ...plan.register.map(async (userId) => {
      try {
        await apiFor(userId).post("/api/push/subscribe", { token, platform: PLATFORM });
        done.push(userId);
      } catch {
        // Offline, or refused (two-step, Terms): tried again next launch.
      }
    }),
    ...plan.unregister.map(({ token: t, userId }) => apiFor(userId).del("/api/push/subscribe", { token: t }).catch(() => {})),
  ]);
  await secureSet(KEY, JSON.stringify({ token, userIds: done }));
}

/** Before signing an account out: stop its pushes to this device. */
export async function unregisterAccount(userId: string): Promise<void> {
  const reg = parseRegistered(await secureGet(KEY));
  if (!reg.token || !reg.userIds.includes(userId)) return;
  try {
    await apiFor(userId).del("/api/push/subscribe", { token: reg.token });
  } catch {
    // Best effort: the server also drops tokens Expo says are gone.
  }
  await secureSet(KEY, JSON.stringify({ token: reg.token, userIds: reg.userIds.filter((u) => u !== userId) }));
}
