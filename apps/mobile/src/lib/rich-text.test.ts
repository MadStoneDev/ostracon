/// <reference types="node" />
import assert from "node:assert/strict";
import { test } from "node:test";
import { applyFormat, htmlToMarkdown, markdownToHtml } from "./rich-text.ts";
import { parseHtml } from "./html.ts";

const B = '<strong class="font-bold">';
const I = '<em class="font-italic">';

test("marks become the web editor's tags", () => {
  assert.equal(markdownToHtml("a **bold** b"), `<p>a ${B}bold</strong> b</p>`);
  assert.equal(markdownToHtml("_soft_ and *soft*"), `<p>${I}soft</em> and ${I}soft</em></p>`);
  assert.equal(markdownToHtml("~~gone~~"), "<p><s>gone</s></p>");
  assert.equal(markdownToHtml("***both***"), `<p>${B}${I}both</em></strong></p>`);
  assert.match(markdownToHtml("run `ls -a` now"), /<code class="font-mono[^"]*">ls -a<\/code>/);
  assert.equal(markdownToHtml("**bold _and soft_ here**"), `<p>${B}bold ${I}and soft</em> here</strong></p>`);
});

test("paragraphs and line breaks as before", () => {
  assert.equal(markdownToHtml("one\ntwo\n\nthree"), "<p>one<br>two</p><p>three</p>");
  assert.equal(markdownToHtml("\n\n  \n"), "");
});

test("not marks: spaces inside, words joined by underscores, escapes, lone stars", () => {
  assert.equal(markdownToHtml("2 * 3 * 4"), "<p>2 * 3 * 4</p>");
  assert.equal(markdownToHtml("snake_case_name"), "<p>snake_case_name</p>");
  assert.equal(markdownToHtml("** not bold **"), "<p>** not bold **</p>");
  assert.equal(markdownToHtml("\\*plain\\*"), "<p>*plain*</p>");
  assert.equal(markdownToHtml("**unclosed"), "<p>**unclosed</p>");
  assert.equal(markdownToHtml("a ~ b"), "<p>a ~ b</p>");
});

test("spoilers stay as their bars; HTML is escaped", () => {
  assert.equal(markdownToHtml("a ||secret|| b"), "<p>a ||secret|| b</p>");
  assert.equal(markdownToHtml("||**big** secret||"), `<p>||${B}big</strong> secret||</p>`);
  assert.equal(markdownToHtml('<script>"x"</script> & co'), "<p>&lt;script&gt;&quot;x&quot;&lt;/script&gt; &amp; co</p>");
});

test("the app's HTML reads back with the same marks", () => {
  const html = markdownToHtml("a **bold** _soft_ ~~gone~~ `code` b");
  const [p] = parseHtml(html);
  assert.ok(p.type === "paragraph");
  assert.deepEqual(
    p.inlines.map((r) => [r.text, !!r.bold, !!r.italic, !!r.strike, !!r.code]),
    [
      ["a ", false, false, false, false],
      ["bold", true, false, false, false],
      [" ", false, false, false, false],
      ["soft", false, true, false, false],
      [" ", false, false, false, false],
      ["gone", false, false, true, false],
      [" ", false, false, false, false],
      ["code", false, false, false, true],
      [" b", false, false, false, false],
    ],
  );
});

test("the web editor's HTML back to marks, and round trips", () => {
  const web =
    '<p><span>plain </span><b><strong class="font-bold">bold</strong></b><i><em class="font-italic"> ital</em></i></p><p>two<br>lines</p>';
  assert.equal(htmlToMarkdown(web), "plain **bold** *ital*\n\ntwo\nlines");
  for (const text of [
    "a **bold** b",
    "*soft* then ~~gone~~",
    "**bold *and soft* here**",
    "one\ntwo\n\nthree",
    "a ||secret|| b",
    "snake_case and 2 * 3",
    "run `ls -a`",
  ]) {
    const html = markdownToHtml(text);
    assert.equal(markdownToHtml(htmlToMarkdown(html)), html, text);
  }
});

test("plain characters that look like marks are escaped when editing", () => {
  const html = "<p>a *star* and _under_ and ~~tilde~~ and `tick`</p>";
  const md = htmlToMarkdown(html);
  assert.equal(markdownToHtml(md), html);
});

test("the bar wraps, unwraps and keeps the selection on the words", () => {
  assert.deepEqual(applyFormat("hello world", { start: 6, end: 11 }, "bold"), {
    text: "hello **world**",
    selection: { start: 8, end: 13 },
  });
  assert.deepEqual(applyFormat("hello **world**", { start: 8, end: 13 }, "bold"), {
    text: "hello world",
    selection: { start: 6, end: 11 },
  });
  assert.deepEqual(applyFormat("hello **world**", { start: 6, end: 15 }, "bold"), {
    text: "hello world",
    selection: { start: 6, end: 11 },
  });
  // Nothing selected: a pair with the caret between.
  assert.deepEqual(applyFormat("ab", { start: 1, end: 1 }, "spoiler"), { text: "a||||b", selection: { start: 3, end: 3 } });
  // Spaces at the edges stay outside the marks.
  assert.deepEqual(applyFormat("say hi there", { start: 3, end: 7 }, "italic"), {
    text: "say _hi_ there",
    selection: { start: 5, end: 7 },
  });
  assert.equal(applyFormat("x", { start: 0, end: 1 }, "strike").text, "~~x~~");
});
