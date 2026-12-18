// Run with: npm test
// F.36 (audit #12): an old failure never overwrites a newer summary, and an
// uncertain result is asked about again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ReactionRequests, isRefusedStatus, saveReaction } from "../src/reaction-requests.ts";

const s = (total, viewerReaction = null) => ({ total, top: [], viewerReaction, viewerCount: 0 });
const later = () => {
  let resolve, reject;
  const promise = new Promise((a, b) => ((resolve = a), (reject = b)));
  return { promise, resolve, reject };
};
const REFUSED = { status: 403 };
const LOST = new Error("network");

function bar(requests, over = {}) {
  const shown = [];
  const refetches = [];
  const run = (save) =>
    saveReaction(
      {
        postId: "p",
        before: s(1),
        optimistic: s(2, "hug"),
        refetch: async () => (refetches.push(1), s(9, "hug")),
        isRefusal: (e) => isRefusedStatus(e?.status),
        show: (x, confirmed) => shown.push([x.total, confirmed]),
        ...over,
        ...save,
      },
      requests,
    );
  return { run, shown, refetches };
}

test("saved: the server's summary is shown, and only that one is confirmed", async () => {
  const b = bar(new ReactionRequests());
  assert.equal(await b.run({ send: async () => s(3, "hug") }), null);
  assert.deepEqual(b.shown, [[2, false], [3, true]]);
  assert.equal(b.refetches.length, 0);
});

test("refused: rolled back, nothing confirmed", async () => {
  const b = bar(new ReactionRequests());
  assert.equal(await b.run({ send: async () => Promise.reject(REFUSED) }), REFUSED);
  assert.deepEqual(b.shown, [[2, false], [1, false]]);
});

test("uncertain (no connection, a server error): asked again, not rolled back", async () => {
  for (const error of [LOST, { status: 500 }, { status: 408 }]) {
    const b = bar(new ReactionRequests());
    assert.equal(await b.run({ send: async () => Promise.reject(error) }), error);
    assert.deepEqual(b.shown, [[2, false], [9, true]]);
  }
  const offline = bar(new ReactionRequests(), { refetch: async () => Promise.reject(LOST) });
  await offline.run({ send: async () => Promise.reject(LOST) });
  assert.deepEqual(offline.shown, [[2, false], [1, false]]);
});

test("an old failure can't overwrite a summary that arrived meanwhile", async () => {
  const requests = new ReactionRequests();
  const b = bar(requests);
  const slow = later();
  const done = b.run({ send: () => slow.promise });
  requests.superseded("p"); // the feed refreshed: 5 reactions now
  b.shown.push([5, true]);
  slow.reject(REFUSED);
  await done;
  assert.deepEqual(b.shown, [[2, false], [5, true], [9, true]], "asked again, never back to 1");
});

test("two at once: the older answer is ignored, and the last to finish asks again", async () => {
  const requests = new ReactionRequests();
  const b = bar(requests);
  const first = later(), second = later();
  const one = b.run({ send: () => first.promise });
  const two = b.run({ before: s(2, "hug"), optimistic: s(2, "joy"), send: () => second.promise });
  second.resolve(s(4, "joy"));
  await two;
  first.reject(REFUSED);
  await one;
  assert.deepEqual(b.shown, [[2, false], [2, false], [9, true]]);
  assert.equal(b.refetches.length, 1);
  // Settled: the next one is on its own again.
  await b.run({ send: async () => s(3) });
  assert.deepEqual(b.shown.at(-1), [3, true]);
});

test("a refetch that's overtaken by a new tap isn't shown", async () => {
  const requests = new ReactionRequests();
  const answer = later();
  const b = bar(requests, { refetch: () => answer.promise });
  const one = b.run({ send: async () => Promise.reject(LOST) });
  await new Promise((r) => setTimeout(r, 0));
  const next = later();
  const two = b.run({ optimistic: s(7), send: () => next.promise });
  answer.resolve(s(100));
  await one;
  assert.ok(!b.shown.some(([n]) => n === 100));
  next.resolve(s(8));
  await two;
  assert.deepEqual(b.shown.at(-1), [8, true]);
});

test("posts don't affect each other", async () => {
  const requests = new ReactionRequests();
  const a = requests.start("a");
  const b = requests.start("b");
  assert.equal(requests.finish("a", a), "apply");
  assert.equal(requests.finish("b", b), "apply");
});
