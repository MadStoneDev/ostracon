/**
 * What a post card needs beyond the post row (F.23): "· edited", reposts
 * (allowed, yours, how many) and a quote post's original as a card, from
 * fragment_post_extras() (migration 022), which both apps read as the
 * viewer. Import-free for `node --test`.
 */
import type { QuotedPost } from "./feeds.ts";

export type PostExtras = {
  /** public, followers, mutuals or ghost (link only). */
  visibility: string;
  editedAt: string | null;
  allowReposts: boolean;
  viewerReposted: boolean;
  repostCount: number;
  quote: QuotedPost | null;
};

export type PostExtrasRow = {
  fragment_id: string;
  visibility?: string | null;
  edited_at: string | null;
  allow_reposts: boolean | null;
  viewer_reposted: boolean | null;
  repost_count: number | null;
  quote_of: string | null;
  quote_available: boolean | null;
  quote_author_id: string | null;
  quote_username: string | null;
  quote_display_name: string | null;
  quote_avatar_url: string | null;
  quote_title: string | null;
  quote_excerpt: string | null;
  quote_published_at: string | null;
  quote_content_warning: string | null;
  quote_is_nsfw: boolean | null;
};

/** One row of fragment_post_extras() as the card's fields. */
export function extrasFromRow(r: PostExtrasRow): PostExtras {
  let quote: QuotedPost | null = null;
  if (r.quote_of) {
    quote =
      r.quote_available && r.quote_author_id && r.quote_username
        ? {
            id: r.quote_of,
            available: true,
            author: {
              id: r.quote_author_id,
              username: r.quote_username,
              displayName: r.quote_display_name ?? null,
              avatarUrl: r.quote_avatar_url ?? null,
            },
            title: r.quote_title ?? null,
            excerpt: r.quote_excerpt ?? "",
            publishedAt: r.quote_published_at ?? null,
            contentWarning: r.quote_content_warning ?? null,
            isNsfw: !!r.quote_is_nsfw,
          }
        : { id: r.quote_of, available: false };
  }
  return {
    visibility: r.visibility ?? "public",
    editedAt: r.edited_at ?? null,
    allowReposts: r.allow_reposts !== false,
    viewerReposted: !!r.viewer_reposted,
    repostCount: Number(r.repost_count ?? 0),
    quote,
  };
}

/** The extras onto a post (fields the post already has are replaced). */
export function withExtras<T extends object>(post: T, extras: PostExtras | undefined): T & Partial<PostExtras> {
  return extras ? { ...post, ...extras } : post;
}
