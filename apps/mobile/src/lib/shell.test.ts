/// <reference types="node" />
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FULL_SCREENS, isTabHref, shellFor } from "./shell.ts";

const app = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "app", "(app)");

test("each tab is highlighted on its own screen", () => {
  assert.deepEqual(shellFor(["(app)", "(tabs)"]), { nav: true, onTab: true, tab: "index" });
  for (const tab of ["connect", "messages", "me", "notifications"]) {
    assert.deepEqual(shellFor(["(app)", "(tabs)", tab]), { nav: true, onTab: true, tab });
    assert.ok(existsSync(path.join(app, "(tabs)", `${tab}.tsx`)), tab);
  }
});

test("pushed screens keep the nav, and the tab underneath", () => {
  for (const s of [["settings"], ["settings", "tags"], ["profile", "[username]"], ["profile", "[username]", "followers"], ["post", "[id]"], ["community", "[name]"], ["story", "[id]"], ["support"], ["saved"], ["appeals"]]) {
    assert.deepEqual(shellFor(["(app)", ...s]), { nav: true, onTab: false, tab: undefined }, s.join("/"));
  }
  assert.equal(shellFor(["(app)", "messages", "[id]"]).tab, "messages");
  assert.equal(shellFor(["(app)", "search"]).tab, null);
});

test("the nav hides only for Write, New message, the modals and the chapter reader", () => {
  assert.deepEqual([...FULL_SCREENS].sort(), ["add-account", "messages/new", "report", "story/[id]/[chapterId]", "write"]);
  for (const s of FULL_SCREENS) {
    assert.equal(shellFor(["(app)", ...s.split("/")]).nav, false, s);
    assert.ok(existsSync(path.join(app, `${s}.tsx`)), s);
  }
});

test("the crisis panel over the app changes nothing under it", () => {
  assert.deepEqual(shellFor(["help"]), { nav: true, onTab: false, tab: undefined });
});

test("tab hrefs", () => {
  for (const h of ["/", "/connect", "/connect?tab=discover", "/messages", "/notifications", "/me"]) assert.ok(isTabHref(h), h);
  for (const h of ["/messages/1", "/search", "/profile/sal"]) assert.ok(!isTabHref(h), h);
});
