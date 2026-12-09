// Run with: npm test --workspace packages/shared
import { test } from "node:test";
import assert from "node:assert/strict";
import { hasR2PublicBase, parseR2PublicUrl, r2PublicUrl } from "../src/r2-urls.ts";
import { isOwnUpload, isOwnProfileImageUpload } from "../src/message-rules.ts";

const AV = "https://pub-avatars.r2.dev";
const IM = "https://pub-images.r2.dev";
const PER_BUCKET = { buckets: { "ostracon-avatars": AV, "ostracon-images": IM } };
const U = "11111111-1111-4111-8111-111111111111";

test("a base per bucket: the key goes straight after it", () => {
  assert.equal(r2PublicUrl(PER_BUCKET, "ostracon-avatars", `avatars/${U}/1-a.jpg`), `${AV}/avatars/${U}/1-a.jpg`);
  assert.equal(r2PublicUrl(PER_BUCKET, "ostracon-images", `covers/${U}/1-a.jpg`), `${IM}/covers/${U}/1-a.jpg`);
  assert.deepEqual(parseR2PublicUrl(`${AV}/avatars/${U}/1-a.jpg`, PER_BUCKET), {
    bucket: "ostracon-avatars",
    key: `avatars/${U}/1-a.jpg`,
  });
});

test("a shared base names the bucket in the path (fallback)", () => {
  const shared = "https://cdn.example.com/";
  assert.equal(r2PublicUrl(shared, "ostracon-images", "a/b.jpg"), "https://cdn.example.com/ostracon-images/a/b.jpg");
  assert.equal(r2PublicUrl({ shared, buckets: { "ostracon-avatars": AV } }, "ostracon-images", "a/b.jpg"), "https://cdn.example.com/ostracon-images/a/b.jpg");
  assert.equal(r2PublicUrl("", "ostracon-images", "a/b.jpg"), null);
  assert.equal(hasR2PublicBase({ buckets: { "ostracon-avatars": AV } }, "ostracon-images"), false);
});

test("the F.19 mistake: a bucket's own URL used as the shared base", () => {
  // <avatars r2.dev>/ostracon-avatars/avatars/... is not an object that exists.
  assert.equal(parseR2PublicUrl(`${AV}/ostracon-avatars/avatars/${U}/1.jpg`, PER_BUCKET)?.key, `ostracon-avatars/avatars/${U}/1.jpg`);
  assert.equal(isOwnUpload(`${AV}/ostracon-avatars/avatars/${U}/1.jpg`, PER_BUCKET, "avatars", U, "ostracon-avatars"), false);
});

test("own uploads with per-bucket bases", () => {
  assert.equal(isOwnProfileImageUpload(`${AV}/avatars/${U}/1-a.jpg`, PER_BUCKET, U), true);
  assert.equal(isOwnProfileImageUpload(`${IM}/covers/${U}/1-a.jpg`, PER_BUCKET, U), true);
  // Another host, even with the right path.
  assert.equal(isOwnProfileImageUpload(`https://evil.example/avatars/${U}/1-a.jpg`, PER_BUCKET, U), false);
  assert.equal(isOwnProfileImageUpload(`${AV}/avatars/someone-else/1-a.jpg`, PER_BUCKET, U), false);
  assert.equal(isOwnProfileImageUpload(`${AV}/avatars/${U}/1-a.jpg?x=1`, PER_BUCKET, U), false);
  assert.equal(isOwnProfileImageUpload(`${AV}/avatars/${U}/`, PER_BUCKET, U), false);
  assert.equal(isOwnUpload(`${IM}/messages/${U}/a.jpg`, PER_BUCKET, "messages", U), true);
});
