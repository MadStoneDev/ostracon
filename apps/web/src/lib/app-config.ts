import { parseWebOnlySettings, type AppConfig } from "@ostracon/shared/app-config";
import { appNsfwMode } from "./app-nsfw.ts";

type Env = Record<string, string | undefined>;

/**
 * What the apps are told at launch and on refresh (GET /api/app/config,
 * F.37), from APP_WEB_ONLY_SETTINGS_IOS, APP_WEB_ONLY_SETTINGS_ANDROID and
 * APP_NSFW. An unknown key is logged and left out. Anything that isn't one
 * of the two apps gets no web-only settings.
 */
export function appConfigFor(platform: string, env: Env = process.env): AppConfig {
  const name =
    platform === "ios" ? "APP_WEB_ONLY_SETTINGS_IOS" : platform === "android" ? "APP_WEB_ONLY_SETTINGS_ANDROID" : null;
  const { keys, unknown } = parseWebOnlySettings(name ? env[name] : "");
  if (unknown.length) console.warn(`[app-config] ${name} has keys that aren't settings: ${unknown.join(", ")}`);
  return { webOnlySettings: keys, adultContent: appNsfwMode(env.APP_NSFW) !== "off" };
}
