import type { Api } from "./http";

/**
 * Follows, mutes and blocks through the server (api.md › Follow, block and
 * mute): PUT to start, DELETE to stop. The server runs the web's code, so
 * the rate limit, the new-follower notification and push, and block's
 * unfollow-both-ways all apply. All six are idempotent.
 */

const path = (targetId: string, what: "follow" | "block" | "mute") => `/api/users/${encodeURIComponent(targetId)}/${what}`;

export const follow = (api: Api, targetId: string) => api.put<{ following: boolean }>(path(targetId, "follow"));
export const unfollow = (api: Api, targetId: string) => api.del<{ following: boolean }>(path(targetId, "follow"));

/** Mute; `hours` for a timed mute (1 to 8760), otherwise until unmuted. */
export const mute = (api: Api, targetId: string, hours?: number) =>
  api.put<{ muted: boolean; mutedUntil: string | null }>(path(targetId, "mute"), hours ? { hours } : undefined);
export const unmute = (api: Api, targetId: string) => api.del<{ muted: boolean }>(path(targetId, "mute"));

/** Block (the server also unfollows both ways). */
export const block = (api: Api, targetId: string) => api.put<{ blocked: boolean }>(path(targetId, "block"));
export const unblock = (api: Api, targetId: string) => api.del<{ blocked: boolean }>(path(targetId, "block"));
