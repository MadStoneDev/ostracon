import type { SupabaseClient } from "@supabase/supabase-js";
import type { FeedPage, FeedPost, FeedTab } from "@ostracon/shared/feeds";
import { ANONYMOUS_USER_ID } from "@ostracon/shared/anonymous";
import type { PostPeoplePage } from "@ostracon/shared/post-people";
import { extrasFromRow, withExtras, type PostExtras, type PostExtrasRow } from "@ostracon/shared/post-extras";
import { LIKE_REACTION_TYPE_ID, emptyReactionSummary, normaliseReactionSummary, type ReactionSummary } from "@ostracon/shared/reactions";
import { postReactionSet } from "@/lib/post-view";
import { readCommentLike, type CommentLike } from "@/lib/comment-likes";
import type { Api } from "./http";

/**
 * Posts, comments and reactions. Writes go through the JSON API; reads that
 * the API doesn't cover go to Supabase as the account (RLS applies: NSFW
 * opt-in, visibility, blocks, removed posts).
 */

export type { FeedPost, FeedTab };

export type WriteResult = { id: string; showCrisisResources?: boolean };

export const postsApi = {
  feed: (api: Api, tab: FeedTab, cursor: string | null, limit = 20) =>
    api.get<FeedPage>(`/api/feed/${tab}?limit=${limit}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  getTab: (api: Api) => api.get<{ tab: FeedTab }>("/api/feed/tab"),
  putTab: (api: Api, tab: FeedTab) => api.put<{ tab: FeedTab }>("/api/feed/tab", { tab }),
  react: (api: Api, postId: string, reaction: string) =>
    api.put<{ reactions: ReactionSummary }>(`/api/posts/${postId}/reaction`, { reaction }),
  unreact: (api: Api, postId: string) => api.del<{ reactions: ReactionSummary }>(`/api/posts/${postId}/reaction`),
  reactions: (api: Api, postId: string) => api.get<{ reactions: ReactionSummary }>(`/api/posts/${postId}/reaction`),
  /** Who commented or reacted (one tab, a page at a time); see docs/api.md. */
  people: (api: Api, postId: string, tab: string, cursor?: string | null) =>
    api.get<PostPeoplePage>(
      `/api/posts/${postId}/people?tab=${encodeURIComponent(tab)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    ),
  create: (api: Api, path: string, body: Record<string, unknown>) => api.post<WriteResult>(path, body),
  remove: (api: Api, postId: string) => api.del<{ deleted: boolean }>(`/api/posts/${postId}`),
  comment: (api: Api, postId: string, content: string, parentId?: string | null) =>
    api.post<WriteResult>(`/api/posts/${postId}/comments`, parentId ? { content, parentId } : { content }),
  editComment: (api: Api, commentId: string, content: string) => api.patch<WriteResult>(`/api/comments/${commentId}`, { content }),
  deleteComment: (api: Api, commentId: string) => api.del<{ deleted: boolean }>(`/api/comments/${commentId}`),
  /** Repost (public, named posts whose author allows it; not your own). */
  repost: (api: Api, postId: string) => api.put<{ reposted: boolean }>(`/api/posts/${postId}/repost`),
  unrepost: (api: Api, postId: string) => api.del<{ reposted: boolean }>(`/api/posts/${postId}/repost`),
  /** Save for later, or take it out of Saved (PUT/DELETE /api/posts/:id/save). */
  save: (api: Api, postId: string) => api.put<{ saved: boolean }>(`/api/posts/${postId}/save`),
  unsave: (api: Api, postId: string) => api.del<{ saved: boolean }>(`/api/posts/${postId}/save`),
  /** People to suggest after "@". */
  mentions: (api: Api, path: string) => api.get<{ people: MentionPerson[] }>(path),
};

export type MentionPerson = { id: string; username: string; displayName: string | null; avatarUrl: string | null };

/**
 * Edited, reposts and a quote post's original card, read as the viewer
 * (fragment_post_extras, migration 022). Before that migration: none.
 */
export async function loadExtras(supabase: SupabaseClient, ids: string[]): Promise<Map<string, PostExtras>> {
  const out = new Map<string, PostExtras>();
  if (!ids.length) return out;
  const { data, error } = await supabase.rpc("fragment_post_extras", { p_fragment_ids: ids });
  if (error) return out;
  for (const r of (data ?? []) as PostExtrasRow[]) out.set(r.fragment_id, extrasFromRow(r));
  return out;
}

const POST_COLUMNS =
  "id, user_id, title, content, published_at, created_at, visibility, is_nsfw, content_warning, comments_open, reactions_open, post_type, story_id, chapter_position, series_title, community_id, is_draft, deleted_at, is_anonymous";

type PostRow = {
  id: string;
  user_id: string | null;
  title: string | null;
  content: string | null;
  published_at: string | null;
  created_at: string;
  visibility: string | null;
  is_nsfw: boolean | null;
  content_warning: string | null;
  comments_open: boolean | null;
  reactions_open: boolean | null;
  post_type: string | null;
  story_id: string | null;
  chapter_position: number | null;
  series_title: string | null;
  community_id: string | null;
  is_draft: boolean | null;
  deleted_at: string | null;
  is_anonymous: boolean | null;
};

/**
 * Posts by id in the feed's shape, read as the viewer. Missing or hidden
 * posts are simply absent. Used for the post screen, profiles and search.
 */
export async function loadPosts(supabase: SupabaseClient, ids: string[], viewerId: string): Promise<FeedPost[]> {
  if (!ids.length) return [];
  const { data: rows } = await supabase.from("fragments").select(POST_COLUMNS).in("id", ids).is("deleted_at", null);
  const posts = (rows ?? []) as PostRow[];
  if (!posts.length) return [];
  const authorIds = [...new Set(posts.map((p) => p.user_id).filter((x): x is string => !!x))];
  const communityIds = [...new Set(posts.map((p) => p.community_id).filter((x): x is string => !!x))];
  const storyIds = [...new Set(posts.map((p) => p.story_id).filter((x): x is string => !!x))];
  const [profiles, communities, stories, authored, summaries, stats, extras] = await Promise.all([
    authorIds.length
      ? supabase.from("profiles").select("id, username, avatar_url, display_name").in("id", authorIds)
      : Promise.resolve({ data: [] }),
    communityIds.length ? supabase.from("communities").select("id, name").in("id", communityIds) : Promise.resolve({ data: [] }),
    storyIds.length ? supabase.from("stories").select("id, title").in("id", storyIds) : Promise.resolve({ data: [] }),
    supabase.from("fragment_authors").select("fragment_id").in("fragment_id", ids),
    supabase.rpc("fragment_reaction_summaries", { p_fragment_ids: ids }),
    commentStats(supabase, ids, viewerId),
    loadExtras(supabase, ids),
  ]);
  const profileBy = new Map(((profiles.data ?? []) as { id: string; username: string; avatar_url: string | null; display_name: string | null }[]).map((p) => [p.id, p]));
  const communityBy = new Map(((communities.data ?? []) as { id: string; name: string }[]).map((c) => [c.id, c]));
  const storyBy = new Map(((stories.data ?? []) as { id: string; title: string }[]).map((s) => [s.id, s]));
  const authoredSet = new Set(((authored.data ?? []) as { fragment_id: string }[]).map((r) => r.fragment_id));
  const summaryBy = new Map(
    ((summaries.data ?? []) as { fragment_id: string; reaction_set: string; counts: unknown; viewer_reaction: string | null }[]).map((r) => [r.fragment_id, r]),
  );
  const { counts: commentCount, commented } = stats;

  const byId = new Map(
    posts.map((p): [string, FeedPost] => {
      const anonymous = p.user_id === ANONYMOUS_USER_ID;
      const author = p.user_id ? profileBy.get(p.user_id) : undefined;
      const postType = p.post_type ?? "vent";
      const set = postReactionSet({ postType, isNsfw: !!p.is_nsfw });
      const summary = summaryBy.get(p.id);
      return [
        p.id,
        {
          id: p.id,
          title: p.title,
          content: p.content ?? "",
          publishedAt: p.published_at ?? p.created_at,
          visibility: p.visibility ?? "public",
          author: author
            ? { id: author.id, username: author.username, avatarUrl: anonymous ? null : author.avatar_url, displayName: anonymous ? null : author.display_name }
            : anonymous
              ? { id: ANONYMOUS_USER_ID, username: "Anonymous", avatarUrl: null, displayName: null }
              : null,
          isAnonymous: anonymous,
          isOwn: p.user_id === viewerId || (anonymous && authoredSet.has(p.id)),
          community: p.community_id ? (communityBy.get(p.community_id) ?? null) : null,
          isNsfw: !!p.is_nsfw,
          contentWarning: p.content_warning,
          commentsOpen: p.comments_open !== false,
          reactionsOpen: p.reactions_open !== false,
          reactions: summary ? normaliseReactionSummary(summary, set) : emptyReactionSummary(set),
          commentCount: commentCount.get(p.id) ?? 0,
          viewerCommented: commented.has(p.id),
          mutedTags: [],
          postType,
          story: p.story_id ? { id: p.story_id, title: storyBy.get(p.story_id)?.title ?? "Story", chapter: p.chapter_position } : null,
          threadTitle: postType === "thread" ? p.series_title : null,
        },
      ];
    }),
  );
  return ids
    .map((id) => byId.get(id))
    .filter((p): p is FeedPost => !!p)
    .map((p) => withExtras(p, extras.get(p.id)));
}

/**
 * Comment counts and whether the viewer commented, one row per post
 * (fragment_comment_stats, migration 021). Before that migration is run,
 * falls back to counting comment rows.
 */
export async function commentStats(
  supabase: SupabaseClient,
  ids: string[],
  viewerId: string,
): Promise<{ counts: Map<string, number>; commented: Set<string> }> {
  const counts = new Map<string, number>();
  const commented = new Set<string>();
  const { data, error } = await supabase.rpc("fragment_comment_stats", { p_fragment_ids: ids });
  if (!error) {
    for (const r of (data ?? []) as { fragment_id: string; comment_count: number; viewer_commented: boolean }[]) {
      counts.set(r.fragment_id, r.comment_count);
      if (r.viewer_commented) commented.add(r.fragment_id);
    }
    return { counts, commented };
  }
  const { data: rows } = await supabase.from("fragment_comments").select("fragment_id, user_id").in("fragment_id", ids).is("deleted_at", null);
  for (const r of (rows ?? []) as { fragment_id: string; user_id: string }[]) {
    counts.set(r.fragment_id, (counts.get(r.fragment_id) ?? 0) + 1);
    if (r.user_id === viewerId) commented.add(r.fragment_id);
  }
  return { counts, commented };
}

export type CommentRow = {
  id: string;
  fragment_id: string;
  user_id: string;
  parent_id: string | null;
  content: string;
  is_edited: boolean | null;
  created_at: string;
  author: { id: string; username: string; avatar_url: string | null; display_name: string | null } | null;
  likeCount: number;
  likedByMe: boolean;
  isMine: boolean;
};

export async function loadComments(supabase: SupabaseClient, postId: string, viewerId: string): Promise<CommentRow[]> {
  const { data } = await supabase
    .from("fragment_comments")
    .select("id, fragment_id, user_id, parent_id, content, is_edited, created_at")
    .eq("fragment_id", postId)
    .is("deleted_at", null)
    .order("created_at", { ascending: true })
    .limit(500);
  const rows = (data ?? []) as Omit<CommentRow, "author" | "likeCount" | "likedByMe" | "isMine">[];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const [profiles, likes, authored] = await Promise.all([
    supabase.from("profiles").select("id, username, avatar_url, display_name").in("id", userIds),
    supabase.from("comment_reactions").select("comment_id, user_id").in("comment_id", ids).eq("type", LIKE_REACTION_TYPE_ID),
    supabase.from("comment_authors").select("comment_id").in("comment_id", ids),
  ]);
  const profileBy = new Map(((profiles.data ?? []) as NonNullable<CommentRow["author"]>[]).map((p) => [p.id, p]));
  const likeRows = (likes.data ?? []) as { comment_id: string; user_id: string }[];
  const authoredSet = new Set(((authored.data ?? []) as { comment_id: string }[]).map((r) => r.comment_id));
  // One pass over the likes, not one per comment.
  const likeCount = new Map<string, number>();
  const likedByMe = new Set<string>();
  for (const l of likeRows) {
    likeCount.set(l.comment_id, (likeCount.get(l.comment_id) ?? 0) + 1);
    if (l.user_id === viewerId) likedByMe.add(l.comment_id);
  }
  return rows.map((r) => ({
    ...r,
    author: profileBy.get(r.user_id) ?? null,
    likeCount: likeCount.get(r.id) ?? 0,
    likedByMe: likedByMe.has(r.id),
    isMine: r.user_id === viewerId || authoredSet.has(r.id),
  }));
}

/**
 * Like or unlike a comment through the route (PUT/DELETE
 * /api/comments/:id/reactions; direct writes are refused since migration
 * 018). Both are idempotent; the answer is the like afterwards. Throws
 * ApiError (403 blocked, 404 gone: see commentLikeRefusal).
 */
export async function setCommentLike(api: Api, commentId: string, liked: boolean): Promise<CommentLike> {
  const path = `/api/comments/${encodeURIComponent(commentId)}/reactions`;
  const body = liked ? await api.put<unknown>(path) : await api.del<unknown>(path);
  const like = readCommentLike(body);
  if (!like) throw new Error("Unexpected answer from the server.");
  return like;
}
