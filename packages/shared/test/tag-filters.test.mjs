// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { addTagError, otherFilteredTags, tagModeFor, tagSlug, withTagMode, TAG_MODE_OPTIONS } from "../src/tag-filters.ts";

test("Show / Collapse / Hide", () => {
  assert.deepEqual(TAG_MODE_OPTIONS.map((o) => o.label), ["Show", "Collapse", "Hide"]);
});

test("slugs match the database's", () => {
  assert.equal(tagSlug("#Late Night"), "late-night");
  assert.equal(tagSlug("  Café__au lait "), "cafe-au-lait");
});

test("setting a mode moves a tag between the lists", () => {
  let lists = withTagMode("spiders", "block", [], []);
  assert.deepEqual(lists, { blocklist: ["spiders"], mutelist: [] });
  lists = withTagMode("spiders", "mute", lists.blocklist, lists.mutelist);
  assert.deepEqual(lists, { blocklist: [], mutelist: ["spiders"] });
  assert.equal(tagModeFor("spiders", lists.blocklist, lists.mutelist), "mute");
  lists = withTagMode("spiders", "allow", lists.blocklist, lists.mutelist);
  assert.deepEqual(lists, { blocklist: [], mutelist: [] });
});

test("adding a typed tag", () => {
  assert.equal(addTagError("Spiders", [], []), null);
  assert.match(addTagError("  ", [], []) ?? "", /Type/);
  assert.match(addTagError("#spiders", ["spiders"], []) ?? "", /already/);
  assert.match(addTagError("!!!", [], []) ?? "", /letters/);
});

test("typed tags are the ones not in the categories", () => {
  assert.deepEqual(otherFilteredTags(new Set(["grief"]), ["grief", "spiders"], ["clowns"]), ["spiders", "clowns"]);
});
