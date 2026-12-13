/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { blocksToText, decodeEntities, htmlToText, parseHtml, previewBlocks, safeHref, textToHtml, wordCount } from "./html.ts";

test("paragraphs, marks and line breaks", () => {
  const blocks = parseHtml("<p>Hello <strong>bold</strong> and <em>soft</em></p><p>line one<br>line two</p>");
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[0], {
    type: "paragraph",
    inlines: [{ text: "Hello " }, { text: "bold", bold: true }, { text: " and " }, { text: "soft", italic: true }],
  });
  assert.equal(blocksToText([blocks[1]]), "line one\nline two");
});

test("headings, quotes, lists, code and rules", () => {
  const blocks = parseHtml(
    "<h2>Title</h2><blockquote><p>quoted</p></blockquote><ul><li>one</li><li><p>two</p></li></ul><ol><li>first</li></ol><pre><code>x &lt; y</code></pre><hr>",
  );
  assert.deepEqual(
    blocks.map((b) => b.type),
    ["heading", "quote", "list", "list", "code", "rule"],
  );
  const list = blocks[2];
  assert.ok(list.type === "list" && !list.ordered && list.items.length === 2);
  const code = blocks[4];
  assert.ok(code.type === "code" && code.text === "x < y");
});

test("entities decode; scripts are just text; bad links are dropped", () => {
  assert.equal(decodeEntities("a &amp; b &lt;3 &#39;x&#x27; &hellip;"), "a & b <3 'x' …");
  assert.equal(htmlToText('<p><script>alert(1)</script>hi</p>'), "alert(1)hi");
  const blocks = parseHtml('<p><a href="javascript:alert(1)">x</a> <a href="https://ostracon.app">y</a></p>');
  const p = blocks[0];
  assert.ok(p.type === "paragraph");
  assert.equal(p.inlines[0].href, undefined);
  assert.equal(p.inlines[p.inlines.length - 1].href, "https://ostracon.app");
  assert.equal(safeHref("mailto:a@b.c"), "mailto:a@b.c");
  assert.equal(safeHref("data:text/html,x"), undefined);
});

test("loose text and whitespace collapse like HTML", () => {
  assert.equal(htmlToText("just text"), "just text");
  assert.equal(htmlToText("<p>  lots   of\n  space </p>"), "lots of space");
  assert.deepEqual(parseHtml("<p> </p><p></p>"), []);
  assert.deepEqual(parseHtml(""), []);
  assert.deepEqual(parseHtml(null), []);
});

test("unclosed and stray tags don't crash", () => {
  assert.equal(htmlToText("<p>open <strong>bold</p><p>next"), "open bold\n\nnext");
  assert.equal(htmlToText("</p>a < b</div>"), "a < b");
});

test("previews cut long posts at a word", () => {
  const long = `<p>${"word ".repeat(200)}</p><p>second</p>`;
  const { blocks, truncated } = previewBlocks(parseHtml(long), 100);
  assert.equal(truncated, true);
  assert.equal(blocks.length, 1);
  assert.ok(blocksToText(blocks).endsWith("…"));
  const short = previewBlocks(parseHtml("<p>short</p>"));
  assert.equal(short.truncated, false);
});

test("composer text becomes escaped editor HTML", () => {
  assert.equal(textToHtml("one\ntwo\n\nthree"), "<p>one<br>two</p><p>three</p>");
  assert.equal(textToHtml("<b>&</b>"), "<p>&lt;b&gt;&amp;&lt;/b&gt;</p>");
  assert.equal(textToHtml("\n\n  \n"), "");
  assert.equal(htmlToText(textToHtml("round\ntrip")), "round\ntrip");
  assert.equal(wordCount("  three little words "), 3);
});

test("spoilers: bars off, the words inside numbered, across marks (F.27)", async () => {
  const { withSpoilers } = await import("./html.ts");
  const [p] = parseHtml("<p>a ||b <strong>c</strong>|| d ||e||</p>");
  assert.ok(p.type === "paragraph");
  assert.deepEqual(
    withSpoilers(p.inlines).map((r) => [r.text, r.spoiler ?? 0, !!r.bold]),
    [
      ["a ", 0, false],
      ["b ", 1, false],
      ["c", 1, true],
      [" d ", 0, false],
      ["e", 2, false],
    ],
  );
  const plain = [{ text: "no bars | here" }];
  assert.equal(withSpoilers(plain), plain);
});
