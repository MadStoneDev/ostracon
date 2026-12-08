/**
 * Site-wide rules a moderator can pick when warning someone (the warned user
 * sees the rule and the moderator's note). From the Terms of Service
 * (sections 3.2, 3.3 and 4). Import-free for `node --test`.
 */
export const SITE_RULES = [
  { id: "illegal", title: "Illegal content or activity" },
  { id: "violence", title: "Promoting violence or criminal activity" },
  { id: "child_safety", title: "Content that sexualises or endangers minors" },
  { id: "hate", title: "Hate speech or discrimination" },
  { id: "harassment", title: "Harassment or bullying" },
  { id: "nsfw_unmarked", title: "Adult content not marked NSFW" },
  { id: "nsfw_profile", title: "Adult content in profile pictures" },
  { id: "self_harm_promotion", title: "Encouraging self-harm or suicide" },
  { id: "personal_info", title: "Sharing someone's personal information" },
  { id: "impersonation", title: "Impersonating someone else" },
  { id: "spam", title: "Spam, misleading content or platform manipulation" },
  { id: "copyright", title: "Copyright or trademark infringement" },
  { id: "ban_evasion", title: "Multiple accounts or ban evasion" },
] as const;

export type SiteRuleId = (typeof SITE_RULES)[number]["id"];

export function siteRuleTitle(id: string): string | null {
  return SITE_RULES.find((r) => r.id === id)?.title ?? null;
}

/** A community's rules column (jsonb [{ title, description }]) as titles. */
export function communityRuleTitles(rules: unknown): string[] {
  if (!Array.isArray(rules)) return [];
  return rules
    .map((r) => (r && typeof r === "object" ? (r as { title?: unknown }).title : null))
    .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
    .map((t) => t.trim().slice(0, 300));
}
