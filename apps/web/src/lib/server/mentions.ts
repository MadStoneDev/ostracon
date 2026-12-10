import { createAdminClient } from "@/utils/supabase/admin";
import { extractMentions, newMentions } from "@ostracon/shared/mentions";
import { likeExactly } from "@ostracon/shared/usernames";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import type { WriteContext } from "@/lib/server/write-auth";

/**
 * @mentions (F.23). notifyMentions() asks the database to notify the people
 * a post or comment mentions (notify_mentions, migration 022): not across a
 * block either way, not anyone who can't see the post, once per person per
 * post or comment, and from "Anonymous" when the post or comment is.
 * suggestMentions() is the composer's @-autocomplete. Server only.
 */

/**
 * Notify the people mentioned in `content`. On an edit pass the text before
 * it (`previous`): only newly added handles are looked at (the database
 * skips anyone already notified anyway). Never throws.
 */
export async function notifyMentions(opts: {
  writerId: string;
  postId: string;
  commentId?: string | null;
  content: string;
  previous?: string | null;
}): Promise<string[]> {
  const handles =
    opts.previous !== undefined ? newMentions(opts.previous, opts.content) : extractMentions(opts.content);
  if (handles.length === 0) return [];
  try {
    const { data, error } = await createAdminClient().rpc("notify_mentions", {
      p_actor: opts.writerId,
      p_fragment_id: opts.postId,
      p_comment_id: opts.commentId ?? null,
      p_usernames: handles,
    });
    if (error) {
      console.error("[mentions] notify failed:", error);
      return [];
    }
    return ((data ?? []) as unknown[]).map((v) =>
      typeof v === "string" ? v : String((v as Record<string, unknown>)?.notify_mentions ?? ""),
    );
  } catch (error) {
    console.error("[mentions] notify failed:", error);
    return [];
  }
}

export type MentionSuggestion = {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

export const MENTION_SUGGESTIONS = 8;

/**
 * People to suggest after "@": handles (or display names) starting with
 * the query, people you follow first. Never you, the anonymous placeholder,
 * accounts you blocked or that blocked you, or closed accounts.
 */
export async function suggestMentions(ctx: WriteContext, rawQuery: string): Promise<MentionSuggestion[]> {
  const query = rawQuery.trim().replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{0,30}$/.test(query)) return [];
  const admin = createAdminClient();

  const [followsRes, blocksRes] = await Promise.all([
    admin.from("follows").select("following_id").eq("follower_id", ctx.userId).limit(1000),
    admin
      .from("blocked_users")
      .select("blocker_id, blocked_id")
      .or(`blocker_id.eq.${ctx.userId},blocked_id.eq.${ctx.userId}`)
      .limit(1000),
  ]);
  const following = new Set(((followsRes.data ?? []) as { following_id: string }[]).map((r) => r.following_id));
  const blocked = new Set<string>();
  for (const b of (blocksRes.data ?? []) as { blocker_id: string; blocked_id: string }[]) {
    blocked.add(b.blocker_id === ctx.userId ? b.blocked_id : b.blocker_id);
  }

  const columns = "id, username, display_name, avatar_url, account_status";
  type Row = { id: string; username: string; display_name: string | null; avatar_url: string | null; account_status: string | null };
  let rows: Row[] = [];
  if (query === "") {
    // Just "@": people you follow.
    if (following.size > 0) {
      const { data } = await admin
        .from("profiles")
        .select(columns)
        .in("id", [...following].slice(0, 200))
        .order("username")
        .limit(40);
      rows = (data ?? []) as Row[];
    }
  } else {
    const prefix = `${likeExactly(query)}%`;
    const { data } = await admin
      .from("profiles")
      .select(columns)
      .or(`username.ilike.${prefix},display_name.ilike.${prefix}`)
      .order("username")
      .limit(40);
    rows = (data ?? []) as Row[];
  }

  const closed = new Set(["banned", "deactivated", "deleted"]);
  const q = query.toLowerCase();
  return rows
    .filter((r) => r.id !== ctx.userId && !blocked.has(r.id) && !closed.has(r.account_status ?? "active") && r.username)
    .filter((r) => !isAnonymousAuthor(r.id))
    .sort((a, b) => {
      // People you follow, then exact handle, then shorter handles.
      const fa = following.has(a.id) ? 0 : 1;
      const fb = following.has(b.id) ? 0 : 1;
      if (fa !== fb) return fa - fb;
      const ea = a.username.toLowerCase() === q ? 0 : 1;
      const eb = b.username.toLowerCase() === q ? 0 : 1;
      if (ea !== eb) return ea - eb;
      return a.username.length - b.username.length || a.username.localeCompare(b.username);
    })
    .slice(0, MENTION_SUGGESTIONS)
    .map((r) => ({ id: r.id, username: r.username, displayName: r.display_name ?? null, avatarUrl: r.avatar_url ?? null }));
}
