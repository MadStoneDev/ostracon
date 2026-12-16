/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { isReportType, reasonsFor, reportBody, reportProblem, reportShowsCrisis } from "./report.ts";

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");

test("posts and comments pick a flag reason and explain in 15 words", () => {
  assert.ok(reasonsFor("post")?.some((r) => r.value === "worried"));
  assert.equal(reportProblem("post", "", ""), "Pick a reason.");
  assert.match(reportProblem("post", "harassment", words(5)) ?? "", /15 words/);
  assert.equal(reportProblem("post", "harassment", words(15)), null);
});

test("spam and personal information point at the content: no words needed (F.31)", () => {
  assert.equal(reportProblem("post", "spam", ""), null);
  assert.equal(reportProblem("comment", "personal_info", ""), null);
  assert.equal(reportProblem("post", "personal_info", words(3)), null);
});

test("worried and self-harm reports need no essay and show the crisis panel", () => {
  assert.equal(reportProblem("comment", "worried", ""), null);
  assert.equal(reportProblem("post", "self_harm", ""), null);
  assert.equal(reportShowsCrisis("post", "worried"), true);
  assert.equal(reportShowsCrisis("message", "self_harm"), true);
  assert.equal(reportShowsCrisis("post", "spam"), false);
});

test("messages use the message reasons; people and communities are free text", () => {
  assert.ok(reasonsFor("message")?.some((r) => r.value === "underage"));
  assert.equal(reportProblem("message", "harassment", ""), null);
  assert.equal(reasonsFor("user"), null);
  assert.equal(reportProblem("user", "  ", ""), "Tell us what's wrong.");
  assert.equal(reportProblem("community", "x".repeat(301), ""), "Keep it under 300 characters.");
  assert.deepEqual(reportBody("user", "u1", " spam account ", ""), { type: "user", targetId: "u1", reason: "spam account" });
  assert.equal(isReportType("post"), true);
  assert.equal(isReportType("story"), false);
});

test("a profile photo picks one of the photo reasons (F.25)", () => {
  assert.ok(reasonsFor("photo")?.some((r) => r.value === "minor"));
  assert.equal(reportProblem("photo", "", ""), "Pick a reason.");
  assert.equal(reportProblem("photo", "nudity", ""), null);
  assert.deepEqual(reportBody("photo", "p1", "minor", ""), { type: "photo", targetId: "p1", reason: "minor" });
  assert.equal(isReportType("photo"), true);
});
