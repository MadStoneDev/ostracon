import { apiCaller, bool, readJsonBody, respond, str } from "@/lib/server/api";
import { deletePost, updatePost, type PostUpdate } from "@/lib/server/posts";

/**
 * PATCH /api/posts/:id: edit your post (fields left out keep their value;
 * tagIds or customTags replace its tags, with the same rules as posting;
 * quoteOf: null takes the quote off). Publishing a draft that quotes a post
 * checks the original can still be quoted (409 quote_unavailable if not);
 * crisis wording going live needs isSensitive (409 confirm_sensitive).
 * Send `revision` (the version you loaded): if the post changed since, 409
 * post_changed and nothing is saved.
 * DELETE /api/posts/:id: delete your post. See docs/api.md.
 */
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const parsed = await readJsonBody(request);
  if ("response" in parsed) return parsed.response;
  const b = parsed.body;

  // Only what was sent: updatePost keeps the post's value for the rest, from
  // the same read it saves against (F.35).
  const input: PostUpdate = {
    title: "title" in b ? (str(b.title) ?? "") : undefined,
    content: "content" in b ? (str(b.content) ?? "") : undefined,
    commentsOpen: bool(b.commentsOpen),
    reactionsOpen: bool(b.reactionsOpen),
    isNsfw: bool(b.isNsfw),
    isDraft: bool(b.isDraft),
    communityId: "communityId" in b ? (str(b.communityId) ?? null) : undefined,
    seriesSlug: "seriesSlug" in b ? (str(b.seriesSlug) ?? null) : undefined,
    seriesTitle: "seriesTitle" in b ? (str(b.seriesTitle) ?? null) : undefined,
    seriesPosition:
      "seriesPosition" in b ? (typeof b.seriesPosition === "number" ? b.seriesPosition : null) : undefined,
    // Left out: a scheduled post keeps its time.
    scheduledFor: "scheduledFor" in b ? (str(b.scheduledFor) ?? null) : undefined,
    visibility: str(b.visibility) as PostUpdate["visibility"],
    isAnonymous: bool(b.isAnonymous),
    contentWarning: "contentWarning" in b ? (b.contentWarning as string | null) : undefined,
    allowReposts: bool(b.allowReposts),
    // quoteOf: null takes a draft's quote off (it can't be changed to another post).
    dropQuote: "quoteOf" in b && b.quoteOf === null,
    // Crisis wording going live may be refused with 409 confirm_sensitive.
    isSensitive: bool(b.isSensitive),
    sensitiveConfirmed: bool(b.sensitiveConfirmed),
    // The version the edit started from; updatePost refuses anything but a
    // whole number.
    revision: b.revision === null ? undefined : (b.revision as number | undefined),
  };
  // Tags: either list given replaces them all (an empty pair clears them).
  if ("tagIds" in b || "customTags" in b) {
    const names = (v: unknown) =>
      Array.isArray(v) ? v.filter((t): t is string => typeof t === "string") : [];
    input.tagIds = names(b.tagIds);
    input.customTags = names(b.customTags);
  }

  const result = await updatePost(caller.ctx, id, input);
  return result.success
    ? respond({ success: true, id, revision: result.data.revision })
    : respond(result);
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const caller = await apiCaller(request);
  if ("response" in caller) return caller.response;
  const result = await deletePost(caller.ctx, id);
  return result.success ? respond({ success: true, deleted: true }) : respond(result);
}
