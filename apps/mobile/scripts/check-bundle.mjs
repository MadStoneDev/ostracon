// Checks that the app's exported bundles (`npx expo export`, default
// apps/mobile/dist) carry none of the DM safety word lists: the slurs and
// threats in packages/shared/src/dm-safety-terms.ts stay on the server.
// The app imports only crisis-resources, which must be there (that proves
// the scan read the real bundle).
//
// Run with: npm run check:bundle --workspace apps/mobile [-- <dist dir>]
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BLOCK_EXPLANATIONS, DM_SAFETY_TERMS } from "@ostracon/shared/dm-safety-terms";
import { CRISIS_RESOURCES } from "@ostracon/shared/crisis-resources";

const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(process.argv[2] ?? path.join(here, "..", "dist"));

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(hbc|js|bundle)$/.test(name) ? [p] : [];
  });
}

let bundles;
try {
  bundles = files(dist);
} catch {
  console.error(`No export at ${dist}. Run \`npx expo export --platform ios --platform android\` in apps/mobile first.`);
  process.exit(2);
}
if (!bundles.length) {
  console.error(`No bundles (.hbc/.js) under ${dist}.`);
  process.exit(2);
}

// Distinctive entries only: short slurs ("spic") and single-word threats
// ("kys") would match inside ordinary library strings.
const forbidden = [
  ...DM_SAFETY_TERMS.slurs.filter((t) => t.length >= 6),
  ...DM_SAFETY_TERMS.threats.phrases.filter((t) => t.includes(" ") && t.length >= 10),
  ...Object.values(BLOCK_EXPLANATIONS).filter((v) => typeof v === "string"),
];
const required = CRISIS_RESOURCES.heading;

let failed = false;
for (const file of bundles) {
  const text = readFileSync(file).toString("latin1").toLowerCase();
  const rel = path.relative(dist, file);
  const hits = forbidden.filter((t) => text.includes(t.toLowerCase()));
  if (hits.length) {
    failed = true;
    console.error(`${rel}: has ${hits.length} DM safety term(s) (word lists leaked into the app)`);
  }
  const hasCrisis = text.includes(required.toLowerCase());
  console.log(`${rel}: ${hits.length ? "FAIL" : "ok"} (crisis resources ${hasCrisis ? "present" : "absent"})`);
  if (/\.(hbc|js)$/.test(rel) && rel.includes("_expo") && !hasCrisis) {
    failed = true;
    console.error(`${rel}: crisis resources missing; is this the app's bundle?`);
  }
}
console.log(`${bundles.length} bundle(s), ${forbidden.length} terms checked.`);
process.exit(failed ? 1 : 0);
