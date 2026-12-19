/// <reference types="node" />
/**
 * The app stands on its own (F.37): only src/lib/open.ts opens the Ostracon
 * website. Anything new that needs a page gets a screen instead.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const p = path.join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [p] : [];
  });
const files = walk(src).map((p) => ({ name: path.relative(src, p).split(path.sep).join("/"), text: readFileSync(p, "utf8") }));

test("only lib/open.ts opens a browser on the website's address", () => {
  const using = (pattern: RegExp) => files.filter((f) => pattern.test(f.text)).map((f) => f.name);
  assert.deepEqual(using(/expo-web-browser/), ["lib/open.ts"]);
  // community/new.tsx shows the address a community will have; it isn't a link.
  assert.deepEqual(using(/WEBSITE_URL/).sort(), ["app/(app)/community/new.tsx", "config.ts", "lib/open.ts"]);
  for (const f of files) assert.ok(!/openURL\((`|"|')https?:\/\/(www\.)?ostracon\.app/.test(f.text), f.name);
});
