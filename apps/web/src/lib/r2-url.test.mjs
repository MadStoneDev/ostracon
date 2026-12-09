// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { parseR2PublicUrl } from "./r2-url.ts";

const BASE = "https://cdn.example.com";

test("splits our public URLs into bucket and key", () => {
  assert.deepEqual(
    parseR2PublicUrl(`${BASE}/ostracon-images/photos/u1/1700-abc.jpg`, BASE),
    { bucket: "ostracon-images", key: "photos/u1/1700-abc.jpg" },
  );
  assert.deepEqual(
    parseR2PublicUrl(`${BASE}/ostracon-avatars/avatars/u1/a.png?v=2`, `${BASE}/`),
    { bucket: "ostracon-avatars", key: "avatars/u1/a.png" },
  );
});

test("refuses other hosts, buckets and odd keys", () => {
  for (const url of [
    "https://evil.example/ostracon-images/photos/a.jpg",
    `${BASE}.evil.example/ostracon-images/photos/a.jpg`,
    `${BASE}/other-bucket/photos/a.jpg`,
    `${BASE}/ostracon-images/`,
    `${BASE}/ostracon-images`,
    `${BASE}/ostracon-images/photos/../../secret`,
    `${BASE}/ostracon-images/photos//a.jpg`,
    `${BASE}/ostracon-images/%2e%2e/a.jpg`,
    `${BASE}/ostracon-images/%E0%A4%A`,
    "rejected:dm:messages/u1/a.jpg",
  ]) {
    assert.equal(parseR2PublicUrl(url, BASE), null, url);
  }
});

test("no base configured: nothing parses", () => {
  assert.equal(parseR2PublicUrl(`${BASE}/ostracon-images/a/b.jpg`, ""), null);
});
