// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { isRestrictedStatus, restrictedAccountRedirect } from "./account-access.ts";

test("active accounts are never redirected", () => {
  for (const path of ["/explore", "/appeal", "/settings", "/admin"]) {
    assert.equal(restrictedAccountRedirect("active", path), null);
    assert.equal(restrictedAccountRedirect(null, path), null);
  }
});

test("suspended and banned users can reach /appeal and its pages", () => {
  for (const status of ["suspended", "banned"]) {
    assert.equal(restrictedAccountRedirect(status, "/appeal"), null);
    assert.equal(restrictedAccountRedirect(status, "/appeal/flag/abc"), null);
    assert.equal(restrictedAccountRedirect(status, "/appeal/report/abc"), null);
  }
});

test("every other protected route is blocked for them", () => {
  for (const status of ["suspended", "banned"]) {
    for (const path of [
      "/explore", "/messages", "/settings", "/profile", "/admin",
      "/post/new", "/appealx", "/appeals", "/locked", "/notifications",
    ]) {
      assert.equal(
        restrictedAccountRedirect(status, path),
        `/error?reason=${status}`,
        `${status} ${path}`,
      );
    }
  }
});

test("deactivated accounts are unchanged (no appeal route)", () => {
  assert.equal(restrictedAccountRedirect("deactivated", "/appeal"), "/error?reason=deactivated");
  assert.equal(isRestrictedStatus("deactivated"), false);
  assert.equal(isRestrictedStatus("banned"), true);
});
