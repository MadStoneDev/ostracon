// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";

import { hasSelfHarmLanguage, htmlToPlainText } from "./content-safety.ts";
import { createDmClassifier } from "./messages/dm-safety.ts";
import { DM_SAFETY_TERMS } from "@ostracon/shared/dm-safety-terms";

const classify = createDmClassifier(DM_SAFETY_TERMS);
const check = (...texts) => hasSelfHarmLanguage(classify, ...texts);

test("htmlToPlainText strips tags, joins inline formatting, decodes entities", () => {
  assert.equal(
    htmlToPlainText('<p><span style="white-space: pre-wrap;">I want to </span><b><strong class="font-bold">die</strong></b></p>'),
    "I want to die",
  );
  assert.equal(htmlToPlainText("<p>one</p><p>two</p>"), "one two");
  assert.equal(htmlToPlainText("di<b>e</b>"), "die");
  assert.equal(htmlToPlainText("Tom &amp; Jerry &lt;3 &#39;hi&#39; &#x41;"), "Tom & Jerry <3 'hi' A");
  assert.equal(htmlToPlainText("&bogus; &#xFFFFFFF;"), "&bogus; &#xFFFFFFF;");
  assert.equal(htmlToPlainText(""), "");
  assert.equal(htmlToPlainText(null), "");
});

test("self-harm language in post or comment HTML is found", () => {
  assert.equal(check("", "<p>Some days I want to <em>kill myself</em></p>"), true);
  assert.equal(check("I want to die", "<p>a poem</p>"), true, "in the title");
  assert.equal(check(null, "<p>thinking about suicide again</p>"), true);
  assert.equal(check(null, "<p>I keep cutting myself</p>"), true);
});

test("ordinary posts are not flagged", () => {
  for (const html of [
    "<p>That gig was killer</p>",
    "<p>The suicide squad movie was meh</p>",
    '<p class="font-bold">I could die for this cake</p>',
    "<p>my mum is going to kill me if I'm late</p>",
    "",
  ]) {
    assert.equal(check("", html), false, html);
  }
});

test("title and body aren't joined into a false phrase", () => {
  // "...end it" + "all the way" would read "end it all" if concatenated.
  assert.equal(check("How to end it", "<p>all the way home</p>"), false);
});

// F.32: crisis wording in a post going live asks "sensitive?" first (409
// confirm_sensitive), the way src/lib/server/posts.ts decides it.
test("crisis wording going live needs a sensitive answer (409 confirm_sensitive)", async () => {
  const { needsSensitiveAnswer, CONFIRM_SENSITIVE_CODE } = await import("@ostracon/shared/post-rules");
  assert.equal(CONFIRM_SENSITIVE_CODE, "confirm_sensitive");
  const ask = (html, save = {}) =>
    needsSensitiveAnswer({ isDraft: false, crisisWording: check("", html), isSensitive: undefined, ...save });

  // New post, nothing said: asked.
  assert.equal(ask("<p>honestly gonna <strong>kms</strong></p>"), true);
  assert.equal(ask("<p>i wish i was dead</p>"), true);
  // The resend: marked sensitive, or "Post as is" (F.33). The apps send
  // isSensitive every time, so false alone still asks.
  assert.equal(ask("<p>kms</p>", { isSensitive: true }), false);
  assert.equal(ask("<p>kms</p>", { isSensitive: false }), true);
  assert.equal(ask("<p>kms</p>", { isSensitive: false, sensitiveConfirmed: true }), false);
  // No crisis wording, or a draft: never asked.
  assert.equal(ask("<p>ran 10 kms this morning</p>"), false);
  assert.equal(ask("<p>kms</p>", { isDraft: true }), false);
  // A draft going live is asked; scheduling counts as going live.
  assert.equal(ask("<p>kms</p>", { wasPublished: false }), true);
  // Already published: asked again only when the words change.
  assert.equal(ask("<p>kms</p>", { wasPublished: true, textChanged: false }), false);
  assert.equal(ask("<p>kms</p>", { wasPublished: true, textChanged: true }), true);
  // Already marked sensitive: nothing to ask.
  assert.equal(ask("<p>kms</p>", { wasSensitive: true, wasPublished: false }), false);
});
