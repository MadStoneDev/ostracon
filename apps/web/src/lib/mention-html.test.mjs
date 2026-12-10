// Run with: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkMentions } from "./mention-html.ts";

test("mentions become profile links", () => {
  assert.equal(
    linkMentions("<p>This. @nightshiftnora said it.</p>"),
    '<p>This. <a class="mention" href="/profile/nightshiftnora" data-mention="nightshiftnora">@nightshiftnora</a> said it.</p>',
  );
});

test("not inside links, code or pre; not emails or attributes", () => {
  assert.equal(linkMentions("<code>@sal</code>"), "<code>@sal</code>");
  assert.equal(linkMentions("<pre>x @sal</pre>"), "<pre>x @sal</pre>");
  assert.equal(linkMentions('<a href="x">@sal</a>'), '<a href="x">@sal</a>');
  assert.equal(linkMentions("<p>me@example.com</p>"), "<p>me@example.com</p>");
  assert.equal(linkMentions('<span class="@sal">hi</span>'), '<span class="@sal">hi</span>');
  assert.equal(linkMentions("no at sign"), "no at sign");
});

test("after formatting tags", () => {
  assert.match(linkMentions("<p><strong>@sal</strong> and @kettle</p>"), /href="\/profile\/sal".*href="\/profile\/kettle"/);
});
