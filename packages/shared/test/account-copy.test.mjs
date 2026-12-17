// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  WHO_CAN_MESSAGE,
  whoCanMessageLabel,
  saveStatusText,
  PUSH_SWITCHES,
  cleanCode,
  codeSentText,
  DELETE_ACCOUNT,
  signOutLabel,
  AGE_RESTRICTED,
  qrSvgFromDataUri,
} from "../src/account-copy.ts";
import { YOUNG_PEOPLE_HELP_LINES } from "../src/crisis-resources.ts";

test("who can message me: Everyone, People I follow, No one", () => {
  assert.deepEqual(WHO_CAN_MESSAGE.map((o) => o.value), ["everyone", "followers", "none"]);
  assert.equal(whoCanMessageLabel("followers"), "People I follow");
});

test("save status lines", () => {
  assert.equal(saveStatusText("idle"), "");
  assert.equal(saveStatusText("saving"), "Saving…");
  assert.match(saveStatusText("error"), /connection/);
});

test("the staff push switch is marked staff only", () => {
  assert.deepEqual(PUSH_SWITCHES.filter((s) => s.staffOnly).map((s) => s.key), ["priority_reports"]);
});

test("sign-in codes: digits only, six at most; the sent line names the expiry", () => {
  assert.equal(cleanCode("12 34-56 78"), "123456");
  assert.equal(codeSentText("a@b.co"), "We sent a 6-digit code to a@b.co. It expires in 1 hour.");
});

test("deleting an account: messages stay, shown as from a deleted account", () => {
  assert.match(DELETE_ACCOUNT.body("sal"), /@sal/);
  assert.match(DELETE_ACCOUNT.body("sal"), /deleted account/);
  assert.equal(signOutLabel("sal", true), "Sign out of @sal");
  assert.equal(signOutLabel("sal", false), "Sign out");
});

test("under 21: the heading ends in a full stop; Kids Helpline first", () => {
  assert.equal(AGE_RESTRICTED.title(21), "Ostracon is for adults 21 and over.");
  assert.equal(YOUNG_PEOPLE_HELP_LINES[0].name, "Kids Helpline");
});

test("settings say exactly what privacy and messaging do (F.30)", async () => {
  const { SETTINGS, PRIVATE_PROFILE_HINT, WHO_CAN_MESSAGE_HINT } = await import("../src/account-copy.ts");
  // What supabase/tests/profile_privacy.test.sql found from a second account.
  assert.equal(SETTINGS.privateProfileHint, PRIVATE_PROFILE_HINT);
  // Mutuals only since F.34 (migration 030).
  assert.equal(SETTINGS.privateProfile, "Photos and reactions for mutuals only");
  assert.equal(PRIVATE_PROFILE_HINT, "Only people you follow back can see your photos and the posts you've reacted to.");
  // People you follow skip the request step (migration 003).
  assert.equal(SETTINGS.whoCanMessageHint, WHO_CAN_MESSAGE_HINT);
  assert.match(WHO_CAN_MESSAGE_HINT, /^Unless you choose No one, people you follow can message you without a request\./);
});

test("two-step QR: the SVG from Supabase's data URI, raw or percent-encoded", () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M0 0h1v1H0z"/></svg>';
  assert.equal(qrSvgFromDataUri(`data:image/svg+xml;utf-8,${svg}`), svg);
  assert.equal(qrSvgFromDataUri(`data:image/svg+xml,${encodeURIComponent(svg)}`), svg);
  assert.equal(qrSvgFromDataUri("data:image/png;base64,AAAA"), null);
  assert.equal(qrSvgFromDataUri("data:image/svg+xml;base64,PHN2Zz4="), null);
  assert.equal(qrSvgFromDataUri("not a uri"), null);
});
