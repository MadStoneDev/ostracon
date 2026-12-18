import { rpcAs } from "@/lib/server/act-as";
import { after } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { pushNewFollower } from "@/lib/push/events";
import { isAnonymousAuthor } from "@ostracon/shared/anonymous";
import { failure, type WriteContext, type WriteFailure } from "@/lib/server/write-auth";

/**
 * Follow, block and mute, shared by the web's server actions
 * (src/actions/follow-actions.ts, block-actions.ts, mute-actions.ts) and
 * the JSON routes (PUT/DELETE /api/users/:id/follow|block|mute). Writes
 * use the service role (clients can't write, migration 034), always for the
 * caller's own rows. Callers check the account and the rate limit. Server only.
 */

export type RelationResult<T extends Record<string, unknown>> = ({ success: true } & T) | WriteFailure;

/** Self, the anonymous placeholder, or someone who doesn't exist. null: fine. */
async function targetProblem(
  ctx: WriteContext,
  targetId: string,
  verb: "follow" | "block" | "mute",
): Promise<WriteFailure | null> {
  if (targetId === ctx.userId) return failure(`You cannot ${verb} yourself`, 400);
  if (isAnonymousAuthor(targetId)) return failure(`You can't ${verb} an anonymous author`, 400);
  const { data, error } = await createAdminClient()
    .from("profiles")
    .select("id")
    .eq("id", targetId)
    .maybeSingle();
  if (error) {
    console.error(`[relationships] ${verb} target lookup failed:`, error);
    return failure("Something went wrong. Please try again.", 500);
  }
  return data ? null : failure("User not found", 404);
}

/** A block either way between the two; null when it couldn't be read. */
export async function blockCheck(a: string, b: string): Promise<boolean | null> {
  const { data, error } = await createAdminClient()
    .from("blocked_users")
    .select("blocker_id")
    .or(`and(blocker_id.eq.${a},blocked_id.eq.${b}),and(blocker_id.eq.${b},blocked_id.eq.${a})`)
    .limit(1);
  if (error) {
    console.error("[relationships] block lookup failed:", error);
    return null;
  }
  return data.length > 0;
}

/** The same; if it couldn't be read, treated as blocked. */
export async function blockedEitherWay(a: string, b: string): Promise<boolean> {
  return (await blockCheck(a, b)) !== false;
}

export async function follow(ctx: WriteContext, targetId: string): Promise<RelationResult<{ following: true }>> {
  const problem = await targetProblem(ctx, targetId, "follow");
  if (problem) return problem;
  if (await blockedEitherWay(ctx.userId, targetId)) {
    return failure("You can't follow someone you've blocked or who has blocked you", 403);
  }

  const { error } = await createAdminClient().from("follows").insert({
    follower_id: ctx.userId,
    following_id: targetId,
  });
  if (error) {
    // Already following: nothing to do, and no second notification.
    if (error.code === "23505") return { success: true, following: true };
    console.error("Error following user:", error);
    return failure("Failed to follow user", 500);
  }

  // Notify them in the app, and push (after the response).
  await rpcAs(ctx.userId, "create_notification", { p_user_id: targetId, p_type: "follow" });
  const followerId = ctx.userId;
  after(() => pushNewFollower(followerId, targetId));
  return { success: true, following: true };
}

export async function unfollow(ctx: WriteContext, targetId: string): Promise<RelationResult<{ following: false }>> {
  const { error } = await createAdminClient()
    .from("follows")
    .delete()
    .eq("follower_id", ctx.userId)
    .eq("following_id", targetId);
  if (error) {
    console.error("Error unfollowing user:", error);
    return failure("Failed to unfollow user", 500);
  }
  return { success: true, following: false };
}

export async function block(ctx: WriteContext, targetId: string): Promise<RelationResult<{ blocked: true }>> {
  const problem = await targetProblem(ctx, targetId, "block");
  if (problem) return problem;

  const { error } = await createAdminClient().from("blocked_users").insert({
    blocker_id: ctx.userId,
    blocked_id: targetId,
  });
  if (error && error.code !== "23505") {
    console.error("Error blocking user:", error);
    return failure("Failed to block user", 500);
  }

  // Unfollow both ways (also when the block was already there, in case a
  // follow slipped in).
  await createAdminClient().from("follows").delete().eq("follower_id", ctx.userId).eq("following_id", targetId);
  await createAdminClient().from("follows").delete().eq("follower_id", targetId).eq("following_id", ctx.userId);
  return { success: true, blocked: true };
}

export async function unblock(ctx: WriteContext, targetId: string): Promise<RelationResult<{ blocked: false }>> {
  const { error } = await createAdminClient()
    .from("blocked_users")
    .delete()
    .eq("blocker_id", ctx.userId)
    .eq("blocked_id", targetId);
  if (error) {
    console.error("Error unblocking user:", error);
    return failure("Failed to unblock user", 500);
  }
  return { success: true, blocked: false };
}

/** Longest timed mute: a year. Longer than that, mute for good (no hours). */
export const MAX_MUTE_HOURS = 24 * 365;

export async function mute(
  ctx: WriteContext,
  targetId: string,
  hours?: number,
): Promise<RelationResult<{ muted: true; mutedUntil: string | null }>> {
  if (hours !== undefined && (!Number.isFinite(hours) || hours <= 0 || hours > MAX_MUTE_HOURS)) {
    return failure(`hours must be between 1 and ${MAX_MUTE_HOURS}`, 400);
  }
  const problem = await targetProblem(ctx, targetId, "mute");
  if (problem) return problem;

  const mutedUntil = hours ? new Date(Date.now() + hours * 60 * 60 * 1000).toISOString() : null;
  const { error } = await createAdminClient().from("muted_users").insert({
    muter_id: ctx.userId,
    muted_id: targetId,
    muted_until: mutedUntil,
  });
  if (error) {
    if (error.code === "23505") {
      // Already muted: keep the existing mute as it is.
      const { data: existing } = await ctx.supabase
        .from("muted_users")
        .select("muted_until")
        .eq("muter_id", ctx.userId)
        .eq("muted_id", targetId)
        .maybeSingle();
      return {
        success: true,
        muted: true,
        mutedUntil: (existing as { muted_until?: string | null } | null)?.muted_until ?? null,
      };
    }
    console.error("Error muting user:", error);
    return failure("Failed to mute user", 500);
  }
  return { success: true, muted: true, mutedUntil };
}

export async function unmute(ctx: WriteContext, targetId: string): Promise<RelationResult<{ muted: false }>> {
  const { error } = await createAdminClient()
    .from("muted_users")
    .delete()
    .eq("muter_id", ctx.userId)
    .eq("muted_id", targetId);
  if (error) {
    console.error("Error unmuting user:", error);
    return failure("Failed to unmute user", 500);
  }
  return { success: true, muted: false };
}
