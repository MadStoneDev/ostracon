/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanDisplayName, displayNameError, profilePatch, setupBody, setupErrorField } from "./profile-form.ts";
import { usernameError } from "./gate.ts";

test("usernames are 3 to 30 letters, numbers or underscores, not reserved", () => {
  // The shared wording (packages/shared/src/usernames.ts), as on the web.
  assert.equal(usernameError("ab"), "At least 3 characters.");
  assert.equal(usernameError("abc"), null);
  assert.equal(usernameError("a".repeat(30)), null);
  assert.equal(usernameError("a".repeat(31)), "30 characters at most.");
  assert.equal(usernameError("sal-x"), "Letters, numbers and underscores only.");
  assert.equal(usernameError("Admin"), "@Admin isn't available. Try another.");
});

test("display names are one trimmed line of up to 40 characters", () => {
  assert.equal(cleanDisplayName("  Sal\nBrown  "), "Sal Brown");
  assert.equal(displayNameError("x".repeat(40)), null);
  assert.ok(displayNameError("x".repeat(41)));
});

test("edits send only what changed; emptied fields clear", () => {
  const before = { displayName: "Sal", bio: "Hi" };
  assert.deepEqual(profilePatch(before, { displayName: "Sal ", bio: "Hi" }), { patch: {} });
  assert.deepEqual(profilePatch(before, { displayName: "Sally", bio: "Hi" }), { patch: { displayName: "Sally" } });
  assert.deepEqual(profilePatch(before, { displayName: "", bio: "" }), { patch: { displayName: null, bio: null } });
  assert.ok("error" in profilePatch(before, { displayName: "Sal", bio: "x".repeat(501) }));
});

test("setup sends the Terms acceptance and leaves out empty extras", () => {
  assert.deepEqual(setupBody({ username: " sal ", displayName: " ", dateOfBirth: "1990-01-02", bio: "" }), {
    username: "sal",
    dateOfBirth: "1990-01-02",
    acceptedTerms: true,
  });
  assert.deepEqual(setupBody({ username: "sal", displayName: "Sal", dateOfBirth: "1990-01-02", bio: " hi " }), {
    username: "sal",
    displayName: "Sal",
    dateOfBirth: "1990-01-02",
    bio: "hi",
    acceptedTerms: true,
  });
});

test("setup refusals land on the right field", () => {
  assert.equal(setupErrorField(400, { code: "reserved" }), "username");
  assert.equal(setupErrorField(409, { code: "taken" }), "username");
  assert.equal(setupErrorField(403, { code: "age_restricted", underAge: true }), "age");
  assert.equal(setupErrorField(400, { error: "That display name can't be used." }), "displayName");
  assert.equal(setupErrorField(400, { error: "Enter a valid date of birth." }), "dob");
  assert.equal(setupErrorField(500, {}), "form");
});
