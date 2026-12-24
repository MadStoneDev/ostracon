/**
 * Ostracon+ perks: GET /api/me/entitlements answers
 * `{ "plus": true, "features": ["schedule", "pins"] }`. Used to hide what the
 * account can't use; the server enforces each perk anyway (`plus_required`).
 * Pure, for `node --test`.
 */

import type { PlusPerk } from "@ostracon/shared/plus-perks";

/** The perks the server can say yes to (the badge isn't one of them). */
export type Feature = NonNullable<PlusPerk["feature"]>;

export type Entitlements = { plus: boolean; features: string[] };

/** Until the answer arrives, or when it fails: no perks. */
export const NO_ENTITLEMENTS: Entitlements = { plus: false, features: [] };

export function parseEntitlements(body: unknown): Entitlements {
  if (!body || typeof body !== "object") return NO_ENTITLEMENTS;
  const b = body as Record<string, unknown>;
  return {
    plus: b.plus === true,
    features: Array.isArray(b.features) ? b.features.filter((f): f is string => typeof f === "string") : [],
  };
}

export function canUse(e: Entitlements, feature: Feature): boolean {
  return e.features.includes(feature);
}
