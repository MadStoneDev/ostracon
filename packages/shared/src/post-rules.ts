/**
 * Post options shared by the post form and the server
 * (apps/web/src/lib/server/posts.ts). Import-free for `node --test`.
 */

export const MAX_CONTENT_WARNING_LENGTH = 60;

/**
 * A content warning as stored: trimmed, inner whitespace collapsed, null when
 * empty. Returns an error message when it's too long.
 */
export function normaliseContentWarning(
  value: unknown,
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (value === null || value === undefined) return { ok: true, value: null };
  if (typeof value !== "string") return { ok: false, error: "Content warning must be text" };
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return { ok: true, value: null };
  if ([...text].length > MAX_CONTENT_WARNING_LENGTH) {
    return {
      ok: false,
      error: `Content warning must be ${MAX_CONTENT_WARNING_LENGTH} characters or less`,
    };
  }
  return { ok: true, value: text };
}

/** Visibilities an anonymous post can have (others need the author). */
export const ANONYMOUS_VISIBILITIES = ["public", "ghost"] as const;

/**
 * Why these options can't go together, or null. Anonymous posts can't be
 * part of a thread or a story (both are grouped by author) and can't be
 * limited to followers or mutuals (that needs the author).
 */
export function anonymousConflict(opts: {
  isAnonymous: boolean;
  visibility?: string | null;
  seriesTitle?: string | null;
  storyId?: string | null;
}): string | null {
  if (!opts.isAnonymous) return null;
  if (opts.storyId) {
    return "Stories can't be anonymous";
  }
  if (opts.seriesTitle && opts.seriesTitle.trim()) {
    return "Anonymous posts can't be part of a thread";
  }
  const v = opts.visibility ?? "public";
  if (!(ANONYMOUS_VISIBILITIES as readonly string[]).includes(v)) {
    return "Anonymous posts are visible to everyone (or by link only), not just followers or mutuals";
  }
  return null;
}

/** "1 comment", "9 comments" (text only, no icon: F.18). */
export function commentCountLabel(count: number): string {
  const n = Math.max(0, Math.floor(count || 0));
  return `${n} ${n === 1 ? "comment" : "comments"}`;
}

/**
 * The comments line under a post: "9 comments", or with comments off
 * "Comments off" ("9 comments · Comments off" when some were left first).
 */
export function commentsLine(open: boolean, count: number): string {
  if (open) return commentCountLabel(count);
  return count > 0 ? `${commentCountLabel(count)} · Comments off` : "Comments off";
}
