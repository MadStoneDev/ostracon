/**
 * The account's settings (profile_private.settings), as the web reads and
 * writes them (apps/web/src/lib/settings.ts, apps/web/src/data/defaults/settings.ts).
 * The app never writes the server-only keys (NSFW opt-in, date of birth,
 * moderation, billing, Ostracon+: packages/shared/src/settings-server-only.ts,
 * refused by the database since migration 018). Pure.
 */
import { withoutServerOnlySettings } from "@ostracon/shared/settings-server-only";
import { isExplicitTag } from "./tags.ts";

export type AllowMessages = "everyone" | "followers" | "none";

export const PUSH_SWITCHES = [
  { key: "messages", label: "Messages and message requests" },
  { key: "replies", label: "Replies to my posts" },
  { key: "reactions", label: "Reactions to my posts" },
  { key: "follows", label: "New followers" },
  { key: "stories", label: "New chapters in stories I follow" },
] as const;

export type PushKey = (typeof PUSH_SWITCHES)[number]["key"];

export const WHO_CAN_MESSAGE: { value: AllowMessages; label: string }[] = [
  { value: "everyone", label: "Everyone" },
  { value: "followers", label: "People I follow" },
  { value: "none", label: "No one" },
];

export type AppSettings = {
  blur_sensitive_content: boolean;
  expand_content_warnings: boolean;
  make_profile_private: boolean;
  allow_messages: AllowMessages;
  content_tag_blocklist: string[];
  content_tag_mutelist: string[];
  push_notifications: Record<string, boolean>;
};

const DEFAULTS: AppSettings = {
  blur_sensitive_content: true,
  expand_content_warnings: false,
  make_profile_private: false,
  allow_messages: "followers",
  content_tag_blocklist: [],
  content_tag_mutelist: [],
  push_notifications: { mentions: true, replies: true, follows: true, reactions: true, messages: true, stories: true, priority_reports: true },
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
    allow_messages: allow === "everyone" || allow === "none" || allow === "followers" ? allow : DEFAULTS.allow_messages,
    content_tag_blocklist: strings(s.content_tag_blocklist),
    content_tag_mutelist: strings(s.content_tag_mutelist),
    push_notifications: Object.fromEntries(Object.keys({ ...DEFAULTS.push_notifications, ...push }).map((k) => [k, push[k] !== false])),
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

/** The NSFW row in the app: always read-only, pointing at the website. */
export function nsfwRow(showNsfw: boolean): { value: string; hint: string } {
  return {
    value: showNsfw ? "On" : "Off",
    hint: "Change this on the website. The app follows it.",
  };
}

/** Tags the app can show: explicit ones stay on the website. */
export function visibleTagList(tags: readonly string[]): { shown: string[]; hidden: number } {
  const shown = tags.filter((t) => !isExplicitTag({ tag: t }));
  return { shown, hidden: tags.length - shown.length };
}

export function tagError(tag: string, list: readonly string[]): string | null {
  const t = tag.trim().replace(/^#/, "").toLowerCase();
  if (!t) return "Type a tag.";
  if (t.length > 50) return "Tags are 50 characters at most.";
  if (isExplicitTag({ tag: t })) return "That tag can only be managed on the website.";
  if (list.includes(t)) return "That's already on the list.";
  return null;
}

export function normaliseTag(tag: string): string {
  return tag.trim().replace(/^#/, "").toLowerCase();
}
