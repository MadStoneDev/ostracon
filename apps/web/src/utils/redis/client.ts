import Redis from "ioredis";

/**
 * Shared Redis-protocol client (self-hosted Valkey) configured via REDIS_URL,
 * e.g. redis://default:password@valkey:6379/0 (use rediss:// for TLS).
 *
 * Callers must treat any thrown error as "Valkey unavailable" and fail closed.
 * Commands time out quickly rather than hanging a request while Valkey is down.
 */

const globalForRedis = globalThis as unknown as { __ostraconRedis?: Redis };

export function getRedis(): Redis {
  if (globalForRedis.__ostraconRedis) return globalForRedis.__ostraconRedis;

  const url = process.env.REDIS_URL;
  if (!url) {
    throw new Error("REDIS_URL is not set");
  }

  const client = new Redis(url, {
    connectTimeout: 5_000,
    commandTimeout: 2_000,
    maxRetriesPerRequest: 1,
    // Keep reconnecting in the background with a capped backoff.
    retryStrategy: (times) => Math.min(times * 200, 5_000),
  });

  // Without a listener, connection errors are emitted as unhandled events.
  client.on("error", (err) => {
    console.error("[redis] connection error:", err.message);
  });

  globalForRedis.__ostraconRedis = client;
  return client;
}
