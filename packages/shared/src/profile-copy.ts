/**
 * Wording the profile screens and the follower lists show, the same on the
 * web and in the app (Profile.dc.html, Followers.dc.html). Pure.
 */

/** Most people a followers or following list shows (newest first). */
export const FOLLOW_LIST_LIMIT = 500;

/** Under a list cut at FOLLOW_LIST_LIMIT. */
export const FOLLOW_LIST_LIMIT_NOTE = `Showing the ${FOLLOW_LIST_LIMIT} most recent.`;

/** An empty tab: a title, an optional line under it, an optional button label. */
export type EmptyCopy = { title: string; body?: string; action?: string };

export function postsEmpty(own: boolean, username: string): EmptyCopy {
  return own ? { title: "You haven't posted yet", action: "Start writing" } : { title: `@${username} hasn't posted yet` };
}

export function storiesEmpty(own: boolean, username: string): EmptyCopy {
  return own ? { title: "You haven't started a story yet" } : { title: `@${username} hasn't posted a story yet` };
}

/** The button above your own Stories tab. */
export const NEW_STORY_LABEL = "New story";

export function communitiesEmpty(own: boolean, username: string): EmptyCopy {
  return own
    ? { title: "You haven't joined a community yet", action: "Find one on Connect" }
    : { title: `@${username} isn't in any communities you can see` };
}

export const REACTED_EMPTY: EmptyCopy = {
  title: "Nothing yet",
  body: "Posts you react to show here, newest first. Others see this tab too unless you turn off \"Show posts I've reacted to\" in Settings › Privacy.",
  action: "Find some posts to react to",
};

/** Someone else's empty Reacted tab. */
export const REACTED_EMPTY_OTHER = {
  title: "Nothing yet",
  body: "Posts they react to show here, newest first.",
} as const;

export const DRAFTS_EMPTY: EmptyCopy = {
  title: "No drafts",
  body: "Tap “Save draft” while writing and it waits here, on the web and in the app. Only you can see your drafts.",
  action: "Start writing",
};

/** Above a list of drafts. */
export const DRAFTS_NOTE = "Only you can see your drafts.";

export const DELETE_DRAFT_CONFIRM = {
  title: "Delete this draft?",
  body: "It's gone from the web and the app. This can't be undone.",
  confirm: "Delete draft",
};

/** The empty followers / following list, for the owner or a visitor. */
export function followListEmpty(which: "followers" | "following", own: boolean, username: string): string {
  if (which === "followers") return own ? "No followers yet." : `No one follows @${username} yet.`;
  return own ? "You don't follow anyone yet." : `@${username} doesn't follow anyone yet.`;
}

/** The followers / following tab labels: "1,041 followers", "188 following". */
export function followTabLabel(which: "followers" | "following", shownCount: string, count: number): string {
  return which === "followers" ? `${shownCount} ${count === 1 ? "follower" : "followers"}` : `${shownCount} following`;
}

/** A row's second line: "@handle · bio" (Followers.dc.html). */
export function personSubtitle(username: string, bio: string | null | undefined): string {
  const b = (bio ?? "").trim();
  return b ? `@${username} · ${b}` : `@${username}`;
}

export function muteToast(username: string, nowMuted: boolean): string {
  return nowMuted ? `Muted @${username}. Their posts won't show in your feeds.` : `Unmuted @${username}`;
}

export const BLOCK_CONFIRM = {
  title: (username: string) => `Block @${username}?`,
  body: "You won't see each other's posts, and they can't message you. Follows between you are removed.",
  confirm: "Block",
};

/** Shown in place of the tabs on a profile you've blocked. */
export function blockedNotice(username: string): EmptyCopy {
  return { title: `You've blocked @${username}`, body: "Unblock them from the menu to see their posts." };
}
