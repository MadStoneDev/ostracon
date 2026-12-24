/**
 * What Ostracon+ supporters get, and where to find each (Settings ›
 * Ostracon+). `feature` is the name GET /api/me/entitlements uses; the
 * server checks it wherever the perk does anything. Never shown to people
 * who aren't supporters while nothing is on sale. Import-free for
 * `node --test`.
 */

export type PlusPerk = {
  /** Null: the badge, which comes with support itself. */
  feature: "colours" | "pins" | "collections" | "stats" | "reader" | "schedule" | null;
  title: string;
  /** Where it is, in words. */
  where: string;
  /** The website's page for it (the app opens its own screen: destinationFor); null when it's on every post or chapter. */
  href: string | null;
};

export const PLUS_PERKS: readonly PlusPerk[] = [
  { feature: null, title: "Supporter badge", where: "Next to your name, everywhere.", href: null },
  { feature: "colours", title: "Profile colours", where: "Edit profile › Profile colour.", href: "/profile/edit#profile-colour" },
  { feature: "pins", title: "Pinned posts", where: "Your post’s menu › Pin to profile. Up to 3.", href: "/profile" },
  { feature: "collections", title: "Collections", where: "Your profile › Saved. Private to you.", href: "/profile/saved" },
  { feature: "stats", title: "Story stats", where: "Your profile › Story stats. Private to you.", href: "/profile/analytics" },
  { feature: "reader", title: "Reader themes and fonts", where: "The palette button at the top of any chapter.", href: null },
  { feature: "schedule", title: "Scheduled posts", where: "The clock when you write. See them under Drafts.", href: "/profile/drafts" },
];

/** The neutral line shown where Ostracon+ would be sold (nothing sells it yet). */
export const PLUS_COMING_SOON = "Ostracon+ is coming.";

export const MAX_PINNED_POSTS = 3;

export const PIN_COPY = {
  label: "Pinned",
  pin: "Pin to profile",
  unpin: "Unpin from profile",
  pinned: "Pinned to your profile",
  unpinned: "Unpinned",
  full: `You can pin up to ${MAX_PINNED_POSTS} posts. Unpin one first.`,
  notAllowed: "Only your own public posts can be pinned",
} as const;
