import type { StoryListItem, StoryRow, StoryView } from "@/lib/server/stories";
import { isArchived } from "@ostracon/shared/post-rules";
import { countOrNull } from "@ostracon/shared/story-stats";
import { minutesToRead, type StoryFieldsInput } from "@ostracon/shared/story-rules";

/** JSON shapes for the stories API (docs/api.md). Server only. */

export function storyJson(s: StoryRow) {
  return {
    id: s.id,
    authorId: s.user_id,
    title: s.title,
    blurb: s.blurb,
    coverUrl: s.cover_url,
    coverAlt: s.cover_alt ?? null,
    status: s.status,
    isNsfw: s.is_nsfw,
    contentWarning: s.content_warning,
    communityId: s.community_id,
    // Null under 5: shown as "Fewer than 5" (G.2).
    reads: countOrNull(Number(s.read_count ?? 0)),
    createdAt: s.created_at,
    updatedAt: s.updated_at,
  };
}

export function storyListJson(s: StoryListItem) {
  return { ...storyJson(s), chapterCount: s.chapterCount, lastChapterAllowsReposts: s.lastChapterAllowsReposts };
}

export function storyViewJson(v: StoryView) {
  const numbers = new Map(v.readerChapters.map((c) => [c.id, c.number]));
  const read = new Set(v.progress.readChapterIds);
  return {
    story: storyJson(v.story),
    author: v.author
      ? {
          id: v.author.id,
          username: v.author.username,
          displayName: v.author.display_name ?? null,
          avatarUrl: v.author.avatar_url,
          verified: !!v.author.is_verified,
          supporter: v.author.supporter,
          profileColour: v.author.profileColour,
        }
      : null,
    community: v.community
      ? { id: v.community.id, name: v.community.name, displayName: v.community.display_name ?? null }
      : null,
    isOwner: v.isOwner,
    following: v.following,
    followerCount: v.followerCount,
    chapters: v.chapters.map((c) => ({
      id: c.id,
      title: c.title,
      position: c.chapter_position,
      number: numbers.get(c.id) ?? null,
      // Scheduled (yours only): not a draft, and publishedAt is when it's due.
      isDraft: !!c.is_draft && !c.scheduled_for,
      publishedAt: c.scheduled_for ?? c.published_at,
      scheduledFor: c.scheduled_for ?? null,
      isRemoved: !!c.deleted_at,
      // Its community was deleted: only you see it (G.2).
      isArchived: isArchived(c.visibility),
      read: read.has(c.id),
      wordCount: c.word_count ?? null,
      minutesToRead: minutesToRead(c.word_count),
    })),
    progress: {
      chapterId: v.progress.chapterId,
      position: v.progress.position,
      readChapterIds: v.progress.readChapterIds,
    },
    resume: v.resume,
  };
}

/** The story fields present in a request body (left out = unchanged). */
export function storyFieldsFrom(b: Record<string, unknown>): StoryFieldsInput {
  const out: StoryFieldsInput = {};
  for (const k of ["title", "blurb", "status", "isNsfw", "contentWarning", "communityId", "coverUrl", "coverAlt"] as const) {
    if (k in b) out[k] = b[k];
  }
  return out;
}
