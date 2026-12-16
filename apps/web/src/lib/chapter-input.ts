import type { PostInput } from "@/lib/server/posts";

/**
 * POST /api/stories/:id/chapters: the request body as createPost's input
 * (apps/web/src/app/api/stories/[id]/chapters/route.ts). Kept apart so it
 * can be tested. "Allow reposts" is passed on as sent: left out, createPost
 * uses the previous chapter's setting (F.30). isAnonymous is passed on too,
 * so an anonymous chapter is refused with a clear error, not quietly named.
 */
export function chapterInput(storyId: string, b: Record<string, unknown>): PostInput {
  const str = (v: unknown) => (typeof v === "string" ? v : undefined);
  const bool = (v: unknown) => (typeof v === "boolean" ? v : undefined);
  const strings = (v: unknown) => (Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : []);
  return {
    storyId,
    title: str(b.title) ?? "",
    content: str(b.content) ?? "",
    commentsOpen: bool(b.commentsOpen),
    reactionsOpen: bool(b.reactionsOpen),
    isDraft: bool(b.isDraft),
    scheduledFor: str(b.scheduledFor) ?? null,
    visibility: str(b.visibility) as PostInput["visibility"],
    allowReposts: bool(b.allowReposts),
    isAnonymous: bool(b.isAnonymous) ?? false,
    tagIds: strings(b.tagIds),
    customTags: strings(b.customTags),
    // Its own, not the story's (F.32). Crisis wording: 409
    // confirm_sensitive unless true, or sensitiveConfirmed.
    isSensitive: bool(b.isSensitive),
    sensitiveConfirmed: bool(b.sensitiveConfirmed),
  };
}
