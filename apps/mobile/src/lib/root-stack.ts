/**
 * The root stack's gated screens (src/app/_layout.tsx), one per gate, and
 * the href each gate lives at. Pure, for `node --test`.
 *
 * Every Stack.Protected in the root layout carries `redirectTo:
 * gateHref(gate)`. Without it, Expo Router replaces a guarded route (the
 * launch URL "/" is the guarded (app) group) with the first unguarded route
 * in its own sort order: groups, then the shortest name. That was "help",
 * so a signed-out or locked launch opened on "Need help now?" with nothing
 * under it to go back to.
 */
import type { Gate } from "./gate.ts";

/** In the order the root layout declares them. */
export const GATED_SCREENS: readonly { gate: Gate; screen: string }[] = [
  { gate: "sign-in", screen: "sign-in" },
  { gate: "mfa", screen: "mfa" },
  { gate: "lock", screen: "lock" },
  { gate: "setup", screen: "setup" },
  { gate: "age-restricted", screen: "age-restricted" },
  { gate: "restricted", screen: "restricted" },
  { gate: "accept-terms", screen: "accept-terms" },
  { gate: "app", screen: "(app)" },
];

/**
 * Root screens open at some gates. Appeals (F.28), for suspended and banned
 * accounts (the restricted screen's "Appeal this decision"); in the app,
 * Settings opens (app)/appeals, which keeps the bars (F.37). Contact us, a
 * modal, wherever someone may need to write in: not over the PIN lock (the
 * form has the account's name and email) or the two-step screen.
 */
export const SHARED_SCREENS: readonly { screen: string; gates: readonly Gate[]; modal?: boolean }[] = [
  { screen: "appeal", gates: ["restricted"] },
  { screen: "contact", gates: ["sign-in", "setup", "age-restricted", "restricted", "accept-terms", "app"], modal: true },
];

/** Root screens open at every gate: the crisis resources, as a modal. */
export const UNGATED_SCREENS = ["help"] as const;

/** Root screens guarded out at this gate: the other gates' screens and the shared ones not open here. */
export function guardedAt(gate: Gate): Set<string> {
  return new Set([
    ...GATED_SCREENS.filter((s) => s.gate !== gate).map((s) => s.screen),
    ...SHARED_SCREENS.filter((s) => !s.gates.includes(gate)).map((s) => s.screen),
  ]);
}

/** Where the given gate's screen is: the feed for "app", else /<screen>. */
export function gateHref(gate: Gate): "/" | `/${string}` {
  const entry = GATED_SCREENS.find((s) => s.gate === gate);
  if (!entry || entry.gate === "app") return "/";
  return `/${entry.screen}`;
}
