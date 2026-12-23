// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_PROFILE_PHOTOS,
  canAddPhoto,
  isPhotoOrder,
  isProfilePhotoReportReason,
  movePhoto,
  photoStripShown,
  profilePhotoRefusal,
  profilePhotoReportRisk,
} from "../src/profile-photos.ts";
import { USERNAME_HINT, usernameError, usernameMessage } from "../src/usernames.ts";
import { chatRowPreview, currentMembers, isLeaveNotice, leftGroupText } from "../src/inbox.ts";

test("six photos for everyone", () => {
  assert.equal(MAX_PROFILE_PHOTOS, 6);
});

test("a refusal names the rule broken", () => {
  assert.equal(profilePhotoRefusal(["nudity"]), "This photo can't go on your profile. It breaks our rule: no nudity.");
  assert.match(profilePhotoRefusal(["weapon", "minor"]), /It breaks our rules: no photos with a child in them; and no weapons aimed at people\.$/);
  assert.match(profilePhotoRefusal([]), /Please pick another/);
});

test("reorder: one step at a time, ends stay put, an order must be exactly the photos", () => {
  assert.deepEqual(movePhoto(["a", "b", "c"], "c", -1), ["a", "c", "b"]);
  assert.deepEqual(movePhoto(["a", "b", "c"], "a", -1), ["a", "b", "c"]);
  assert.deepEqual(movePhoto(["a", "b", "c"], "x", 1), ["a", "b", "c"]);
  assert.equal(isPhotoOrder(["b", "a"], ["a", "b"]), true);
  assert.equal(isPhotoOrder(["a", "a"], ["a", "b"]), false);
  assert.equal(isPhotoOrder(["a"], ["a", "b"]), false);
  assert.equal(isPhotoOrder("a,b", ["a", "b"]), false);
});

test("photo reports: a child in a photo goes to the top of the queue", () => {
  assert.equal(profilePhotoReportRisk("minor"), "critical");
  assert.equal(profilePhotoReportRisk("nudity"), "high");
  assert.equal(profilePhotoReportRisk("other"), "medium");
  assert.equal(isProfilePhotoReportReason("impersonation"), true);
  assert.equal(isProfilePhotoReportReason("boring"), false);
});

test("usernames: one wording on web and app (board decision)", () => {
  assert.equal(usernameError(""), "Pick a username.");
  assert.equal(usernameError("ab"), "At least 3 characters.");
  assert.equal(usernameError("admin"), usernameMessage("reserved", "admin"));
  assert.equal(usernameError("good_name"), null);
  assert.equal(usernameMessage("empty", ""), USERNAME_HINT);
});

test("leaving a group: the notice, the preview and who's still in it", () => {
  const notice = { message_type: "system", content: "left", sender_id: "u2", created_at: "2026-12-01T00:00:00Z" };
  assert.equal(isLeaveNotice(notice), true);
  assert.equal(isLeaveNotice({ message_type: "text", content: "left" }), false);
  assert.equal(leftGroupText("Sam"), "Sam left");
  assert.equal(leftGroupText(null), "Someone left");
  // Your own leave notice has no "You:".
  assert.equal(chatRowPreview(notice, "u2", "Sam"), "Sam left");
  assert.deepEqual(
    currentMembers([{ user_id: "a", status: "accepted" }, { user_id: "b", status: "left" }]).map((r) => r.user_id),
    ["a"],
  );
});

test("the photo strip: yours always, anyone else's only with photos (F.38)", () => {
  assert.equal(photoStripShown(true, 0), true);
  assert.equal(photoStripShown(false, 0), false);
  assert.equal(photoStripShown(false, 1), true);
  assert.equal(canAddPhoto(true, 0), true);
  assert.equal(canAddPhoto(true, MAX_PROFILE_PHOTOS), false);
  assert.equal(canAddPhoto(false, 0), false);
  assert.equal(canAddPhoto(false, 2), false);
});
