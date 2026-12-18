import { writeRateLimiter, type RateLimiter } from "@/utils/rate-limit";
import { checkCanWrite, cookieWriteContext, type WriteContext } from "@/lib/server/write-auth";

/**
 * The gate for server actions that write, as apiAuth() is for the JSON
 * routes: signed in, not suspended, banned or deactivated, and inside the
 * rate limit. Signed-in clients can't write to any table themselves
 * (migration 034), and the service role skips row-level security, so this is
 * checked before every write. Services that check both themselves (posts,
 * comments, messages, stories) don't need it. Server only.
 */
export async function actionWriter(
  limiter: RateLimiter = writeRateLimiter,
  options: { rateLimitKey?: string; allowNoProfile?: boolean } = {},
): Promise<{ ctx: WriteContext } | { error: string }> {
  const ctx = await cookieWriteContext();
  if (!ctx) return { error: "Not authenticated" };
  const blocked = await checkCanWrite(ctx.userId, { allowNoProfile: options.allowNoProfile });
  if (blocked) return { error: blocked.error };
  const key = options.rateLimitKey ? `${options.rateLimitKey}:${ctx.userId}` : ctx.userId;
  const { success } = await limiter.limit(key);
  if (!success) return { error: "Too many requests. Please slow down." };
  return { ctx };
}
