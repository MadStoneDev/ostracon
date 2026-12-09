import { createAdminClient } from "@/utils/supabase/admin";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";

/**
 * Who really wrote a post. A live anonymous post belongs to the placeholder
 * account (fragments.user_id); its author is in fragment_authors, which
 * only the author and the service role can read. Server only: never send
 * ownerId of someone else's anonymous post to a client.
 */
export type PostOwner = {
  id: string;
  ownerId: string;
  isAnonymous: boolean;
  deletedAt: string | null;
  publishedAt: string | null;
};

export async function postOwner(postId: string): Promise<PostOwner | null> {
  const admin = createAdminClient();
  const { data: post } = await admin
    .from("fragments")
    .select("id, user_id, is_anonymous, deleted_at, published_at")
    .eq("id", postId)
    .maybeSingle();
  if (!post) return null;
  let ownerId = post.user_id as string;
  if (isAnonymousAuthor(ownerId)) {
    const { data: author } = await admin
      .from("fragment_authors")
      .select("user_id")
      .eq("fragment_id", postId)
      .maybeSingle();
    if (!author) return null;
    ownerId = author.user_id as string;
  }
  return {
    id: post.id as string,
    ownerId,
    isAnonymous: !!post.is_anonymous,
    deletedAt: (post.deleted_at as string | null) ?? null,
    publishedAt: (post.published_at as string | null) ?? null,
  };
}

/**
 * Real authors of the anonymous posts among these ids (post id → user id).
 * Staff views (/admin) only.
 */
export async function anonymousAuthors(postIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const ids = [...new Set(postIds.filter(Boolean))];
  if (ids.length === 0) return map;
  const { data } = await createAdminClient()
    .from("fragment_authors")
    .select("fragment_id, user_id")
    .in("fragment_id", ids);
  for (const r of data ?? []) map.set(r.fragment_id as string, r.user_id as string);
  return map;
}

/** The current user's anonymous post ids (as the user: RLS shows only theirs). */
export async function myAnonymousPostIds(
  supabase: { from: (t: string) => any }, // eslint-disable-line @typescript-eslint/no-explicit-any
  userId: string,
  limit = 500,
): Promise<string[]> {
  const { data } = await supabase
    .from("fragment_authors")
    .select("fragment_id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return ((data ?? []) as { fragment_id: string }[]).map((r) => r.fragment_id);
}

/**
 * Real authors of the "Anonymous · author" comments among these ids
 * (comment id → user id; migration 008). Staff views (/admin) only: used to
 * act on the account, never shown as the comment's author.
 */
export async function anonymousCommentAuthors(commentIds: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const ids = [...new Set(commentIds.filter(Boolean))];
  if (ids.length === 0) return map;
  const { data } = await createAdminClient()
    .from("comment_authors")
    .select("comment_id, user_id")
    .in("comment_id", ids);
  for (const r of data ?? []) map.set(r.comment_id as string, r.user_id as string);
  return map;
}
