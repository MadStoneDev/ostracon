/* eslint-disable @typescript-eslint/no-explicit-any -- untyped embeds */
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { getRequestUser } from "@/lib/server/request-user";
import NotificationList from "@/components/notifications/notification-list";
import { ANONYMOUS_AUTHOR_LABEL, ANONYMOUS_LABEL, isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { excerpt, type NotificationItem } from "@ostracon/shared/notifications";
import QuietRefresh from "@/components/system/quiet-refresh";
import { htmlToPlainText } from "@ostracon/shared/search";

/** How many notifications the page loads (grouped reactions count each one). */
const NOTIFICATIONS_LIMIT = 100;

export default async function NotificationsPage() {
  // The user once per request (shared with the layout), alongside the client.
  const [supabase, user] = await Promise.all([createClient(), getRequestUser()]);
  if (!user) redirect("/auth");

  const { data: rows } = await supabase
    .from("notifications")
    .select("id, actor_id, type, fragment_id, comment_id, conversation_id, reaction_key, read, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(NOTIFICATIONS_LIMIT);

  const list = (rows ?? []) as any[];
  const actorIds = [...new Set(list.map((n) => n.actor_id).filter((id) => id && !isAnonymousAuthor(id)))];
  const fragmentIds = [...new Set(list.map((n) => n.fragment_id).filter(Boolean))];
  const commentIds = [
    ...new Set(
      list.filter((n) => ["comment", "reply", "mention"].includes(n.type)).map((n) => n.comment_id).filter(Boolean),
    ),
  ];

  const [actorsRes, postsRes, commentsRes] = await Promise.all([
    actorIds.length
      ? supabase.from("profiles").select("id, username, display_name, avatar_url").in("id", actorIds)
      : Promise.resolve({ data: [] }),
    fragmentIds.length
      ? supabase.from("fragments").select("id, title, content, post_type, story_id").in("id", fragmentIds)
      : Promise.resolve({ data: [] }),
    commentIds.length
      ? supabase.from("fragment_comments").select("id, content").in("id", commentIds)
      : Promise.resolve({ data: [] }),
  ]);

  const actors = new Map(((actorsRes.data ?? []) as any[]).map((p) => [p.id, p]));
  const posts = new Map(((postsRes.data ?? []) as any[]).map((p) => [p.id, p]));
  const comments = new Map(((commentsRes.data ?? []) as any[]).map((c) => [c.id, c]));

  const items: NotificationItem[] = list.map((n) => {
    const actor = n.actor_id ? (actors.get(n.actor_id) ?? null) : null;
    // From an anonymous post it's "Anonymous"; an anonymous post's author
    // commenting on it is "Anonymous · author".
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
      post: post
        ? {
            postType: post.post_type ?? null,
            storyId: post.story_id ?? null,
            excerpt: excerpt(post.title?.trim() || htmlToPlainText(post.content)),
          }
        : null,
      commentExcerpt: comment ? excerpt(htmlToPlainText(comment.content)) : null,
    };
  });

  return (
    <>
      <QuietRefresh token={crypto.randomUUID()} />
      <NotificationList notifications={items} currentUserId={user.id} />
    </>
  );
}
