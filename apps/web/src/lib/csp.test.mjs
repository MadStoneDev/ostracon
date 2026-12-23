// The Content-Security-Policy header in apps/web/next.config.ts (F.38):
// every source is valid CSP, so browsers don't drop any of it with a warning
// ("img-src contains an invalid source: 'media*.giphy.com'"), and Giphy GIFs
// still load.
import { test } from "node:test";
import assert from "node:assert/strict";

const { default: nextConfig } = await import("../../next.config.ts");

async function csp() {
  const rules = await nextConfig.headers();
  const header = rules.flatMap((r) => r.headers).find((h) => h.key === "Content-Security-Policy");
  assert.ok(header, "a Content-Security-Policy header");
  return new Map(
    header.value.split(";").map((d) => {
      const [name, ...sources] = d.trim().split(/\s+/);
      return [name, sources];
    }),
  );
}

// CSP Level 3 source expressions: a keyword, a scheme ("data:"), or a host
// with an optional scheme, port and path. A wildcard is only "*" on its own or
// a whole leftmost label ("*.example.com").
const KEYWORD = /^'(self|none|unsafe-inline|unsafe-eval|strict-dynamic|unsafe-hashes|wasm-unsafe-eval|report-sample)'$/;
const SCHEME = /^[a-z][a-z0-9+.-]*:$/i;
const HOST = /^([a-z][a-z0-9+.-]*:\/\/)?(\*|(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*)(:(\d+|\*))?(\/[^\s;,]*)?$/i;

test("every source in every directive is valid", async () => {
  for (const [name, sources] of await csp()) {
    for (const source of sources) {
      assert.ok(
        KEYWORD.test(source) || SCHEME.test(source) || HOST.test(source),
        `${name}: invalid source ${source}`,
      );
    }
  }
});

test("the old invalid Giphy source is gone and every Giphy image host is allowed", async () => {
  const img = (await csp()).get("img-src");
  assert.ok(!img.some((s) => s.includes("media*")), "no media*.giphy.com");
  const allows = (host) =>
    img.some((s) => {
      const bare = s.replace(/^https:\/\//, "");
      return bare === host || (bare.startsWith("*.") && host.endsWith(bare.slice(1)));
    });
  for (const host of ["media.giphy.com", "media0.giphy.com", "media4.giphy.com", "i.giphy.com"]) {
    assert.ok(allows(host), `img-src allows ${host}`);
  }
});
