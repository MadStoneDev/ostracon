/// <reference types="node" />
/**
 * The crisis panel ("help", "Need help now?") is closed at launch, at
 * every gate. Builds the real route tree from src/app with Expo Router's
 * own getRoutes and sortRoutes, then follows what the router does with the
 * launch URL "/" (the (app) group) when the root layout guards it:
 * node_modules/expo-router/build/layouts/GuardContext.js.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Gate } from "./gate.ts";
import { GATED_SCREENS, SHARED_SCREENS, UNGATED_SCREENS, gateHref, guardedAt } from "./root-stack.ts";

type RouteNode = { route: string; type: string; children: RouteNode[]; dynamic: unknown };

const require = createRequire(import.meta.url);
const { getRoutes } = require("expo-router/build/getRoutesCore") as {
  getRoutes: (ctx: unknown, options: unknown) => RouteNode;
};
const { sortRoutesWithInitial } = require("expo-router/build/sortRoutes") as {
  sortRoutesWithInitial: (initial?: string) => (a: RouteNode, b: RouteNode) => number;
};

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
const keys = walk(appDir)
  .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
  .map((f) => "./" + path.relative(appDir, f).split(path.sep).join("/"));
const context = Object.assign(() => ({ default: () => null }), { keys: () => keys, resolve: (k: string) => k, id: "app" });
const tree = getRoutes(context, {
  platform: "android",
  skipGenerated: false,
  importMode: "sync",
  // _sitemap and +not-found, as the router adds them.
  getSystemRoute: ({ route, type }: { route: string; type: string }) => ({ route, type, children: [], dynamic: null }),
});
const root = tree.children;
const layoutSource = readFileSync(path.join(appDir, "_layout.tsx"), "utf8");

const ALL_GATES = GATED_SCREENS.map((s) => s.gate);
const screenFor = (gate: Gate) => GATED_SCREENS.find((s) => s.gate === gate)!.screen;
/** The root route an href lands on ("/" is the feed, in the (app) group). */
const rootRouteFor = (href: string) => (href === "/" ? "(app)" : href.slice(1).split("/")[0]);

/**
 * The root screen a launch at "/" shows. With redirects (Stack.Protected
 * redirectTo), a guarded route goes there; without, the router takes the
 * first unguarded route in its own order (no anchor on the root layout).
 */
function launchScreen(gate: Gate, redirects: boolean): string {
  const guarded = guardedAt(gate);
  const first = rootRouteFor("/");
  if (!guarded.has(first)) return first;
  if (redirects) return rootRouteFor(gateHref(gate));
  const fallback = [...root].sort(sortRoutesWithInitial(undefined)).find((r) => r.type !== "redirect" && !guarded.has(r.route));
  return fallback!.route;
}

test("the launch URL is the feed, in the (app) group", () => {
  const app = root.find((r) => r.route === "(app)");
  const tabs = app?.children.find((r) => r.route === "(tabs)");
  assert.ok(tabs?.children.some((r) => r.route === "index"), "src/app/(app)/(tabs)/index.tsx");
});

test("every root route is a gate's screen or open at every gate", () => {
  const known = new Set<string>([
    ...GATED_SCREENS.map((s) => s.screen),
    ...SHARED_SCREENS.map((s) => s.screen),
    ...UNGATED_SCREENS,
    "_sitemap",
    "+not-found",
  ]);
  for (const r of root) assert.ok(known.has(r.route), `src/app/${r.route}: add it to src/lib/root-stack.ts`);
  for (const s of [...GATED_SCREENS, ...SHARED_SCREENS]) assert.ok(root.some((r) => r.route === s.screen), `${s.screen} has a route`);
});

test("the crisis panel is closed at launch: each gate opens on its own screen", () => {
  for (const gate of ALL_GATES) {
    const screen = launchScreen(gate, true);
    assert.notEqual(screen, "help", `gate ${gate}`);
    assert.equal(screen, screenFor(gate), `gate ${gate}`);
  }
});

test("without the redirects the router would open on help (the F.17 bug)", () => {
  assert.equal(launchScreen("sign-in", false), "help");
  assert.equal(launchScreen("lock", false), "help");
  assert.equal(launchScreen("app", false), "(app)");
});

test("the root layout guards every gate's screen and redirects to the gate", () => {
  assert.match(layoutSource, /GATED_SCREENS\.map\(/);
  assert.match(layoutSource, /<Stack\.Protected[^>]*guard=\{g === gate\}[^>]*redirectTo=\{home\}/);
  assert.match(layoutSource, /const home = gateHref\(g\)/);
  assert.match(layoutSource, /SHARED_SCREENS\.map\(/);
  assert.match(layoutSource, /<Stack\.Protected[^>]*guard=\{gates\.includes\(g\)\}[^>]*redirectTo=\{home\}/);
  // help is the only screen outside the guards.
  const outside = [...layoutSource.matchAll(/<Stack\.Screen name="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(outside, [...UNGATED_SCREENS]);
});

test("the root appeals are for suspended and banned accounts; the app has its own, with the bars", () => {
  assert.equal(guardedAt("restricted").has("appeal"), false);
  const app = root.find((r) => r.route === "(app)");
  assert.ok(app?.children.some((r) => r.route === "appeals/index"), "src/app/(app)/appeals/index.tsx");
  for (const gate of ["app", "sign-in", "mfa", "lock", "setup", "age-restricted", "accept-terms"] as Gate[]) {
    assert.ok(guardedAt(gate).has("appeal"), gate);
  }
  const appeal = root.find((r) => r.route === "appeal");
  assert.ok(appeal?.children.some((r) => r.route === "index"), "src/app/appeal/index.tsx");
});

test("Contact us opens at every gate but the PIN lock and two-step", () => {
  for (const gate of ALL_GATES) assert.equal(guardedAt(gate).has("contact"), gate === "lock" || gate === "mfa", gate);
});

test("gateHref", () => {
  assert.equal(gateHref("app"), "/");
  assert.equal(gateHref("sign-in"), "/sign-in");
  assert.equal(gateHref("accept-terms"), "/accept-terms");
  for (const gate of ALL_GATES) assert.ok(!guardedAt(gate).has(rootRouteFor(gateHref(gate))), `${gate} redirects to an open screen`);
});
