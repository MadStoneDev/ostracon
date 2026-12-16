/**
 * How Ostracon describes itself (F.31): the landing page (src/app/page.tsx),
 * /info (src/app/info/page.tsx) and the store listing (docs/mobile/STORE.md)
 * say the same thing in the same words; src/lib/about.test.mjs checks
 * STORE.md against this. No "fragments", and no reaction names here
 * (F.32 replaces the reaction sets). Import-free for `node --test`.
 */

export const ABOUT_TAGLINE = "Put it down somewhere.";

/** The one-sentence description: an everyday update first, then a vent, then a serial. */
export const ABOUT_SUMMARY =
  "Ostracon is a quiet place to write what's on your mind: how your day went, a rant about nothing, the thing you can't say out loud, or a story told one post at a time.";

export const ABOUT_AGE = "Ostracon is for adults 21 and over.";

/** The three ways in: Post (labelled as the composer says it), Threads & stories, Your people. */
export const ABOUT_WAYS = [
  {
    label: "Post",
    title: "Say it, then let it go.",
    body: "Share an update or vent. Write under your username or flip a post to anonymous. Add a content warning when it's heavy. People can comment or react.",
  },
  {
    label: "Threads & stories",
    title: "Tell it in parts.",
    body: "String posts into a thread, or start a Story with a cover, chapters and a contents page. Readers follow it, pick up where they left off, and hear when the next chapter lands.",
  },
  {
    label: "Your people",
    title: "Find the ones who get it.",
    body: "Follow writers, join communities around what you're going through or what you love to write, and message each other. People you follow can message you without a request. Choose Everyone in Settings and anyone else's first message waits as a request you can accept or decline.",
  },
] as const;

/** Looked after: the short safety list (bold lead, then the rest). */
export const ABOUT_SAFETY: readonly (readonly [string, string])[] = [
  ["Adults only.", "Ostracon is for people 21 and over."],
  ["You choose who replies.", "Turn comments off on any post; block or mute anyone."],
  ["Warnings first.", "Content warnings and hidden NSFW keep heavy posts behind a tap."],
  ["Help is one tap away.", "If a post sounds like you're not safe, we show you who to call."],
];

/**
 * The example posts (illustrations, not real members): one everyday post,
 * one vent and one serial story.
 */
export const ABOUT_EXAMPLES = {
  everyday: {
    kind: "An everyday post",
    byline: "@saltandsignal · 2h",
    text: "Repotted the monstera that's been sulking since June. New leaf this morning. I'm choosing to take it personally.",
    meta: "3 comments",
  },
  vent: {
    kind: "A vent",
    byline: "Posted anonymously · 14m",
    text: "I said “I'm fine” eleven times today. I counted. Writing it here so at least one place knows the real number.",
    meta: "12 comments",
  },
  serial: {
    kind: "A serial story",
    byline: "Story · Chapter 4 of 9",
    title: "The Lighthouse Keeper's Second Daughter",
    meta: "214 following",
  },
} as const;

export const ABOUT_GETTING_STARTED = ["Create your account", "Set up your profile", "Write your first post"] as const;
