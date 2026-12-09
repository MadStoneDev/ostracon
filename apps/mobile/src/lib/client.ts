/**
 * Which client is calling (api.md › Which client): the native apps send
 * `X-Ostracon-Client: ios` or `android` on every request, so the server
 * applies the app rules (NSFW in the apps, the app's sign-in limits).
 * Pure, for `node --test`.
 */

import type { ClientName } from "@ostracon/shared/api";

export { CLIENT_HEADER, type ClientName } from "@ostracon/shared/api";

/** The header's value for a React Native Platform.OS. */
export function clientName(os: string): ClientName {
  return os === "ios" ? "ios" : "android";
}
