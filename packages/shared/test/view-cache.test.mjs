// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  ViewCache,
  isFresh,
  isPersistable,
  parseSnapshot,
  patchPostEverywhere,
  serialiseSnapshot,
} from "../src/view-cache.ts";

test("entries are kept per account", () => {
  const c = new ViewCache();
  c.set("a", "feed:following", [1], 10);
  assert.deepEqual(c.get("a", "feed:following"), { data: [1], at: 10 });
  assert.equal(c.get("b", "feed:following"), undefined);
});

test("wipe removes one account only and tells its listeners", () => {
  const c = new ViewCache();
  c.set("a", "x", 1);
  c.set("b", "x", 2);
  let heard = 0;
  c.subscribe("a", "x", () => heard++);
  const changes = [];
  c.onChange((acct, key) => changes.push([acct, key]));
  c.wipe("a");
  assert.equal(c.get("a", "x"), undefined);
  assert.equal(c.get("b", "x").data, 2);
  assert.equal(heard, 1);
  assert.deepEqual(changes.at(-1), ["a", null]);
});

test("least recently used entries go first", () => {
  const c = new ViewCache({ maxEntries: 2 });
  c.set("a", "one", 1);
  c.set("a", "two", 2);
  c.set("a", "one", 11); // used again
  c.set("a", "three", 3);
  assert.deepEqual(c.keys("a").sort(), ["one", "three"]);
});

test("messages and conversations never go to disk", () => {
  assert.equal(isPersistable("inbox"), false);
  assert.equal(isPersistable("conversation:abc"), false);
  assert.equal(isPersistable("messages:abc"), false);
  assert.equal(isPersistable("feed:following"), true);
  assert.equal(isPersistable("notifications"), true);
  const c = new ViewCache();
  c.set("a", "inbox", { chats: ["secret"] }, 1);
  c.set("a", "conversation:1", ["hi"], 1);
  c.set("a", "post:1", { id: "1" }, 1);
  const snap = c.snapshot("a");
  assert.deepEqual(Object.keys(snap.entries), ["post:1"]);
  assert.ok(!serialiseSnapshot(snap).includes("secret"));
});

test("a snapshot round-trips, and memory wins over disk", () => {
  const c = new ViewCache();
  c.set("a", "post:1", { id: "1", v: "disk" }, 5);
  c.set("a", "post:2", { id: "2" }, 6);
  const text = serialiseSnapshot(c.snapshot("a"));
  const d = new ViewCache();
  d.set("a", "post:1", { id: "1", v: "memory" }, 9);
  d.hydrate("a", parseSnapshot(text));
  assert.equal(d.get("a", "post:1").data.v, "memory");
  assert.deepEqual(d.get("a", "post:2"), { data: { id: "2" }, at: 6 });
});

test("hydrate drops memory-only keys from an old file", () => {
  const c = new ViewCache();
  c.hydrate("a", { v: 1, entries: { inbox: { data: 1, at: 1 }, "post:1": { data: 2, at: 1 } } });
  assert.deepEqual(c.keys("a"), ["post:1"]);
});

test("parseSnapshot refuses junk", () => {
  assert.equal(parseSnapshot(null), null);
  assert.equal(parseSnapshot("not json"), null);
  assert.equal(parseSnapshot('{"v":99,"entries":{}}'), null);
  assert.deepEqual(parseSnapshot('{"v":1,"entries":{"k":{"data":1,"at":"x"},"j":{"data":2,"at":3}}}').entries, {
    j: { data: 2, at: 3 },
  });
});

test("isFresh", () => {
  assert.equal(isFresh(undefined, 100, 10), false);
  assert.equal(isFresh({ data: 1, at: 95 }, 100, 10), true);
  assert.equal(isFresh({ data: 1, at: 80 }, 100, 10), false);
  assert.equal(isFresh({ data: 1, at: 200 }, 100, 10), false); // clock moved back
});

test("dedupe shares one request per key", async () => {
  const c = new ViewCache();
  let calls = 0;
  const run = () => {
    calls++;
    return new Promise((r) => setTimeout(() => r(calls), 5));
  };
  const [x, y] = await Promise.all([c.dedupe("a", "k", run), c.dedupe("a", "k", run)]);
  assert.equal(calls, 1);
  assert.equal(x, y);
  assert.equal(c.isLoading("a", "k"), false);
  await c.dedupe("a", "k", run);
  assert.equal(calls, 2);
});

test("update keeps the fetch time", () => {
  const c = new ViewCache();
  c.set("a", "k", 1, 7);
  c.update("a", "k", (n) => n + 1);
  assert.deepEqual(c.get("a", "k"), { data: 2, at: 7 });
});

test("patchPostEverywhere changes a post in every shape", () => {
  const c = new ViewCache();
  const post = (id, n) => ({ id, reactions: { n } });
  c.set("a", "post:1", post("1", 0));
  c.set("a", "feed:following", { items: [post("1", 0), post("2", 0)], pending: { items: [post("1", 0)], cursor: null } });
  c.set("a", "list", [post("1", 0)]);
  c.set("a", "other", { id: "1" }); // not a post
  c.set("b", "post:1", post("1", 0));
  patchPostEverywhere(c, "a", "1", (p) => ({ ...p, reactions: { n: 5 } }));
  assert.equal(c.get("a", "post:1").data.reactions.n, 5);
  assert.equal(c.get("a", "feed:following").data.items[0].reactions.n, 5);
  assert.equal(c.get("a", "feed:following").data.items[1].reactions.n, 0);
  assert.equal(c.get("a", "feed:following").data.pending.items[0].reactions.n, 5);
  assert.equal(c.get("a", "list").data[0].reactions.n, 5);
  assert.deepEqual(c.get("a", "other").data, { id: "1" });
  assert.equal(c.get("b", "post:1").data.reactions.n, 0);
});

test("removePostEverywhere takes a post out of every list", async () => {
  const { removePostEverywhere } = await import("../src/view-cache.ts");
  const c = new ViewCache();
  const post = (id) => ({ id, reactions: {} });
  c.set("a", "post:1", post("1"));
  c.set("a", "comments:1", []);
  c.set("a", "feed:following", {
    items: [post("1"), post("2")],
    cursor: null,
    pending: { items: [post("0"), post("1")], cursor: null },
    newCount: 1,
  });
  c.set("a", "list", [post("1"), post("3")]);
  removePostEverywhere(c, "a", "1");
  assert.equal(c.get("a", "post:1"), undefined);
  assert.equal(c.get("a", "comments:1"), undefined);
  const feed = c.get("a", "feed:following").data;
  assert.deepEqual(feed.items.map((p) => p.id), ["2"]);
  assert.deepEqual(feed.pending.items.map((p) => p.id), ["0"]);
  assert.equal(feed.newCount, 1);
  assert.deepEqual(c.get("a", "list").data.map((p) => p.id), ["3"]);
});

test("F.36: a post marked Sensitive leaves every cached Hot list, and only those", async () => {
  const { evictFromHot, evictSensitive } = await import("../src/view-cache.ts");
  const post = (id, isSensitive = false) => ({ id, isSensitive, reactions: {} });
  const view = () => ({ items: [post("1"), post("2")], cursor: "c", pending: { items: [post("0"), post("1")], cursor: null }, newCount: 1 });
  const ids = (c, account, key) => c.get(account, key).data.items.map((p) => p.id);
  const make = () => {
    const c = new ViewCache();
    for (const account of ["a", "b"]) for (const tab of ["hot", "discover"]) c.set(account, `feed:${tab}`, view());
    c.set("a", "post:1", post("1"));
    return c;
  };
  let c = make();
  evictFromHot(c, "1");
  for (const account of ["a", "b"]) {
    assert.deepEqual(ids(c, account, "feed:hot"), ["2"], account);
    assert.deepEqual(c.get(account, "feed:hot").data.pending.items.map((p) => p.id), ["0"]);
    assert.equal(c.get(account, "feed:hot").data.newCount, 1);
    assert.deepEqual(ids(c, account, "feed:discover"), ["1", "2"]);
  }
  assert.ok(c.get("a", "post:1"));

  // Updating a post in place with a Sensitive copy does it too.
  c = make();
  patchPostEverywhere(c, "a", "1", () => post("1", true));
  assert.deepEqual(ids(c, "a", "feed:hot"), ["2"]);
  assert.equal(c.get("a", "feed:discover").data.items[0].isSensitive, true);

  // And so does seeing it anywhere (another tab's page, its own screen).
  c = make();
  evictSensitive(c, [post("1", true), post("2")]);
  assert.deepEqual(ids(c, "b", "feed:hot"), ["2"]);
});
