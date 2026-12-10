// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  chooseFeedTab,
  decodeCursor,
  discoverScore,
  encodeCursor,
  feedPageSize,
  isFeedTab,
} from "../src/feeds.ts";
import {
  ANONYMOUS_AUTHOR_LABEL,
  ANONYMOUS_USER_ID,
  anonymousCommentLabel,
} from "../src/anonymous.ts";

const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

test("default tab: Following from 5 follows or 1 community, else Discover", () => {
  assert.equal(chooseFeedTab(null, 0, 0), "discover");
  assert.equal(chooseFeedTab(null, 4, 0), "discover");
  assert.equal(chooseFeedTab(null, 5, 0), "following");
  assert.equal(chooseFeedTab(null, 0, 1), "following");
  assert.equal(chooseFeedTab(undefined, 12, 3), "following");
});

test("default tab: the last tab picked wins; junk is ignored", () => {
  assert.equal(chooseFeedTab("discover", 50, 5), "discover");
  assert.equal(chooseFeedTab("following", 0, 0), "following");
  assert.equal(chooseFeedTab("trending", 0, 0), "discover");
  assert.equal(isFeedTab("following"), true);
  assert.equal(isFeedTab("For You"), false);
  assert.equal(isFeedTab(undefined), false);
});

test("page size: 1 to 50, default 20", () => {
  assert.equal(feedPageSize(null), 20);
  assert.equal(feedPageSize("abc"), 20);
  assert.equal(feedPageSize("0"), 20);
  assert.equal(feedPageSize("-3"), 20);
  assert.equal(feedPageSize("7"), 7);
  assert.equal(feedPageSize("500"), 50);
});

test("cursors round-trip, per tab", () => {
  const f = { t: "following", publishedAt: "2026-12-08T01:02:03.456+00:00", id: ID };
  const d = { t: "discover", asOf: "2026-12-08T01:00:00.000Z", score: 0.0123456789012345, id: ID };
  assert.deepEqual(decodeCursor(encodeCursor(f), "following"), f);
  assert.deepEqual(decodeCursor(encodeCursor(d), "discover"), d);
  // URL-safe: no +, / or =.
  assert.match(encodeCursor(d), /^[A-Za-z0-9_-]+$/);
  // Another tab's cursor isn't accepted.
  assert.equal(decodeCursor(encodeCursor(f), "discover"), null);
  assert.equal(decodeCursor(encodeCursor(d), "following"), null);
});

test("cursors: malformed ones are ignored (start from the top)", () => {
  assert.equal(decodeCursor(null, "following"), null);
  assert.equal(decodeCursor("", "following"), null);
  assert.equal(decodeCursor("not base64 !!", "following"), null);
  assert.equal(decodeCursor(btoa("[1,2]"), "following"), null);
  assert.equal(decodeCursor(btoa(JSON.stringify({ t: "f", p: "yesterday", i: ID })), "following"), null);
  assert.equal(decodeCursor(btoa(JSON.stringify({ t: "f", p: "2026-12-08T00:00:00Z", i: "1; drop" })), "following"), null);
  assert.equal(
    decodeCursor(btoa(JSON.stringify({ t: "d", a: "2026-12-08T00:00:00Z", s: "1", i: ID })), "discover"),
    null,
  );
  assert.equal(decodeCursor("x".repeat(401), "following"), null);
});

test("discover score: engagement helps, age decays, fresh posts still rank", () => {
  const now = "2026-12-08T12:00:00Z";
  const hoursAgo = (h) => new Date(Date.parse(now) - h * 3_600_000).toISOString();
  // No engagement: newer ranks higher (not a tie at zero).
  assert.ok(discoverScore(0, 0, hoursAgo(1), now) > discoverScore(0, 0, hoursAgo(5), now));
  assert.ok(discoverScore(0, 0, hoursAgo(5), now) > 0);
  // Same age: comments count more than reactions.
  assert.ok(discoverScore(0, 1, hoursAgo(3), now) > discoverScore(1, 0, hoursAgo(3), now));
  // Light: a lot of engagement beats a little freshness...
  assert.ok(discoverScore(20, 5, hoursAgo(24), now) > discoverScore(0, 0, hoursAgo(1), now));
  // ...but a few likes a week ago don't beat a new post.
  assert.ok(discoverScore(2, 0, hoursAgo(160), now) < discoverScore(0, 0, hoursAgo(1), now));
  // The exact formula (matches public.discover_score in migration 008).
  assert.equal(discoverScore(2, 1, hoursAgo(2), now), (1 + 6 + 5) / Math.pow(4, 1.5));
  // Future-dated posts count as brand new.
  assert.equal(discoverScore(0, 0, hoursAgo(-1), now), 1 / Math.pow(2, 1.5));
});

test("anonymous author's comments read 'Anonymous · author'", () => {
  assert.equal(ANONYMOUS_AUTHOR_LABEL, "Anonymous · author");
  assert.equal(anonymousCommentLabel(ANONYMOUS_USER_ID), "Anonymous · author");
  assert.equal(anonymousCommentLabel(ID), null);
  assert.equal(anonymousCommentLabel(null), null);
});

// F.23: Hot
import { FEED_TAB_OPTIONS, HOT_TAB_NOTE, hotScore } from "../src/feeds.ts";

test("tabs: Following, Hot, Discover", () => {
  assert.deepEqual(FEED_TAB_OPTIONS.map((t) => t.label), ["Following", "Hot", "Discover"]);
  assert.equal(isFeedTab("hot"), true);
  assert.equal(chooseFeedTab("hot", 0, 0), "hot");
  assert.match(HOT_TAB_NOTE, /24 hours/);
});

test("hot score: reactions and comments, decaying with age, as hot_score()", () => {
  const now = "2026-12-11T12:00:00Z";
  assert.equal(hotScore(0, 0, now, now), 0);
  // (3 + 5) / (2 + 2)^1.5 = 1
  assert.equal(hotScore(1, 1, "2026-12-11T10:00:00Z", now), 1);
  assert.ok(hotScore(5, 0, "2026-12-11T11:00:00Z", now) > hotScore(5, 0, "2026-12-10T12:00:00Z", now));
  // A comment counts for more than a reaction.
  assert.ok(hotScore(0, 1, now, now) > hotScore(1, 0, now, now));
  // Never negative for a future time.
  assert.ok(hotScore(1, 0, "2026-12-11T13:00:00Z", now) > 0);
});

test("cursors: Hot round-trips and stays on its tab", () => {
  const c = { t: "hot", asOf: "2026-12-11T12:00:00.000Z", score: 0.123456789, id: "f2f2f2f2-0000-0000-0000-000000022001" };
  const raw = encodeCursor(c);
  assert.deepEqual(decodeCursor(raw, "hot"), c);
  assert.equal(decodeCursor(raw, "discover"), null);
  assert.equal(decodeCursor(raw, "following"), null);
  const d = encodeCursor({ ...c, t: "discover" });
  assert.equal(decodeCursor(d, "hot"), null);
});
