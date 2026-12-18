import { createAdminClient } from "@/utils/supabase/admin";
import { messageRateLimiter } from "@/utils/rate-limit";
import { checkCanWrite, failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";
import {
  isMessageReactionKey,
  setStoredReaction,
  summariseMessageReactions,
  toggleStoredReaction,
  type MessageReactionCount,
  type MessageReactionRow,
} from "@ostracon/shared/message-reactions";

/**
 * Message reactions, for the server action (src/actions/message-reaction-actions.ts)
 * and the JSON API (PUT and DELETE /api/messages/:id/reactions/:key). Who
 * may react is asked as the user (accepted members, can_react_to_message());
 * the write, only ever to their own row, uses the service role.
 *
 * Removing is never a DELETE (migration 017): the row keeps an empty list and
 * removed_at, so Realtime sends the change as an UPDATE to members only.
 * Server only.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MessageReactionResult =
  | { success: true; reactions: MessageReactionCount[] }
  | WriteFailure;

/** The message's reactions as the caller sees them (removed rows left out). */
async function messageReactions(ctx: WriteContext, messageId: string): Promise<MessageReactionCount[]> {
  const { data } = await ctx.supabase
    .from("message_reactions")
    .select("message_id, user_id, emojis, removed_at")
    .eq("message_id", messageId)
    .is("removed_at", null);
  return summariseMessageReactions((data ?? []) as MessageReactionRow[], ctx.userId)[messageId] ?? [];
}

/**
 * Turn one reaction on or off for the caller ("toggle" flips it, as the web
 * does). Returns the message's reactions afterwards. Turning off a reaction
 * you don't have is fine (nothing changes).
 */
export async function setMessageReaction(
  ctx: WriteContext,
  messageId: string,
  key: string,
  on: boolean | "toggle",
): Promise<MessageReactionResult> {
  if (typeof messageId !== "string" || !UUID_RE.test(messageId)) {
    return failure("Message not found", 404);
  }
  if (!isMessageReactionKey(key)) {
    return failure("Unknown reaction", 400);
  }

  const { success: allowed } = await messageRateLimiter.limit(ctx.userId);
  if (!allowed) return failure("Too many requests. Please slow down.", 429);
  const blocked = await checkCanWrite(ctx.userId);
  if (blocked) return blocked;

  // Your row, removed or not: reacting again reuses it.
  const { data: existing, error: readError } = await ctx.supabase
    .from("message_reactions")
    .select("emojis, removed_at")
    .eq("message_id", messageId)
    .eq("user_id", ctx.userId)
    .maybeSingle();
  if (readError) {
    console.error("[message reactions] read failed:", readError);
    return failure("Failed to update reaction", 500);
  }
  const stored = existing && !existing.removed_at ? ((existing.emojis as string[] | null) ?? []) : [];
  const next =
    on === "toggle" ? toggleStoredReaction(stored, key) : setStoredReaction(stored, key, on);
  const adding = next.some((s) => !stored.includes(s));

  // Only accepted members of the conversation can react (the database
  // says who they are). Removing needs no check: you can only touch your own row.
  if (adding) {
    const { data: canReact, error } = await ctx.supabase.rpc("can_react_to_message", {
      p_message_id: messageId,
    });
    if (error) {
      console.error("[message reactions] permission check failed:", error);
      return failure("Failed to update reaction", 500);
    }
    if (canReact !== true) return failure("Message not found", 404);
  } else if (!existing) {
    // Nothing to remove: answer with the reactions if you can see the message.
    const { data: canSee } = await ctx.supabase.rpc("can_react_to_message", { p_message_id: messageId });
    if (canSee !== true) return failure("Message not found", 404);
    return { success: true, reactions: await messageReactions(ctx, messageId) };
  }

  const changed = next.length !== stored.length || next.some((s, i) => s !== stored[i]);
  if (changed) {
    // An empty list is a removal: the database sets removed_at (migration 017).
    const { error } = existing
      ? await createAdminClient()
          .from("message_reactions")
          .update({ emojis: next })
          .eq("message_id", messageId)
          .eq("user_id", ctx.userId)
      : await createAdminClient()
          .from("message_reactions")
          .insert({ message_id: messageId, user_id: ctx.userId, emojis: next });
    if (error) {
      console.error("[message reactions] write failed:", error);
      return failure("Failed to update reaction", 500);
    }
  }

  return { success: true, reactions: await messageReactions(ctx, messageId) };
}
