/**
 * profile_private.settings keys only the server may set (migration 018).
 * The database refuses a signed-in client that adds one of these to its
 * settings or changes its value (guard_profile_private(),
 * settings_key_is_server_only()); leaving a stored value as it is, or
 * dropping it, is fine. Everything else in settings is an ordinary
 * preference the user (web or app) writes directly.
 *
 * The NSFW opt-in, date of birth, moderation, billing and Ostracon+ state
 * live in their own columns and tables (profile_private.show_nsfw,
 * profile_private.date_of_birth, profiles.account_status, subscriptions,
 * profile_private.stripe_customer_id), each guarded on its own; these names
 * are reserved so a copy of any of them in settings can never be mistaken
 * for the real thing. Keep this list the same as the SQL one (a unit test
 * checks). Import-free for `node --test`.
 */

export const SERVER_ONLY_SETTING_KEYS = [
  // NSFW opt-in (profile_private.show_nsfw since migration 007)
  "allow_sensitive_content",
  "show_nsfw",
  "show_nsfw_changed_at",
  "nsfw",
  "app_nsfw",
  // Date of birth and age
  "date_of_birth",
  "dob",
  "birth_date",
  "birthday",
  "age",
  "age_verified",
  "is_adult",
  // Moderation and account state
  "account_status",
  "suspended_until",
  "is_suspended",
  "is_banned",
  "role",
  "is_admin",
  "is_staff",
  "is_moderator",
  // Billing and Ostracon+
  "stripe_customer_id",
  "subscription",
  "subscription_status",
  "subscription_tier",
  "billing",
  "plus",
  "ostracon_plus",
  "is_plus",
  "supporter",
  "is_supporter",
  "entitlements",
] as const;

/** Any key starting with one of these is server-only too. */
export const SERVER_ONLY_SETTING_PREFIXES = [
  "nsfw_",
  "age_",
  "moderation_",
  "billing_",
  "stripe_",
  "subscription_",
  "plus_",
  "supporter_",
] as const;

const KEYS: ReadonlySet<string> = new Set(SERVER_ONLY_SETTING_KEYS);

export function isServerOnlySettingKey(key: string): boolean {
  return KEYS.has(key) || SERVER_ONLY_SETTING_PREFIXES.some((p) => key.startsWith(p));
}

/** The settings without server-only keys: what a client should save. */
export function withoutServerOnlySettings<T extends Record<string, unknown>>(settings: T): Partial<T> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(settings)) {
    if (!isServerOnlySettingKey(k)) out[k] = v;
  }
  return out as Partial<T>;
}

/**
 * The server-only keys a client write would add or change (what the
 * database refuses), comparing values as JSON.
 */
export function refusedSettingKeys(
  next: Record<string, unknown> | null | undefined,
  stored: Record<string, unknown> | null | undefined,
): string[] {
  const before = stored ?? {};
  return Object.keys(next ?? {}).filter(
    (k) =>
      isServerOnlySettingKey(k) &&
      (!(k in before) || JSON.stringify(next![k]) !== JSON.stringify(before[k])),
  );
}
