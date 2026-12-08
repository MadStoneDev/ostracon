/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { isPrompt, PromptQueue, refusalOf, termsAcceptBody } from "./refusal.ts";

test("two-step and Terms refusals are recognised, with the Terms versions", () => {
  assert.deepEqual(refusalOf(403, { error: "x", code: "mfa_required" }), { code: "mfa_required" });
  assert.deepEqual(refusalOf(403, { code: "terms_required", termsVersion: "2026-12-08", privacyVersion: "2026-12-08", acceptAt: "/api/account/terms" }), {
    code: "terms_required",
    termsVersion: "2026-12-08",
    privacyVersion: "2026-12-08",
  });
  assert.deepEqual(refusalOf(403, { code: "terms_required" }), { code: "terms_required", termsVersion: null, privacyVersion: null });
});

test("account-status refusals ask for the gate again; anything else isn't a refusal", () => {
  for (const code of ["suspended", "banned", "deactivated", "setup_required", "age_restricted"]) {
    const r = refusalOf(403, { code });
    assert.equal(r?.code, "gate");
    assert.equal(isPrompt(r!), false);
  }
  assert.equal(refusalOf(403, { code: "plus_required" }), null, "a perk, not the account");
  assert.equal(refusalOf(403, { error: "Not your post" }), null);
  assert.equal(refusalOf(401, { code: "mfa_required" }), null, "only 403s");
  assert.equal(refusalOf(403, null), null);
});

test("the first refusal opens the prompt; the rest wait on it; settling answers all", async () => {
  const q = new PromptQueue();
  const a = q.join({ code: "mfa_required" });
  const b = q.join({ code: "terms_required", termsVersion: null, privacyVersion: null });
  assert.equal(a.opened, true);
  assert.equal(b.opened, false);
  assert.deepEqual(q.current, { code: "mfa_required" });
  assert.equal(q.size, 2);
  q.settle(true);
  assert.deepEqual(await Promise.all([a.done, b.done]), [true, true]);
  assert.equal(q.current, null);
  const c = q.join({ code: "mfa_required" });
  assert.equal(c.opened, true, "a new prompt after settling");
  q.settle(false);
  assert.equal(await c.done, false);
});

test("Terms are accepted only with both versions", () => {
  assert.deepEqual(termsAcceptBody({ termsVersion: "a", privacyVersion: "b" }), { termsVersion: "a", privacyVersion: "b" });
  assert.equal(termsAcceptBody({ termsVersion: "a", privacyVersion: null }), null);
});
