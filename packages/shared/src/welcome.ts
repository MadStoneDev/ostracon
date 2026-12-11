/**
 * First run (Welcome.dc.html, migration 023): after profile setup a new
 * account sees a few active communities to join and a few active people to
 * follow, once. GET /api/welcome gives the suggestions; POST /api/welcome
 * records that it was shown. Pure.
 */
import { formatCount } from "./format-count.ts";

export const WELCOME_SUGGESTIONS = 3;

export type WelcomeCommunity = {
  id: string;
  name: string;
  displayName: string;
  avatarUrl: string | null;
  memberCount: number;
  /** "open" or "approval_required" (paid communities are never suggested). */
  joinType: string;
  isNsfw: boolean;
  recentPosts: number;
};

export type WelcomePerson = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  recentPosts: number;
};

export type WelcomeData = {
  /** The name to greet: display name, else @handle. */
  name: string;
  communities: WelcomeCommunity[];
  people: WelcomePerson[];
};

export const WELCOME_INTRO =
  "Join a few communities and follow a few people so your feed isn't empty. You can change all of it later.";
export const WELCOME_SKIP = "Skip for now";
export const WELCOME_COMMUNITIES_LABEL = "Communities";
export const WELCOME_PEOPLE_LABEL = "Active this week";
export const WELCOME_EMPTY = "Nothing to suggest yet. Discover has the latest posts from everyone.";

export function welcomeTitle(name: string): string {
  const n = name.trim();
  return n ? `Welcome, ${n}.` : "Welcome.";
}

/** The main button: the feed once something's picked, else Discover. */
export function welcomeDoneLabel(picked: number): string {
  return picked > 0 ? "Go to your feed" : "Go to Discover";
}

/** "3.2k members" (and "· asks to join" when it needs approval). */
export function welcomeCommunityMeta(c: Pick<WelcomeCommunity, "memberCount" | "joinType">): string {
  const members = `${formatCount(c.memberCount)} ${c.memberCount === 1 ? "member" : "members"}`;
  return c.joinType === "approval_required" ? `${members} · asks to join` : members;
}

/** The line under a person: the first line of their bio, else how much they post. */
export function welcomePersonMeta(p: Pick<WelcomePerson, "bio" | "recentPosts">): string {
  const bio = (p.bio ?? "").split(/\r?\n/).map((l) => l.trim()).find(Boolean);
  if (bio) return bio.length > 60 ? `${bio.slice(0, 59).trimEnd()}…` : bio;
  if (p.recentPosts >= 5) return "Posts most days";
  return p.recentPosts === 1 ? "1 post this week" : `${p.recentPosts} posts this week`;
}

/** Join button wording, as Connect uses: Join / Request, then Joined / Requested. */
export function welcomeJoinLabel(joinType: string, state: "none" | "joined" | "requested"): string {
  if (state === "joined") return "Joined";
  if (state === "requested") return "Requested";
  return joinType === "approval_required" ? "Request" : "Join";
}
