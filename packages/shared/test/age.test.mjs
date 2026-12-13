// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { DATE_OF_BIRTH_COPY, MIN_AGE, checkDateOfBirth } from "../src/age.ts";

const now = new Date("2026-12-14T12:00:00Z");

test("a real past date, old enough", () => {
  assert.deepEqual(checkDateOfBirth("1990-03-05", now), { ok: true, value: "1990-03-05" });
  // Exactly 21 today.
  assert.equal(checkDateOfBirth(`${2026 - MIN_AGE}-12-14`, now).ok, true);
});

test("too young is refused, by a day", () => {
  const r = checkDateOfBirth(`${2026 - MIN_AGE}-12-15`, now);
  assert.equal(r.ok, false);
  assert.equal(r.tooYoung, true);
  assert.equal(r.error, DATE_OF_BIRTH_COPY.tooYoung);
});

test("not a date", () => {
  for (const v of ["1990-02-30", "1990-13-01", "1899-01-01", "2027-01-01", "1990-1-1", "", null, 19900101]) {
    const r = checkDateOfBirth(v, now);
    assert.equal(r.ok, false, String(v));
    assert.equal(r.error, DATE_OF_BIRTH_COPY.invalid);
  }
});
