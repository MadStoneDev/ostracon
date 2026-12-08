import { getRedis } from "@/utils/redis/client";

/**
 * Sliding-window rate limiter backed by Valkey (Redis protocol).
 *
 * Each identifier gets a sorted set of request timestamps; entries older than
 * the window are dropped and the request is admitted only if fewer than
 * `limit` remain. The check-and-record is a single Lua script, so it is atomic.
 *
 * Fail closed: if Valkey is unreachable or errors, `limit()` returns
 * `{ success: false }` and the caller refuses the request.
 */

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local member = ARGV[3]

local t = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

redis.call('ZREMRANGEBYSCORE', key, '-inf', now - window)
local count = redis.call('ZCARD', key)
if count < limit then
  redis.call('ZADD', key, now, member)
  redis.call('PEXPIRE', key, window)
  return {1, limit - count - 1}
end
redis.call('PEXPIRE', key, window)
return {0, 0}
`;

export interface RateLimitResult {
  success: boolean;
  remaining: number;
}

export class RateLimiter {
  constructor(
    private readonly prefix: string,
    private readonly maxRequests: number,
    private readonly windowMs: number,
  ) {}

  async limit(identifier: string): Promise<RateLimitResult> {
    try {
      const member = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const [allowed, remaining] = (await getRedis().eval(
        SLIDING_WINDOW_SCRIPT,
        1,
        `${this.prefix}:${identifier}`,
        this.maxRequests,
        this.windowMs,
        member,
      )) as [number, number];
      return { success: allowed === 1, remaining };
    } catch (error) {
      console.error(`[rate-limit] ${this.prefix} check failed, refusing:`, error);
      return { success: false, remaining: 0 };
    }
  }
}

export const authRateLimiter = new RateLimiter("ratelimit:auth", 5, 60_000);
export const writeRateLimiter = new RateLimiter("ratelimit:write", 20, 60_000);
export const messageRateLimiter = new RateLimiter("ratelimit:message", 30, 60_000);
export const pinRateLimiter = new RateLimiter("ratelimit:pin", 5, 60_000);
/** Story reading progress (saved while scrolling, so more generous). */
export const readingRateLimiter = new RateLimiter("ratelimit:reading", 60, 60_000);
export const communityRateLimiter = new RateLimiter("ratelimit:community", 10, 60_000);
/** Contact form: per IP and per email address. */
export const supportRateLimiter = new RateLimiter("ratelimit:support", 3, 10 * 60_000);
