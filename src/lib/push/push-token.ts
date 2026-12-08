/**
 * What POST /api/push/subscribe accepts. Import-free for `node --test`.
 *
 * - `web`: the browser's PushSubscription as JSON (an https endpoint).
 * - `ios` / `android`: an Expo push token, `ExponentPushToken[…]`.
 */

export const PUSH_PLATFORMS = ["web", "ios", "android"] as const;
export type PushPlatform = (typeof PUSH_PLATFORMS)[number];

export const MAX_PUSH_TOKEN_LENGTH = 4096;

export function isPushPlatform(value: unknown): value is PushPlatform {
  return typeof value === "string" && (PUSH_PLATFORMS as readonly string[]).includes(value);
}

const EXPO_TOKEN_RE = /^Expo(nent)?PushToken\[[A-Za-z0-9_\-:.]{10,200}\]$/;

/** null when the token suits the platform, otherwise the error to show. */
export function pushTokenProblem(token: unknown, platform: PushPlatform): string | null {
  if (typeof token !== "string" || !token.trim()) return "Push token is required";
  if (token.length > MAX_PUSH_TOKEN_LENGTH) return "Push token is too long";
  if (platform === "ios" || platform === "android") {
    return EXPO_TOKEN_RE.test(token) ? null : "Expected an Expo push token (ExponentPushToken[…])";
  }
  try {
    const sub = JSON.parse(token) as { endpoint?: unknown };
    if (typeof sub?.endpoint === "string" && sub.endpoint.startsWith("https://")) return null;
  } catch {
    // fall through
  }
  return "Expected a web push subscription";
}
