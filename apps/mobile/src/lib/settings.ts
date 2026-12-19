/**
 * The account's settings (profile_private.settings), as the web reads and
 * writes them (apps/web/src/lib/settings.ts, apps/web/src/data/defaults/settings.ts).
 * The app never writes the server-only keys (NSFW opt-in, date of birth,
 * moderation, billing, Ostracon+: packages/shared/src/settings-server-only.ts,
 * refused by the database since migration 018). Pure.
 */
import { withoutServerOnlySettings } from "@ostracon/shared/settings-server-only";
import { type AllowMessages, type EmailDigest } from "@ostracon/shared/account-copy";
import { addTagError, tagSlug } from "@ostracon/shared/tag-filters";
import { isExplicitTag } from "./tags.ts";

export type { AllowMessages, EmailDigest };
export { PUSH_SWITCHES, WHO_CAN_MESSAGE, type PushKey } from "@ostracon/shared/account-copy";

export type AppSettings = {
  blur_sensitive_content: boolean;
  expand_content_warnings: boolean;
  make_profile_private: boolean;
  /** Others see your Reacted tab (on unless set to false; migration 024 reads it). */
  show_reacted_posts: boolean;
  allow_messages: AllowMessages;
  content_tag_blocklist: string[];
  content_tag_mutelist: string[];
  push_notifications: Record<string, boolean>;
  email_digest_frequency: EmailDigest;
};

const DEFAULTS: AppSettings = {
  blur_sensitive_content: true,
  expand_content_warnings: false,
  make_profile_private: false,
  show_reacted_posts: true,
  allow_messages: "followers",
  content_tag_blocklist: [],
  content_tag_mutelist: [],
  push_notifications: { mentions: true, replies: true, follows: true, reactions: true, messages: true, stories: true, priority_reports: true },
  email_digest_frequency: "never",
};

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Stored settings with the web's defaults filled in. */
export function readSettings(stored: Record<string, unknown> | null | undefined): AppSettings {
  const s = stored ?? {};
  const allow = s.allow_messages;
  const push = s.push_notifications && typeof s.push_notifications === "object" ? (s.push_notifications as Record<string, unknown>) : {};
  return {
    blur_sensitive_content: s.blur_sensitive_content !== false,
    expand_content_warnings: s.expand_content_warnings === true,
    make_profile_private: s.make_profile_private === true,
    show_reacted_posts: s.show_reacted_posts !== false,
    allow_messages: allow === "everyone" || allow === "none" || allow === "followers" ? allow : DEFAULTS.allow_messages,
    content_tag_blocklist: strings(s.content_tag_blocklist),
    content_tag_mutelist: strings(s.content_tag_mutelist),
    push_notifications: Object.fromEntries(Object.keys({ ...DEFAULTS.push_notifications, ...push }).map((k) => [k, push[k] !== false])),
    email_digest_frequency:
      s.email_digest_frequency === "daily" || s.email_digest_frequency === "weekly" ? s.email_digest_frequency : "never",
  };
}

/**
 * The whole settings object to save after a change: everything already
 * stored (other keys the web keeps, like email settings and _version) plus
 * the patch, without the server-only keys (the web strips them the same way).
 */
export function settingsToSave(stored: Record<string, unknown> | null | undefined, patch: Partial<AppSettings>): Record<string, unknown> {
  return withoutServerOnlySettings({ ...(stored ?? {}), ...patch } as Record<string, unknown>);
}

/**
 * How Settings shows "Show NSFW posts" (F.37): a switch, as on the website;
 * opening the website when the server says so (src/state/app-config.ts);
 * asking for the date of birth first when there isn't one; or not at all
 * while the apps show no NSFW posts (APP_NSFW=off). Turning it off never
 * needs a date of birth.
 */
export function nsfwControl(o: { adultContent: boolean; webOnly: boolean; showNsfw: boolean; dateOfBirth: string | null | undefined }): "hidden" | "website" | "needs-dob" | "switch" {
  if (!o.adultContent) return "hidden";
  if (o.webOnly) return "website";
  return o.showNsfw || o.dateOfBirth ? "switch" : "needs-dob";
}

/**
 * The filtered tags as the app lists them (F.34): every one can be changed
 * or removed here, but an explicit tag (a blocked term, or an adult
 * category's tag in `adultSlugs`) is `hidden`: it shows as "Hidden tag"
 * until tapped, so its term never appears unasked. Filtering a tag never
 * needs the adult-content setting.
 */
export function filteredTagEntries(
  slugs: readonly string[],
  adultSlugs: ReadonlySet<string> = new Set(),
): { slug: string; hidden: boolean }[] {
  return slugs.map((slug) => ({ slug, hidden: adultSlugs.has(slug) || isExplicitTag({ tag: slug }) }));
}

export const HIDDEN_TAG = {
  label: "Hidden tag",
  show: "Tap to show",
  hide: "Tap to hide",
  hint: "Shows the tag",
} as const;

/** Why a typed tag can't be added, or null. Explicit tags can be filtered too. */
export function tagError(tag: string, blocklist: readonly string[], mutelist: readonly string[] = []): string | null {
  return addTagError(tag, blocklist, mutelist);
}

export function normaliseTag(tag: string): string {
  return tagSlug(tag);
}
