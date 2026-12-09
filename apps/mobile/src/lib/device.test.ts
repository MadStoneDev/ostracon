/// <reference types="node" />
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { DEVICE_REPORT_EVERY_MS, deviceIdFrom, isDeviceId, shouldReport } from "./device.ts";

test("device ids are 32 URL-safe characters the server accepts", () => {
  for (let i = 0; i < 50; i++) {
    const id = deviceIdFrom(new Uint8Array(randomBytes(32)));
    assert.equal(id.length, 32);
    assert.ok(isDeviceId(id));
  }
  assert.equal(isDeviceId("short"), false);
  assert.equal(isDeviceId("has spaces in it!!!!"), false);
  assert.throws(() => deviceIdFrom(new Uint8Array(4)));
});

test("reported on each switch and daily", () => {
  assert.equal(shouldReport(undefined, 0, false), true);
  assert.equal(shouldReport(1000, 2000, true), true);
  assert.equal(shouldReport(1000, 2000, false), false);
  assert.equal(shouldReport(0, DEVICE_REPORT_EVERY_MS, false), true);
});
