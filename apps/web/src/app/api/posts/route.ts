import { apiCaller, bool, readJsonBody, respond, str } from "@/lib/server/api";
import { createPost, type PostInput } from "@/lib/server/posts";

/**
 * POST /api/posts: create a post. See docs/api.md. Same path as the
 * createFragment server action (src/lib/server/posts.ts).
 */
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const b = parsed.body;

  const input: PostInput = {
    title: str(b.title) ?? "",
    content: str(b.content) ?? "",
    commentsOpen: bool(b.commentsOpen),
    reactionsOpen: bool(b.reactionsOpen),
    isNsfw: bool(b.isNsfw),
    isDraft: bool(b.isDraft),
    communityId: str(b.communityId) ?? null,
    tagIds: Array.isArray(b.tagIds) ? b.tagIds.filter((t): t is string => typeof t === "string") : [],
    seriesSlug: str(b.seriesSlug) ?? null,
    seriesTitle: str(b.seriesTitle) ?? null,
    seriesPosition: typeof b.seriesPosition === "number" ? b.seriesPosition : null,
    storyId: str(b.storyId) ?? null,
    scheduledFor: str(b.scheduledFor) ?? null,
    visibility: str(b.visibility) as PostInput["visibility"],
    isAnonymous: bool(b.isAnonymous) ?? false,
    contentWarning: "contentWarning" in b ? (b.contentWarning as string | null) : null,
    customTags: Array.isArray(b.customTags)
      ? b.customTags.filter((t): t is string => typeof t === "string")
      : [],
    allowReposts: bool(b.allowReposts),
    quoteOf: str(b.quoteOf) ?? null,
    // Left out: not sensitive. Crisis wording not marked sensitive is
    // refused with 409 confirm_sensitive until sensitiveConfirmed is true.
    isSensitive: bool(b.isSensitive),
    sensitiveConfirmed: bool(b.sensitiveConfirmed),
  };

  const result = await createPost(caller.ctx, input);
  return result.success
    ? respond({ success: true, id: result.data.id }, 201)
    : respond(result);
}
