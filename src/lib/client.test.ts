/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLIENT_HEADER, clientName } from "./client.ts";

test("the client header names the platform", () => {
  assert.equal(CLIENT_HEADER, "X-Ostracon-Client");
  assert.equal(clientName("ios"), "ios");
  assert.equal(clientName("android"), "android");
});
