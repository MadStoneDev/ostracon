// Run with: npm test
// F.36 (audit #10): a post marked Sensitive between the Hot visibility check
// and loading its details isn't sent.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { BOB, fake, seed, req, json } from "../helpers.mjs";

const feeds = { hot: await import("../../app/api/feed/hot/route.ts"), discover: await import("../../app/api/feed/discover/route.ts") };
const { resetHotMemory } = await import("../../lib/server/hot.ts");
const P = (n) => `0f360000-0000-4000-8000-00000000000${n}`;
const post = (n, is_sensitive) => ({
  id: P(n), user_id: BOB, title: null, content: `<p>${n}</p>`, visibility: "public", is_sensitive, is_draft: false,
  deleted_at: null, published_at: new Date(Date.now() - 6e4).toISOString(), profiles: { id: BOB, username: "bob" },
});

beforeEach(() => {
  seed();
  resetHotMemory();
  fake.db.fragments = [post(1, false), post(2, true), post(3, false)];
  const ids = [P(1), P(2), P(3)];
  fake.rpc.hot_candidates = () => ({ data: ids.map((id, i) => ({ id, score: 10 - i })), error: null });
  // The check ran just before post 2 was marked.
  fake.rpc.feed_hot_visible = ({ p_ids }) => ({ data: p_ids, error: null });
  fake.rpc.feed_discover = () => ({ data: ids.map((id, i) => ({ id, published_at: fake.db.fragments[i].published_at, score: 10 - i })), error: null });
});

const load = async (tab) => json(await feeds[tab].GET(req("GET", `/api/feed/${tab}`, { as: "bearer:alice" })));

test("Hot leaves it out; other tabs still show it", async () => {
  assert.deepEqual((await load("hot")).posts.map((p) => p.id), [P(1), P(3)]);
  assert.deepEqual((await load("discover")).posts.map((p) => p.id), [P(1), P(2), P(3)]);
});
