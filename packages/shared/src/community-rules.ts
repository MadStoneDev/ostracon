/**
 * Community rules shared by Connect, the community page and the server
 * (migration 011). Import-free for `node --test`; safe in the browser.
 */

/** What a community is mostly for (Connect's topic filter). */
export const COMMUNITY_CATEGORIES = ["venting", "stories", "small_wins"] as const;
export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number];

export const COMMUNITY_CATEGORY_LABELS: Record<CommunityCategory, string> = {
  venting: "Venting",
  stories: "Stories",
  small_wins: "Small wins",
};

export function isCommunityCategory(value: unknown): value is CommunityCategory {
  return typeof value === "string" && (COMMUNITY_CATEGORIES as readonly string[]).includes(value);
}

/**
 * Connect's two tabs: the communities you've joined, and Discover (every
 * community, most members first). "joined" is the default.
 */
export const CONNECT_TABS = ["joined", "discover"] as const;
export type ConnectTab = (typeof CONNECT_TABS)[number];

export const CONNECT_TAB_LABELS: Record<ConnectTab, string> = {
  joined: "Joined",
  discover: "Discover",
};

export function connectTab(value: unknown): ConnectTab {
  return value === "discover" ? "discover" : "joined";
}

/** Discover's one filter: a category, or null for every topic. */
export type ConnectTopic = CommunityCategory | null;

export const ALL_TOPICS_LABEL = "All topics";

export function connectTopic(value: unknown): ConnectTopic {
  return isCommunityCategory(value) ? value : null;
}

/** The filter button's label: "All topics", or the category's. */
export function topicLabel(topic: ConnectTopic): string {
  return topic ? COMMUNITY_CATEGORY_LABELS[topic] : ALL_TOPICS_LABEL;
}

/** Connect's address on the web: /connect, /connect?tab=discover&topic=stories. */
export function connectHref(tab: ConnectTab, topic: ConnectTopic = null, query = ""): string {
  const params = new URLSearchParams();
  if (tab === "discover") params.set("tab", "discover");
  if (tab === "discover" && topic) params.set("topic", topic);
  if (query) params.set("q", query);
  const qs = params.toString();
  return qs ? `/connect?${qs}` : "/connect";
}

/** A community needs approval to join (communities.join_type). */
export function needsApproval(joinType: string | null | undefined): boolean {
  return joinType === "approval_required";
}

export function joinTypeLabel(joinType: string | null | undefined): string {
  return needsApproval(joinType) ? "Approval needed" : "Open to join";
}

export type JoinState = "joined" | "requested" | "join" | "request";

/** What the join button shows for the viewer. */
export function joinState(opts: {
  member: boolean;
  pendingRequest: boolean;
  joinType: string | null | undefined;
}): JoinState {
  if (opts.member) return "joined";
  if (opts.pendingRequest) return "requested";
  return needsApproval(opts.joinType) ? "request" : "join";
}

export const JOIN_STATE_LABELS: Record<JoinState, string> = {
  joined: "Joined",
  requested: "Requested",
  join: "Join",
  request: "Request",
};

/** Words both apps use around joining and leaving (Connect, community page). */
export const COMMUNITY_TEXT = {
  joined: (name: string) => `Joined ${name}`,
  requestSent: "Request sent. A moderator will look at it.",
  requestWithdrawn: "Request withdrawn",
  left: (name: string) => `Left ${name}`,
  leaveTitle: (name: string) => `Leave ${name}?`,
  leaveBody: "Its posts stop showing in your feed. You can join again later.",
  leaveConfirm: "Leave",
  creatorCantLeave: "You created this community. Transfer it in Settings before leaving.",
  startCommunity: "Start a community",
  noPostsTitle: "No posts here yet",
  noPostsBody: "Be the first to post.",
  noRules: "No rules yet beyond Ostracon's own.",
  noModerators: "No moderators listed.",
  report: "Report this community",
} as const;

/** Connect's list heading: "Your communities", "All communities" or the topic. */
export function connectHeading(tab: ConnectTab, topic: ConnectTopic): string {
  if (tab === "joined") return "Your communities";
  return topic ? COMMUNITY_CATEGORY_LABELS[topic] : "All communities";
}

/** How a moderator is labelled in About: the creator is "owner". */
export function moderatorRoleLabel(role: string | null | undefined, isCreator: boolean): string {
  return isCreator ? "owner" : role === "admin" ? "admin" : "moderator";
}

/** Community roles that moderate (community_members.role). */
export function isModeratorRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "moderator";
}

/**
 * Can this member post in the community? Members can, unless the community
 * is moderators-only (`post_permission = "mods"`), when only its admins and
 * moderators can. The server checks the same (checkCommunityPosting in
 * apps/web/src/lib/server/posts.ts); clients use this to offer "Post to…"
 * and to list where Write can post.
 */
export function canPostInCommunity(opts: {
  member: boolean;
  role: string | null | undefined;
  postPermission: string | null | undefined;
}): boolean {
  if (!opts.member) return false;
  return opts.postPermission !== "mods" || isModeratorRole(opts.role);
}

/** "3.2k members", "1 member". */
export function memberCountLabel(count: number | null | undefined): string {
  const n = Math.max(0, count ?? 0);
  const shown =
    n >= 1_000_000
      ? `${trim1(n / 1_000_000)}m`
      : n >= 1000
        ? `${trim1(n / 1000)}k`
        : String(n);
  return `${shown} ${n === 1 ? "member" : "members"}`;
}

function trim1(x: number): string {
  // 3249 -> 3.2, 10400 -> 10.4, 12000 -> 12
  const v = Math.floor(x * 10) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
}

export type CommunityRule = { title: string; description?: string };

/** communities.rules as stored (an array of rules, or strings). */
export function parseCommunityRules(raw: unknown): CommunityRule[] {
  if (!Array.isArray(raw)) return [];
  const out: CommunityRule[] = [];
  for (const r of raw) {
    if (typeof r === "string" && r.trim()) {
      out.push({ title: r.trim() });
    } else if (r && typeof r === "object") {
      const o = r as Record<string, unknown>;
      const title = typeof o.title === "string" ? o.title.trim() : typeof o.rule === "string" ? o.rule.trim() : "";
      const description = typeof o.description === "string" ? o.description.trim() : "";
      if (title) out.push(description ? { title, description } : { title });
    }
  }
  return out;
}
