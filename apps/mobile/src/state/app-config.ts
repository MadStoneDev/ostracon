import * as SecureStore from "expo-secure-store";
import { useEffect, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { createApi } from "@/api/http";
import { DEFAULT_APP_CONFIG, readAppConfig, type AppConfig, type WebOnlySetting } from "@ostracon/shared/app-config";

/**
 * What the server says about this platform's app (GET /api/app/config,
 * F.37): the settings to open on the website, and whether NSFW posts show
 * here at all. Asked for at launch, whenever the app comes back to the front
 * and when Settings is pulled to refresh, so a change needs no build. The
 * last answer is kept for the next launch and while offline.
 */
const KEY = "ostracon.app-config";
const api = createApi(async () => null);
const listeners = new Set<() => void>();
let config: AppConfig = DEFAULT_APP_CONFIG;
let answered = false;

function set(next: AppConfig) {
  if (JSON.stringify(next) === JSON.stringify(config)) return;
  config = next;
  for (const l of listeners) l();
}

export async function refreshAppConfig(): Promise<void> {
  try {
    const next = readAppConfig(await api.get<unknown>("/api/app/config"));
    if (!next) return;
    answered = true;
    set(next);
    await SecureStore.setItemAsync(KEY, JSON.stringify(next));
  } catch {
    // Offline: the last answer stands.
  }
}

async function restore(): Promise<void> {
  try {
    const saved = readAppConfig(JSON.parse((await SecureStore.getItemAsync(KEY)) ?? "null"));
    if (saved && !answered) set(saved);
  } catch {
    // Nothing saved yet.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAppConfig(): AppConfig {
  return useSyncExternalStore(subscribe, () => config);
}

/** The setting is changed on the website for now (APP_WEB_ONLY_SETTINGS_IOS / _ANDROID). */
export function useWebOnly(setting: WebOnlySetting): boolean {
  return useAppConfig().webOnlySettings.includes(setting);
}

/** In the root layout: the saved answer at once, then the server's, and again on every return to the app. */
export function AppConfigLoader() {
  useEffect(() => {
    void restore();
    void refreshAppConfig();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void refreshAppConfig();
    });
    return () => sub.remove();
  }, []);
  return null;
}
