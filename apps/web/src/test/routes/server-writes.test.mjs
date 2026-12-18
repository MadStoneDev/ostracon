// Run with: npm test
// F.35 (docs/audits/f30-f33-review.md #3, #13): migration 032 closes
// reactions and other activity to clients and takes the write functions away
// from them. The fakes refuse what it refuses; this checks the code never
// goes round them, and that each way in checks suspensions.
import "../register.mjs";
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { ALICE, BOB, SAM, cookieAs, fake, seed } from "../helpers.mjs";

const { getProfileHeader, listFollowPeople } = await import("../../lib/server/profiles.ts");
const { leaveGroup, inviteToGroup } = await import("../../lib/server/conversation-requests.ts");
const { reportMessageAs } = await import("../../lib/server/message-reports.ts");
const { cookieWriteContext } = await import("../../lib/server/write-auth.ts");
const { rpcAs } = await import("../../lib/server/act-as.ts");

const ROOT = new URL("../../../../../", import.meta.url).pathname;
function sources(dir) {
  return readdirSync(join(ROOT, dir), { recursive: true })
    .filter((f) => /\.tsx?$/.test(f) && !f.includes("node_modules"))
    .map((f) => [join(dir, f), readFileSync(join(ROOT, dir, f), "utf8")]);
}
const FILES = [...sources("apps/web/src"), ...sources("apps/mobile/src")];
const WRITES =
  /\.rpc\(\s*["'](set_fragment_reaction|react_to_fragment|start_conversation|create_notification|report_message|accept_terms|review_blocked_dms|touch_activity|reorder_profile_photos|leave_group|invite_to_group)["']/;

beforeEach(() => {
  seed();
  fake.db.follows = [];
});

test("no code calls a write function directly", () => {
  assert.deepEqual(FILES.filter(([, s]) => WRITES.test(s)).map(([f]) => f), []);
});

/** Clients made with the service role, by the names the code gives them. */
const ADMIN_CLIENT = /^(createAdminClient\(\)|admin)$/;

test("only the service role writes to a table (migration 034)", () => {
  const found = [];
  for (const [file, s] of FILES) {
    if (file.includes("/test/")) continue;
    for (const m of s.matchAll(/\.(insert|update|upsert|delete)\(/g)) {
      const before = s.slice(0, m.index);
      const at = before.lastIndexOf(".from(");
      // The write belongs to that .from() when nothing ended in between.
      if (at < 0 || /;\s*$|;\s*\n/.test(before.slice(at))) continue;
      const client = /([\w.]+(?:\(\))?)\s*$/.exec(before.slice(0, at))?.[1] ?? "?";
      if (client === "Array" || ADMIN_CLIENT.test(client)) continue;
      // A client made in the same file with createAdminClient() is fine too.
      if (new RegExp(`const ${client.replace(/[().]/g, "\\$&")} = createAdminClient\\(\\)`).test(s)
        && !/utils\/supabase\/(server|client)"/.test(s)) continue;
      found.push(`${file}:${before.split("\n").length} ${client}`);
    }
  }
  assert.deepEqual(found, []);
});

test("reactions are only read with the service role", () => {
  for (const [file, s] of FILES) {
    for (const m of s.matchAll(/(\w+(?:\(\))?)\s*\.from\("fragment_reactions"\)/g)) {
      assert.match(m[1], /^(createAdminClient\(\)|admin)$/, file);
    }
  }
});

test("a suspended account can't leave, invite or report through any way in", async () => {
  cookieAs(SAM);
  const ctx = await cookieWriteContext();
  const G = "90000000-0000-4000-8000-000000000001";
  for (const r of [
    await leaveGroup(ctx, G),
    await inviteToGroup(ctx, G, BOB),
    await reportMessageAs(ctx, G, "spam", null),
  ]) {
    assert.equal(r.success, false);
    assert.equal(r.status, 403);
  }
  assert.equal(fake.rpcCalls.length, 0);
});

test("the database refuses them without a person, and from a client", async () => {
  assert.equal((await rpcAs(null, "touch_activity")).error.code, "42501");
  cookieAs(ALICE);
  const { supabase } = await cookieWriteContext();
  assert.equal((await supabase.rpc("set_fragment_reaction", {})).error.code, "42501");
  assert.equal((await supabase.rpc("set_fragment_reaction_as", { p_actor: ALICE })).error.code, "42501");
  assert.equal((await supabase.from("fragment_reactions").select("*")).error.code, "42501");
});

test("profiles: follow counts and lists of someone else still show", async () => {
  fake.db.follows = [
    { follower_id: SAM, following_id: BOB },
    { follower_id: ALICE, following_id: BOB },
    { follower_id: ALICE, following_id: SAM },
  ];
  cookieAs(ALICE);
  const { supabase } = await cookieWriteContext();
  const header = await getProfileHeader(supabase, ALICE, "bob");
  assert.deepEqual([header.followersCount, header.followingCount, header.following], [2, 0, true]);
  const people = await listFollowPeople(supabase, ALICE, BOB, "followers");
  assert.deepEqual(people.map((p) => [p.username, p.viewerFollows, p.isViewer]), [["sam", true, false], ["alice", false, true]]);
});
