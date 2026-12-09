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
  /** Valkey couldn't be asked: refused anyway (fail closed), but not the caller's fault. */
  unavailable?: boolean;
}

export class RateLimiter {
  readonly prefix: string;
  readonly maxRequests: number;
  readonly windowMs: number;

  constructor(prefix: string, maxRequests: number, windowMs: number) {
    this.prefix = prefix;
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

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
      return { success: false, remaining: 0, unavailable: true };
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

// Native app sign-in (POST /api/auth/otp with client "app"): apps can't run
// Turnstile, so they get stricter limits instead (docs/api.md).
/** App sign-in codes per email address. */
export const appOtpEmailLimiter = new RateLimiter("ratelimit:otp-app-email", 5, 60 * 60_000);
/** App sign-in requests per IP address. */
export const appOtpIpLimiter = new RateLimiter("ratelimit:otp-app-ip", 20, 60 * 60_000);
/** GET /api/search. */
export const searchRateLimiter = new RateLimiter("ratelimit:search", 60, 60_000);
/** Account export and deletion: a few an hour. */
export const accountDataRateLimiter = new RateLimiter("ratelimit:account-data", 5, 60 * 60_000);
/** The App Review sign-in (REVIEW_ACCOUNT_*): attempts with its email, all callers together. */
export const reviewSignInLimiter = new RateLimiter("ratelimit:review-sign-in", 10, 60 * 60_000);
/** Push token registration (the app re-registers every account at launch). */
export const pushRateLimiter = new RateLimiter("ratelimit:push", 30, 60_000);
