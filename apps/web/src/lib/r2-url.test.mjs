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

test("per-bucket addresses from the environment win over the shared base", async () => {
  const { r2PublicBases, r2PublicUrl, r2PublicHosts } = await import("./r2-url.ts");
  const env = {
    NEXT_PUBLIC_R2_PUBLIC_URL: "https://pub-avatars.r2.dev",
    NEXT_PUBLIC_R2_AVATARS_URL: "https://pub-avatars.r2.dev",
    NEXT_PUBLIC_R2_IMAGES_URL: "https://pub-images.r2.dev/",
  };
  const bases = r2PublicBases(env);
  assert.equal(r2PublicUrl(bases, "ostracon-avatars", "avatars/u1/a.jpg"), "https://pub-avatars.r2.dev/avatars/u1/a.jpg");
  assert.equal(r2PublicUrl(bases, "ostracon-images", "covers/u1/a.jpg"), "https://pub-images.r2.dev/covers/u1/a.jpg");
  assert.deepEqual(parseR2PublicUrl("https://pub-images.r2.dev/covers/u1/a.jpg", bases), {
    bucket: "ostracon-images",
    key: "covers/u1/a.jpg",
  });
  assert.deepEqual(r2PublicHosts(env).sort(), ["pub-avatars.r2.dev", "pub-images.r2.dev"]);
  // Only the shared base: the bucket goes in the path, as before.
  assert.equal(
    r2PublicUrl(r2PublicBases({ NEXT_PUBLIC_R2_PUBLIC_URL: "https://cdn.example.com" }), "ostracon-images", "a/b.jpg"),
    "https://cdn.example.com/ostracon-images/a/b.jpg",
  );
});
