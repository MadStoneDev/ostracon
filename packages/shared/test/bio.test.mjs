// Run with: npm test --workspace packages/shared
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BIO_LINK_REL,
  MAX_BIO_LENGTH,
  bioLinks,
  bioPlainText,
  checkBio,
  parseBio,
  safeBioHref,
  sanitiseBio,
} from "../src/bio.ts";

const t = (text) => ({ type: "text", text });

test("plain text is one line of text", () => {
  assert.deepEqual(parseBio("ICU nurse. Nights."), [[t("ICU nurse. Nights.")]]);
  assert.deepEqual(parseBio(""), []);
  assert.deepEqual(parseBio(null), []);
});

test("bold, italic and strikethrough", () => {
  assert.deepEqual(parseBio("a **b** c"), [[t("a "), { type: "bold", children: [t("b")] }, t(" c")]]);
  assert.deepEqual(parseBio("*i* and _j_"), [[
    { type: "italic", children: [t("i")] },
    t(" and "),
    { type: "italic", children: [t("j")] },
  ]]);
  assert.deepEqual(parseBio("~~gone~~"), [[{ type: "strike", children: [t("gone")] }]]);
});

test("nesting: italic inside bold and bold inside italic", () => {
  assert.deepEqual(parseBio("**a *b* c**"), [[
    { type: "bold", children: [t("a "), { type: "italic", children: [t("b")] }, t(" c")] },
  ]]);
  assert.deepEqual(parseBio("*a **b** c*"), [[
    { type: "italic", children: [t("a "), { type: "bold", children: [t("b")] }, t(" c")] },
  ]]);
});

test("unclosed or spaced marks stay as text", () => {
  assert.deepEqual(parseBio("2 * 3 * 4"), [[t("2 * 3 * 4")]]);
  assert.deepEqual(parseBio("**open"), [[t("**open")]]);
  assert.deepEqual(parseBio("snake_case_name"), [[t("snake_case_name")]]);
  assert.deepEqual(parseBio("\\*not italic\\*"), [[t("*not italic*")]]);
});

test("line breaks and empty lines", () => {
  assert.deepEqual(parseBio("one\ntwo"), [[t("one")], [t("two")]]);
  assert.deepEqual(parseBio("one\n\ntwo"), [[t("one")], [], [t("two")]]);
  // Runs of empty lines count as one; none at the ends.
  assert.deepEqual(parseBio("\n\none\n\n\n\ntwo\n\n"), [[t("one")], [], [t("two")]]);
  assert.deepEqual(parseBio("a\r\nb"), [[t("a")], [t("b")]]);
});

test("links: labelled and bare, http(s) only", () => {
  assert.deepEqual(parseBio("[my site](https://example.com/a)"), [[
    { type: "link", href: "https://example.com/a", children: [t("my site")] },
  ]]);
  assert.deepEqual(parseBio("see https://example.com."), [[
    t("see "),
    { type: "link", href: "https://example.com/", children: [t("https://example.com")] },
    t("."),
  ]]);
  assert.deepEqual(parseBio("(https://example.com/x)"), [[
    t("("),
    { type: "link", href: "https://example.com/x", children: [t("https://example.com/x")] },
    t(")"),
  ]]);
  assert.deepEqual(parseBio("[**bold** link](https://e.com)"), [[
    { type: "link", href: "https://e.com/", children: [{ type: "bold", children: [t("bold")] }, t(" link")] },
  ]]);
  for (const bad of ["javascript:alert(1)", "data:text/html,x", "//e.com", "ftp://e.com", "https://user:pw@e.com"]) {
    assert.equal(safeBioHref(bad), null, bad);
    assert.deepEqual(bioLinks(`[x](${bad})`), [], bad);
  }
  assert.deepEqual(bioLinks("[x](javascript:alert(1))"), []);
});

test("no HTML, images or headings are ever produced", () => {
  const lines = parseBio("<b>hi</b> ![alt](https://e.com/a.png) # not a heading");
  const flat = JSON.stringify(lines);
  assert.ok(!flat.includes('"image"'));
  assert.ok(!flat.includes('"heading"'));
  // Text only: the renderer escapes it.
  assert.equal(bioPlainText("<b>hi</b>"), "<b>hi</b>");
});

test("plain text drops the marks", () => {
  assert.equal(bioPlainText("**Nurse**.\n\n_Nights_ ~~days~~ [site](https://e.com)"), "Nurse. Nights days site");
});

test("sanitise: HTML, images, headings and extra empty lines go", () => {
  assert.equal(sanitiseBio("<script>alert(1)</script>Hi <b>there</b>"), "Hi there");
  assert.equal(sanitiseBio("<img src=x onerror=alert(1)>ok"), "ok");
  assert.equal(sanitiseBio("![a cat](https://e.com/cat.png) and me"), "a cat and me");
  assert.equal(sanitiseBio("# Title\n## Sub\nText"), "Title\nSub\nText");
  assert.equal(sanitiseBio("> quote\n---\nend"), "quote\n\nend");
  assert.equal(sanitiseBio("a\n\n\n\nb  \n"), "a\n\nb");
  assert.equal(sanitiseBio("&lt;b&gt;x&lt;/b&gt; &amp; y"), "x & y");
  assert.equal(sanitiseBio("**kept** *kept* ~~kept~~ [kept](https://e.com)"), "**kept** *kept* ~~kept~~ [kept](https://e.com)");
  assert.equal(sanitiseBio("zero​width\u0007"), "zerowidth");
  assert.equal(sanitiseBio("#hashtag stays"), "#hashtag stays");
});

test("checkBio: limit as typed, empty clears", () => {
  assert.deepEqual(checkBio(""), { ok: true, value: null });
  assert.deepEqual(checkBio(null), { ok: true, value: null });
  assert.deepEqual(checkBio("  <p></p>  "), { ok: true, value: null });
  assert.deepEqual(checkBio("**hi**"), { ok: true, value: "**hi**" });
  assert.equal(checkBio(42).ok, false);
  assert.equal(checkBio("x".repeat(MAX_BIO_LENGTH)).ok, true);
  assert.equal(checkBio("x".repeat(MAX_BIO_LENGTH + 1)).ok, false);
  assert.equal(MAX_BIO_LENGTH, 500);
});

test("link rel", () => {
  assert.equal(BIO_LINK_REL, "nofollow ugc noopener");
});
