/**
 * What the server tells the native apps at launch and on refresh
 * (GET /api/app/config, F.37), so it can change without a new build: the
 * settings an app store review needs changed on the website instead, and
 * whether the apps show adult content at all (APP_NSFW).
 *
 * The server reads APP_WEB_ONLY_SETTINGS_IOS and
 * APP_WEB_ONLY_SETTINGS_ANDROID: comma-separated keys from
 * WEB_ONLY_SETTINGS, both empty by default (everything works in the app).
 * Import-free for `node --test`.
 */

/**
 * The settings that can be sent to the website, and the website's page for
 * each. Left out on purpose: deleting your account (Apple requires it in the
 * app) and what belongs to the phone itself (appearance, the PIN lock and
 * signed-in accounts).
 */
export const WEB_ONLY_SETTINGS = {
  /** Show NSFW posts. */
  nsfw: "/settings",
  /** Blur NSFW posts until tapped. */
  blur_nsfw: "/settings",
  /** Who can message me. */
  who_can_message: "/settings",
  /** Open content warnings automatically. */
  open_cws: "/settings",
  /** Photos and reactions for mutuals only. */
  private_profile: "/settings",
  /** Show posts I've reacted to. */
  show_reacted: "/settings",
  /** Blocked & muted tags. */
  tags: "/settings/content",
  muted_words: "/settings/muted-words",
  /** Blocked & muted people. */
  people: "/settings/people",
  /** Display name & profile. */
  profile: "/settings/profile",
  notifications: "/settings/notifications",
  appeals: "/appeal",
  /** Download my data. */
  download_data: "/settings",
} as const;

export type WebOnlySetting = keyof typeof WEB_ONLY_SETTINGS;

/** The line under a setting that's changed on the website. */
export const WEB_ONLY_LINE = "Change this on the website";

export function isWebOnlySetting(value: unknown): value is WebOnlySetting {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(WEB_ONLY_SETTINGS, value);
}

/** "nsfw, Tags" → ["nsfw", "tags"], with the keys nobody knows apart (typos). */
export function parseWebOnlySettings(value: string | null | undefined): { keys: WebOnlySetting[]; unknown: string[] } {
  const keys: WebOnlySetting[] = [];
  const unknown: string[] = [];
  for (const raw of (value ?? "").split(",")) {
    const key = raw.trim().toLowerCase();
    if (!key) continue;
    if (!isWebOnlySetting(key)) unknown.push(key);
    else if (!keys.includes(key)) keys.push(key);
  }
  return { keys, unknown };
}

export type AppConfig = {
  /** Settings to open on the website, for the platform that asked. */
  webOnlySettings: WebOnlySetting[];
  /** False while APP_NSFW is "off": the app leaves the NSFW switches out. */
  adultContent: boolean;
};

/** Before the first answer: everything works in the app. */
export const DEFAULT_APP_CONFIG: AppConfig = { webOnlySettings: [], adultContent: true };

/** The server's answer (or the app's saved copy of it); null when it isn't one. Keys this build doesn't know are dropped. */
export function readAppConfig(raw: unknown): AppConfig | null {
  if (!raw || typeof raw !== "object") return null;
  const { webOnlySettings, adultContent } = raw as { webOnlySettings?: unknown; adultContent?: unknown };
  if (!Array.isArray(webOnlySettings)) return null;
  return { webOnlySettings: webOnlySettings.filter(isWebOnlySetting), adultContent: adultContent !== false };
}
