/**
 * Starting and running a community (F.28): the rules the website's and the
 * app's forms show, and the server checks again (POST and PATCH
 * /api/communities, apps/web/src/lib/server/communities.ts). Who may do what
 * to a member, the moderation queue's wording and the analytics sums.
 * Import-free apart from siblings; safe in the browser and in the app.
 */
import { isReservedName } from "./usernames.ts";
import { isCommunityCategory, type CommunityCategory } from "./community-rules.ts";

export const COMMUNITY_NAME_MIN = 3;
export const COMMUNITY_NAME_MAX = 50;
export const COMMUNITY_DISPLAY_NAME_MAX = 50;
export const COMMUNITY_DESCRIPTION_MAX = 500;
export const COMMUNITY_RULE_TITLE_MAX = 100;
export const COMMUNITY_RULE_DESCRIPTION_MAX = 500;
export const COMMUNITY_RULES_MAX = 25;

/** A display name typed into "Community name" as a URL name: "Night Shift!" -> "night-shift". */
export function sanitizeCommunityName(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-\s]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, COMMUNITY_NAME_MAX);
}

/** What's wrong with a URL name, or null. Reserved names are refused too. */
export function communityNameProblem(name: string): string | null {
  if (!name) return "Community name is required";
  if (name.length < COMMUNITY_NAME_MIN) return `Community name must be at least ${COMMUNITY_NAME_MIN} characters`;
  if (name.length > COMMUNITY_NAME_MAX) return `Community name must be ${COMMUNITY_NAME_MAX} characters or less`;
  if (!/^[a-z0-9-]+$/.test(name)) return "Community name can only contain lowercase letters, numbers, and hyphens";
  if (name.startsWith("-") || name.endsWith("-")) return "Community name cannot start or end with a hyphen";
  if (name.includes("--")) return "Community name cannot contain consecutive hyphens";
  if (isReservedName(name)) return "This community name is reserved";
  return null;
}

/** communities.join_type: open, or approval needed. ("paid" is not offered.) */
export const JOIN_TYPES = ["open", "approval_required"] as const;
export type JoinType = (typeof JOIN_TYPES)[number];
export const JOIN_TYPE_OPTIONS: Record<JoinType, { label: string; hint: string }> = {
  open: { label: "Open", hint: "Anyone can join straight away." },
  approval_required: { label: "Approval needed", hint: "People ask to join; an admin or moderator says yes or no." },
};
export function isJoinType(value: unknown): value is JoinType {
  return typeof value === "string" && (JOIN_TYPES as readonly string[]).includes(value);
}

/** communities.post_permission: any member, or moderators only (announcements). */
export const POST_PERMISSIONS = ["members", "mods"] as const;
export type PostPermission = (typeof POST_PERMISSIONS)[number];
export const POST_PERMISSION_OPTIONS: Record<PostPermission, { label: string; hint: string }> = {
  members: { label: "Any member", hint: "Any member can post." },
  mods: { label: "Moderators only", hint: "Only moderators and admins post; everyone can still comment and react." },
};
export function isPostPermission(value: unknown): value is PostPermission {
  return typeof value === "string" && (POST_PERMISSIONS as readonly string[]).includes(value);
}

export type EditableRule = { title: string; description: string };

/**
 * Rules from a form: the ones with both a title and a description (as the
 * website's editor saves them), trimmed. A problem when there are too many
 * or one is too long.
 */
export function cleanCommunityRules(raw: unknown): { ok: true; rules: EditableRule[] } | { ok: false; problem: string } {
  if (!Array.isArray(raw)) return { ok: false, problem: "Rules must be a list" };
  const rules: EditableRule[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const title = typeof o.title === "string" ? o.title.trim() : "";
    const description = typeof o.description === "string" ? o.description.trim() : "";
    if (!title || !description) continue;
    if (title.length > COMMUNITY_RULE_TITLE_MAX) return { ok: false, problem: `A rule's title can be up to ${COMMUNITY_RULE_TITLE_MAX} characters` };
    if (description.length > COMMUNITY_RULE_DESCRIPTION_MAX) {
      return { ok: false, problem: `A rule's description can be up to ${COMMUNITY_RULE_DESCRIPTION_MAX} characters` };
    }
    rules.push({ title, description });
  }
  if (rules.length > COMMUNITY_RULES_MAX) return { ok: false, problem: `A community can have up to ${COMMUNITY_RULES_MAX} rules` };
  return { ok: true, rules };
}

/** The text fields of a new community or an edit, checked. Only the fields given are checked. */
export type CommunityFieldsInput = {
  displayName?: unknown;
  description?: unknown;
  category?: unknown;
  joinType?: unknown;
  postPermission?: unknown;
};
export type CommunityFields = {
  displayName?: string;
  description?: string | null;
  category?: CommunityCategory | null;
  joinType?: JoinType;
  postPermission?: PostPermission;
};
export function checkCommunityFields(input: CommunityFieldsInput): { ok: true; fields: CommunityFields } | { ok: false; problem: string } {
  const fields: CommunityFields = {};
  if (input.displayName !== undefined) {
    const name = typeof input.displayName === "string" ? input.displayName.trim() : "";
    if (!name) return { ok: false, problem: "Give the community a name" };
    if (name.length > COMMUNITY_DISPLAY_NAME_MAX) return { ok: false, problem: `The name can be up to ${COMMUNITY_DISPLAY_NAME_MAX} characters` };
    fields.displayName = name;
  }
  if (input.description !== undefined) {
    if (input.description !== null && typeof input.description !== "string") return { ok: false, problem: "Description must be text" };
    const d = (input.description ?? "").trim();
    if (d.length > COMMUNITY_DESCRIPTION_MAX) return { ok: false, problem: `The description can be up to ${COMMUNITY_DESCRIPTION_MAX} characters` };
    fields.description = d || null;
  }
  if (input.category !== undefined) {
    if (input.category === null || input.category === "") fields.category = null;
    else if (isCommunityCategory(input.category)) fields.category = input.category;
    else return { ok: false, problem: "Pick a category from the list" };
  }
  if (input.joinType !== undefined) {
    if (!isJoinType(input.joinType)) return { ok: false, problem: "Pick open or approval needed" };
    fields.joinType = input.joinType;
  }
  if (input.postPermission !== undefined) {
    if (!isPostPermission(input.postPermission)) return { ok: false, problem: "Pick who can post" };
    fields.postPermission = input.postPermission;
  }
  return { ok: true, fields };
}

// ---------------------------------------------------------------------------
// Members: who may do what (the routes under /api/communities/:name check
// the same; this is what the forms offer).
// ---------------------------------------------------------------------------

export const COMMUNITY_ROLES = ["member", "moderator", "admin"] as const;
export type CommunityRole = (typeof COMMUNITY_ROLES)[number];
export function isCommunityRole(value: unknown): value is CommunityRole {
  return typeof value === "string" && (COMMUNITY_ROLES as readonly string[]).includes(value);
}
export const COMMUNITY_ROLE_LABELS: Record<CommunityRole, string> = { member: "Member", moderator: "Moderator", admin: "Admin" };

export type MemberActions = {
  /** Roles the viewer can give them (never their current one). */
  roles: CommunityRole[];
  remove: boolean;
  ban: boolean;
  /** Make them the owner (the owner, to an admin or moderator). */
  transfer: boolean;
};

export function memberActions(opts: {
  viewerId: string;
  viewerRole: string | null | undefined;
  ownerId: string | null | undefined;
  targetId: string;
  targetRole: string | null | undefined;
}): MemberActions {
  const none: MemberActions = { roles: [], remove: false, ban: false, transfer: false };
  const { viewerId, viewerRole, ownerId, targetId, targetRole } = opts;
  if (targetId === viewerId || targetId === ownerId) return none;
  const isOwner = !!ownerId && viewerId === ownerId;
  const isAdmin = viewerRole === "admin";
  const isMod = viewerRole === "moderator";
  const targetIsAdmin = targetRole === "admin";
  let roles: CommunityRole[] = [];
  // The owner changes anyone; admins change moderators and members; only the owner makes admins.
  if (isOwner || (isAdmin && !targetIsAdmin)) {
    roles = COMMUNITY_ROLES.filter((r) => r !== targetRole && (isOwner || r !== "admin"));
  }
  // Admins and moderators remove and ban; moderators not admins.
  const moderates = isOwner || isAdmin || isMod;
  const reach = moderates && !(isMod && !isOwner && targetIsAdmin);
  return {
    roles,
    remove: reach,
    ban: reach,
    transfer: isOwner && (targetRole === "admin" || targetRole === "moderator"),
  };
}

/** Owners, admins and moderators run a community (settings, requests, queue, analytics). */
export function canManageCommunity(opts: { viewerId: string; role: string | null | undefined; ownerId: string | null | undefined }): boolean {
  return opts.role === "admin" || opts.role === "moderator" || (!!opts.ownerId && opts.viewerId === opts.ownerId);
}

// ---------------------------------------------------------------------------
// The moderation queue (GET /api/communities/:name/reports)
// ---------------------------------------------------------------------------

/** "auto": the text check or a comment report (posts_moderation); "post": someone reported the post (fragment_flags). */
export type CommunityReportKind = "auto" | "post";
export function isCommunityReportKind(value: unknown): value is CommunityReportKind {
  return value === "auto" || value === "post";
}

export type CommunityReport = {
  kind: CommunityReportKind;
  id: string;
  postId: string;
  /** Set when a comment was reported (remove the comment, not the post). */
  commentId: string | null;
  title: string;
  reason: string;
  details: string | null;
  createdAt: string | null;
};

export function communityReportTitle(kind: CommunityReportKind, riskLevel: string | null, isComment: boolean): string {
  if (kind === "post") return "Post reported";
  if (isComment) return "Comment reported";
  return riskLevel ? `Auto-flag · risk ${riskLevel}` : "Auto-flag";
}

/** Newest first. */
export function sortCommunityReports(rows: CommunityReport[]): CommunityReport[] {
  return [...rows].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
}

export const COMMUNITY_MOD_TEXT = {
  manage: "Manage community",
  queueIntro: (name: string) => `Reports about posts and comments in ${name}. Resolving one here doesn't close a site-wide report about the same post.`,
  queueEmpty: "Nothing in the queue for this community.",
  resolve: "Resolve",
  removePost: "Remove post",
  removeComment: "Remove comment",
  removeFromCommunity: "Remove from community",
  removePostConfirm: {
    title: "Remove this post?",
    body: "It's taken down for everyone. The author is told it was removed by the community's moderators.",
    confirm: "Remove",
    done: "Post removed",
  },
  removeCommentConfirm: {
    title: "Remove this comment?",
    body: "It's taken down for everyone. The author is told it was removed by the community's moderators.",
    confirm: "Remove",
    done: "Comment removed",
  },
  resolved: "Resolved",
  notePlaceholder: "Optional note…",
  noRequests: "No one is waiting to join.",
  noBans: "No one is banned.",
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteBody: "Posts in this community will only be visible to the people who wrote them. This can't be undone.",
  deleteOwnerOnly: "Only the community's owner can delete it.",
  transferTitle: (who: string) => `Make ${who} the owner?`,
  transferBody: "They become the owner and you stay an admin. You can't undo this yourself.",
} as const;

// ---------------------------------------------------------------------------
// Analytics (GET /api/communities/:name/analytics)
// ---------------------------------------------------------------------------

export type CommunityAnalytics = {
  members: number;
  newMembers30d: number;
  posts: number;
  reactions: number;
  comments: number;
  /** "12.5%": reactions and comments per post. */
  engagementRate: string;
  /** The five who posted most among the latest 100 posts. */
  topContributors: { userId: string; name: string; username: string | null; posts: number }[];
};

export function engagementRate(posts: number, reactions: number, comments: number): string {
  return posts > 0 ? `${(((reactions + comments) / posts) * 100).toFixed(1)}%` : "0%";
}

/** The top five posters, most first (ties keep the order they were first seen). */
export function topContributors(
  posters: { userId: string; name: string; username: string | null }[],
  limit = 5,
): CommunityAnalytics["topContributors"] {
  const counts = new Map<string, { userId: string; name: string; username: string | null; posts: number }>();
  for (const p of posters) {
    const seen = counts.get(p.userId);
    if (seen) seen.posts += 1;
    else counts.set(p.userId, { ...p, posts: 1 });
  }
  return [...counts.values()].sort((a, b) => b.posts - a.posts).slice(0, limit);
}

export function postsLabel(n: number): string {
  return `${n} post${n === 1 ? "" : "s"}`;
}
