import type { SupabaseClient } from "@supabase/supabase-js";
import type { Api } from "@/api/http";
import { ANONYMOUS_AUTHOR_LABEL, ANONYMOUS_LABEL, isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { excerpt, type NotificationItem } from "@ostracon/shared/notifications";
import { htmlToPlainText } from "@ostracon/shared/search";

export const NOTIFICATIONS_LIMIT = 100;

/** The account's notifications, filled in as the web's page does. */
export async function loadNotifications(supabase: SupabaseClient, userId: string): Promise<NotificationItem[]> {
  const { data: rows } = await supabase
    .from("notifications")
    .select("id, actor_id, type, fragment_id, comment_id, conversation_id, reaction_key, read, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(NOTIFICATIONS_LIMIT);
  const list = (rows ?? []) as NotificationItem[];
  const actorIds = [...new Set(list.map((n) => n.actor_id).filter((id): id is string => !!id && !isAnonymousAuthor(id)))];
  const fragmentIds = [...new Set(list.map((n) => n.fragment_id).filter((x): x is string => !!x))];
  const commentIds = [
    ...new Set(list.filter((n) => ["comment", "reply", "mention"].includes(n.type)).map((n) => n.comment_id).filter((x): x is string => !!x)),
  ];
  const [actorsRes, postsRes, commentsRes] = await Promise.all([
    actorIds.length ? supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", actorIds) : Promise.resolve({ data: [] }),
    fragmentIds.length ? supabase.from("fragments").select("id, title, content, post_type, story_id").in("id", fragmentIds) : Promise.resolve({ data: [] }),
    commentIds.length ? supabase.from("fragment_comments").select("id, content").in("id", commentIds) : Promise.resolve({ data: [] }),
  ]);
  type A = { id: string; username: string; display_name: string | null; avatar_url: string | null };
  type P = { id: string; title: string | null; content: string | null; post_type: string | null; story_id: string | null };
  const actors = new Map(((actorsRes.data ?? []) as A[]).map((p) => [p.id, p]));
  const posts = new Map(((postsRes.data ?? []) as P[]).map((p) => [p.id, p]));
  const comments = new Map(((commentsRes.data ?? []) as { id: string; content: string }[]).map((c) => [c.id, c]));
  return list.map((n) => {
    const actor = n.actor_id ? (actors.get(n.actor_id) ?? null) : null;
    const actorName = isAnonymousAuthor(n.actor_id)
      ? n.comment_id
        ? ANONYMOUS_AUTHOR_LABEL
        : ANONYMOUS_LABEL
      : actor
        ? actor.display_name?.trim() || `@${actor.username}`
        : "Someone";
    const post = n.fragment_id ? posts.get(n.fragment_id) : null;
    const comment = n.comment_id ? comments.get(n.comment_id) : null;
    return {
      ...n,
      actor: actor ? { username: actor.username, display_name: actor.display_name, avatar_url: actor.avatar_url } : null,
      actorName,
      post: post ? { postType: post.post_type ?? null, storyId: post.story_id ?? null, excerpt: excerpt(post.title?.trim() || htmlToPlainText(post.content)) } : null,
      commentExcerpt: comment ? excerpt(htmlToPlainText(comment.content)) : null,
    };
  });
}

/** Best effort, as reading a list shouldn't fail on it. */
export async function markRead(api: Api, ids: string[]): Promise<void> {
  const clean = ids.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 200);
  if (!clean.length) return;
  await api.post("/api/notifications/read", { ids: clean }).catch(() => undefined);
}

export async function markAllRead(api: Api): Promise<void> {
  await api.post("/api/notifications/read", { all: true }).catch(() => undefined);
}
