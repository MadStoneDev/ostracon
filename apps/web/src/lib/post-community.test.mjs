// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { communityAfterLoading, communityIdToSend, storedCommunity } from "./post-community.ts";

const K = { id: "k1", name: "night-shift", display_name: "Night Shift" };
const OTHER = { id: "k2", name: "other" };

test("editing starts from the post's own community, whatever has loaded", () => {
  assert.deepEqual(storedCommunity({ community_id: "k1", communities: K }), K);
  assert.deepEqual(storedCommunity({ community_id: "k1", communities: [K] }), K);
  // Its name couldn't be read: still sent back.
  assert.equal(communityIdToSend(storedCommunity({ community_id: "k1", communities: null })), "k1");
  assert.equal(communityIdToSend(storedCommunity({ community_id: null })), "");
  assert.equal(communityIdToSend(storedCommunity(undefined)), "");
});

test("the membership list never moves or clears an edit", () => {
  const current = storedCommunity({ community_id: "k1", communities: K });
  for (const loaded of [[], [OTHER], [K, OTHER]]) {
    const after = communityAfterLoading({ current, isEditing: true, picked: false, fromUrl: null, loaded });
    assert.equal(communityIdToSend(after), "k1");
  }
});

test("a new post from a community page: that one, unless the writer picked first", () => {
  const opts = { current: "public", isEditing: false, fromUrl: "k2", loaded: [K, OTHER] };
  assert.equal(communityIdToSend(communityAfterLoading({ ...opts, picked: false })), "k2");
  // The bottom bar's link has its name.
  assert.equal(communityIdToSend(communityAfterLoading({ ...opts, picked: false, fromUrl: "other" })), "k2");
  assert.equal(communityIdToSend(communityAfterLoading({ ...opts, picked: true })), "");
  assert.equal(communityIdToSend(communityAfterLoading({ ...opts, picked: false, loaded: [] })), "");
});
