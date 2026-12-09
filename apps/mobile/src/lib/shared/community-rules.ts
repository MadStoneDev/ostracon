// Copied from the web app (apps/web/src/lib/community-rules.ts). Keep in step with it.
/**
 * Community rules shared by Connect, the community page and the server
 * (migration 011). Import-free for `node --test`; safe in the browser.
 */

/** What a community is mostly for (Connect's filter chips). */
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

/** Connect's filter chips, in order. "yours" is the default. */
export const CONNECT_FILTERS = ["yours", "venting", "stories", "small_wins", "new"] as const;
export type ConnectFilter = (typeof CONNECT_FILTERS)[number];

export const CONNECT_FILTER_LABELS: Record<ConnectFilter, string> = {
  yours: "Yours",
  venting: "Venting",
  stories: "Stories",
  small_wins: "Small wins",
  new: "New",
};

export function connectFilter(value: unknown): ConnectFilter {
  return typeof value === "string" && (CONNECT_FILTERS as readonly string[]).includes(value)
    ? (value as ConnectFilter)
    : "yours";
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

/** Community roles that moderate (community_members.role). */
export function isModeratorRole(role: string | null | undefined): boolean {
  return role === "admin" || role === "moderator";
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
