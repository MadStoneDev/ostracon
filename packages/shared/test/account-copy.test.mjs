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
